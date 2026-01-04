import crypto from "node:crypto";
import { loadRoutingConfig } from "@rag-feeds/config";
import {
  ContentRouter,
  createDocument,
  type Document,
  type Chunk,
} from "@rag-feeds/core";
import { fetchRSS, fetchWebArticle, fetchTranscript } from "@rag-feeds/fetchers";
import { chunkDocument } from "@rag-feeds/chunking";
import { upsertChunks, type QdrantPoint } from "@rag-feeds/qdrant";
import {
  createLogger,
  ingestItemsTotal,
  embeddingDuration,
} from "@rag-feeds/observability";
import {
  getSource,
  insertItem,
  updateItemStatus,
  itemExists,
  recordFailure,
} from "../db.js";

const logger = createLogger("processor:ingestItem");

const CONFIG_DIR = process.env.CONFIG_DIR ?? "./config";
const QDRANT_COLLECTION = process.env.QDRANT_COLLECTION ?? "rag-feeds";

interface IngestItemJobData {
  type: "ingest_item";
  source_id: string;
  url: string;
  guid?: string;
  title?: string;
  published_at?: string;
  group?: string;
  handler?: string;
}

/**
 * Placeholder embedding function - replace with your actual embedding model
 */
async function embedText(text: string): Promise<number[]> {
  const endTimer = embeddingDuration.startTimer();

  try {
    // TODO: Replace with actual embedding model call
    // This is a placeholder that generates random vectors
    // In production, call your local embedding model here
    const vector = Array.from({ length: 384 }, () => Math.random() * 2 - 1);

    // Normalize the vector
    const magnitude = Math.sqrt(vector.reduce((sum, v) => sum + v * v, 0));
    const normalized = vector.map((v) => v / magnitude);

    endTimer({ status: "success" });
    return normalized;
  } catch (error) {
    endTimer({ status: "error" });
    throw error;
  }
}

/**
 * Fetch content based on handler type
 */
async function fetchContent(
  url: string,
  handler: string,
  sourceId: string
): Promise<{ text: string; title: string; author: string | null; publishedAt: Date }> {
  switch (handler) {
    case "youtube": {
      const transcript = await fetchTranscript(url);
      if (!transcript) {
        throw new Error("No subtitles available for YouTube video");
      }
      return {
        text: transcript.text,
        title: transcript.title,
        author: null,
        publishedAt: new Date(),
      };
    }

    case "rss": {
      // For RSS, the content usually comes from the feed item itself
      // We might need to fetch the full article
      const article = await fetchWebArticle(url);
      if (!article) {
        throw new Error("Failed to extract article content");
      }
      return {
        text: article.textContent,
        title: article.title,
        author: article.author,
        publishedAt: article.publishedTime ?? new Date(),
      };
    }

    case "web_readability":
    default: {
      const article = await fetchWebArticle(url);
      if (!article) {
        throw new Error("Failed to extract article content");
      }
      return {
        text: article.textContent,
        title: article.title,
        author: article.author,
        publishedAt: article.publishedTime ?? new Date(),
      };
    }
  }
}

/**
 * Process a single item for ingestion
 */
export async function ingestItem(data: IngestItemJobData): Promise<void> {
  const { source_id, url, guid, title, published_at } = data;
  logger.info({ sourceId: source_id, url }, "Ingesting item");

  // Generate item ID from GUID or URL
  const guidHash = crypto
    .createHash("sha256")
    .update(guid ?? url)
    .digest("hex");
  const itemId = guidHash.slice(0, 32);

  // Check if already ingested
  if (itemExists(guidHash)) {
    logger.debug({ url, guidHash }, "Item already exists, skipping");
    return;
  }

  // Get source info
  const source = getSource(source_id);
  const group = data.group ?? source?.group ?? "default";

  // Determine handler
  let handler = data.handler;
  if (!handler) {
    const routingConfig = loadRoutingConfig(CONFIG_DIR);
    const router = new ContentRouter(routingConfig);
    handler = router.getHandler(url);
  }

  try {
    // Insert item as pending
    insertItem({
      id: itemId,
      source_id,
      canonical_url: url,
      guid_hash: guidHash,
      published_at: published_at ?? null,
      ingested_at: null,
    });

    // Fetch content
    const content = await fetchContent(url, handler, source_id);

    // Create document
    const doc: Document = createDocument({
      url,
      source_type: source?.type ?? "web",
      group,
      title: title ?? content.title,
      author: content.author,
      published_at: published_at ? new Date(published_at) : content.publishedAt,
      raw_text: content.text,
    });

    // Chunk document
    const chunks: Chunk[] = chunkDocument(doc);
    logger.info({ url, chunkCount: chunks.length }, "Chunked document");

    // Embed and upsert chunks
    const points: QdrantPoint[] = [];
    for (const chunk of chunks) {
      const vector = await embedText(chunk.text);
      points.push({
        id: chunk.chunk_id,
        vector,
        payload: chunk.metadata,
      });
    }

    await upsertChunks(QDRANT_COLLECTION, points);
    logger.info({ url, pointCount: points.length }, "Upserted to Qdrant");

    // Update item status
    updateItemStatus(itemId, "completed");

    // Update metrics
    ingestItemsTotal.inc({
      status: "success",
      source_type: source?.type ?? "web",
      group,
    });

    logger.info({ url, itemId }, "Item ingested successfully");
  } catch (error) {
    logger.error({ url, error }, "Failed to ingest item");

    // Update item status
    updateItemStatus(
      itemId,
      "failed",
      error instanceof Error ? error.message : String(error)
    );

    // Record failure
    recordFailure(
      handler ?? "unknown",
      url,
      error instanceof Error ? error.message : String(error)
    );

    // Update metrics
    ingestItemsTotal.inc({
      status: "failed",
      source_type: source?.type ?? "web",
      group,
    });

    throw error;
  }
}
