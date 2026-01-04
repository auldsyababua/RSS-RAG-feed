import { makeQdrantClient } from "./client.js";
import type { ChunkMetadata, Citation } from "@rag-feeds/core";

export interface SearchResult {
  chunk_id: string;
  score: number;
  text: string;
  metadata: ChunkMetadata;
}

export interface SearchOptions {
  /** Number of results to return */
  limit?: number;
  /** Minimum score threshold */
  scoreThreshold?: number;
  /** Filter by group */
  group?: string;
  /** Filter by source type */
  sourceType?: string;
}

/**
 * Search for similar chunks in Qdrant
 */
export async function searchChunks(
  collection: string,
  queryVector: number[],
  options: SearchOptions = {}
): Promise<SearchResult[]> {
  const client = makeQdrantClient();
  const { limit = 10, scoreThreshold = 0.5, group, sourceType } = options;

  // Build filter conditions
  const mustConditions: Array<{
    key: string;
    match: { value: string };
  }> = [];

  if (group) {
    mustConditions.push({
      key: "group",
      match: { value: group },
    });
  }

  if (sourceType) {
    mustConditions.push({
      key: "source_type",
      match: { value: sourceType },
    });
  }

  const results = await client.search(collection, {
    vector: queryVector,
    limit,
    score_threshold: scoreThreshold,
    with_payload: true,
    filter: mustConditions.length > 0 ? { must: mustConditions } : undefined,
  });

  return results.map((result) => ({
    chunk_id: String(result.id),
    score: result.score,
    text: (result.payload as Record<string, unknown>)?.text as string ?? "",
    metadata: result.payload as unknown as ChunkMetadata,
  }));
}

/**
 * Convert search results to citations
 */
export function resultsToCitations(results: SearchResult[]): Citation[] {
  // Dedupe by doc_id to avoid multiple citations from same document
  const seenDocs = new Set<string>();
  const citations: Citation[] = [];

  for (const result of results) {
    if (!seenDocs.has(result.metadata.doc_id)) {
      seenDocs.add(result.metadata.doc_id);
      citations.push({
        title: result.metadata.title,
        url: result.metadata.url,
        published_at: result.metadata.published_at,
        chunk_id: result.chunk_id,
      });
    }
  }

  return citations;
}
