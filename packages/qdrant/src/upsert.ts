import { makeQdrantClient } from "./client.js";
import { qdrantUpsertDuration } from "@rag-feeds/observability";
import type { ChunkMetadata } from "@rag-feeds/core";

export interface QdrantPoint {
  id: string;
  vector: number[];
  payload: ChunkMetadata;
}

/**
 * Upsert chunks into Qdrant collection
 * Uses Qdrant's upsert semantics: insert new or update existing by ID
 */
export async function upsertChunks(
  collection: string,
  points: QdrantPoint[]
): Promise<void> {
  const client = makeQdrantClient();
  const endTimer = qdrantUpsertDuration.startTimer();

  try {
    await client.upsert(collection, {
      wait: true,
      points: points.map((p) => ({
        id: p.id,
        vector: p.vector,
        payload: p.payload as Record<string, unknown>,
      })),
    });
    endTimer({ status: "success" });
  } catch (error) {
    endTimer({ status: "error" });
    throw error;
  }
}

/**
 * Upsert a single chunk
 */
export async function upsertChunk(
  collection: string,
  point: QdrantPoint
): Promise<void> {
  return upsertChunks(collection, [point]);
}

/**
 * Delete points by document ID
 */
export async function deleteByDocId(
  collection: string,
  docId: string
): Promise<void> {
  const client = makeQdrantClient();

  await client.delete(collection, {
    wait: true,
    filter: {
      must: [
        {
          key: "doc_id",
          match: {
            value: docId,
          },
        },
      ],
    },
  });
}
