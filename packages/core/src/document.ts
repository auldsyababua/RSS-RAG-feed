import crypto from "node:crypto";
import type { SourceType } from "@rag-feeds/config";
import type { Document, Chunk, ChunkMetadata } from "./types.js";

/**
 * Generate a stable UUID for a document based on its URL
 */
export function generateDocId(url: string): string {
  return crypto.createHash("sha256").update(url).digest("hex").slice(0, 32);
}

/**
 * Generate a content hash for change detection
 */
export function generateContentHash(content: string): string {
  return crypto.createHash("sha256").update(content).digest("hex");
}

/**
 * Generate a chunk ID from doc_id and chunk_index
 */
export function generateChunkId(docId: string, chunkIndex: number): string {
  return `${docId}:${chunkIndex}`;
}

/**
 * Create a normalized document from raw content
 */
export function createDocument(params: {
  url: string;
  source_type: SourceType;
  group: string;
  title: string;
  author?: string | null;
  published_at: Date;
  raw_text: string;
}): Document {
  return {
    doc_id: generateDocId(params.url),
    source_type: params.source_type,
    group: params.group,
    title: params.title,
    author: params.author ?? null,
    published_at: params.published_at,
    url: params.url,
    raw_text: params.raw_text,
    content_hash: generateContentHash(params.raw_text),
  };
}

/**
 * Create chunk metadata for Qdrant payload
 */
export function createChunkMetadata(
  doc: Document,
  chunkIndex: number
): ChunkMetadata {
  return {
    url: doc.url,
    title: doc.title,
    author: doc.author,
    published_at: doc.published_at.toISOString(),
    source_type: doc.source_type,
    group: doc.group,
    doc_id: doc.doc_id,
    chunk_index: chunkIndex,
  };
}

/**
 * Create a chunk from a document and text segment
 */
export function createChunk(
  doc: Document,
  text: string,
  chunkIndex: number,
  startOffset?: number,
  endOffset?: number
): Chunk {
  return {
    chunk_id: generateChunkId(doc.doc_id, chunkIndex),
    doc_id: doc.doc_id,
    chunk_index: chunkIndex,
    text,
    start_offset: startOffset,
    end_offset: endOffset,
    metadata: createChunkMetadata(doc, chunkIndex),
  };
}
