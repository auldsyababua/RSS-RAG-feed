import crypto from "node:crypto";
import { Queue } from "bullmq";
import { loadSourcesConfig } from "@rag-feeds/config";
import { fetchRSS, dedupeItems } from "@rag-feeds/fetchers";
import { createLogger } from "@rag-feeds/observability";
import {
  getSource,
  getAllSources,
  getCheckpoint,
  upsertCheckpoint,
  itemExists,
  recordFailure,
} from "../db.js";

const logger = createLogger("processor:pollSource");

const CONFIG_DIR = process.env.CONFIG_DIR ?? "./config";

interface PollSourceJobData {
  type: "poll_source";
  source_id: string;
}

interface PollAllSourcesJobData {
  type: "poll_all_sources";
}

/**
 * Generate a hash for GUID deduplication
 */
function hashGuid(guid: string): string {
  return crypto.createHash("sha256").update(guid).digest("hex");
}

/**
 * Poll a single RSS source
 */
export async function pollSource(
  data: PollSourceJobData,
  connection: { host: string; port: number }
): Promise<void> {
  const { source_id } = data;
  logger.info({ sourceId: source_id }, "Polling source");

  const source = getSource(source_id);
  if (!source) {
    logger.warn({ sourceId: source_id }, "Source not found in database");

    // Try to load from config
    const config = loadSourcesConfig(CONFIG_DIR);
    const configSource = config.sources.find((s) => s.id === source_id);
    if (!configSource) {
      throw new Error(`Source ${source_id} not found`);
    }
  }

  const sourceData = source ?? (() => {
    const config = loadSourcesConfig(CONFIG_DIR);
    const s = config.sources.find((src) => src.id === source_id)!;
    return { ...s, enabled: s.enabled ?? true };
  })();

  if (sourceData.type !== "rss" && sourceData.type !== "podcast_rss") {
    logger.debug({ sourceId: source_id, type: sourceData.type }, "Skipping non-RSS source");
    return;
  }

  try {
    // Get checkpoint for conditional fetch
    const checkpoint = getCheckpoint(source_id);

    // Fetch RSS
    const result = await fetchRSS(sourceData.url, {
      etag: checkpoint?.last_etag ?? undefined,
      lastModified: checkpoint?.last_modified ?? undefined,
    });

    // Dedupe items
    const existingGuids = new Set<string>();
    for (const item of result.items) {
      const hash = hashGuid(item.guid);
      if (itemExists(hash)) {
        existingGuids.add(item.guid);
      }
    }

    const newItems = dedupeItems(result.items, existingGuids);
    logger.info(
      { sourceId: source_id, total: result.items.length, new: newItems.length },
      "Fetched RSS items"
    );

    // Enqueue ingest jobs for new items
    if (newItems.length > 0) {
      const queue = new Queue("ingest", { connection });

      for (const item of newItems) {
        await queue.add("ingest_item", {
          type: "ingest_item",
          source_id,
          url: item.link,
          guid: item.guid,
          title: item.title,
          published_at: item.pubDate?.toISOString(),
        });
      }

      await queue.close();
      logger.info({ sourceId: source_id, count: newItems.length }, "Enqueued ingest jobs");
    }

    // Update checkpoint
    upsertCheckpoint({
      source_id,
      last_poll_at: new Date().toISOString(),
      last_etag: result.etag,
      last_modified: result.lastModified,
    });
  } catch (error) {
    logger.error({ sourceId: source_id, error }, "Failed to poll source");
    recordFailure("rss", source_id, error instanceof Error ? error.message : String(error));
    throw error;
  }
}

/**
 * Poll all sources
 */
export async function pollAllSources(
  _data: PollAllSourcesJobData,
  connection: { host: string; port: number }
): Promise<void> {
  logger.info("Polling all sources");

  // Load sources from config
  const config = loadSourcesConfig(CONFIG_DIR);
  const sources = config.sources.filter((s) => s.enabled !== false);

  logger.info({ count: sources.length }, "Found sources to poll");

  const queue = new Queue("ingest", { connection });

  try {
    for (const source of sources) {
      await queue.add(
        "poll_source",
        { type: "poll_source", source_id: source.id },
        { priority: 2 }
      );
    }

    logger.info({ count: sources.length }, "Enqueued poll jobs for all sources");
  } finally {
    await queue.close();
  }
}
