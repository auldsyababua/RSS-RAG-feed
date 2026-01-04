import type { SourceType } from "@rag-feeds/config";

/**
 * Canonical document model - the normalized shape for all content
 */
export interface Document {
  /** Stable UUID for the document */
  doc_id: string;
  /** Source type: rss, youtube, web, podcast */
  source_type: SourceType;
  /** Group this document belongs to */
  group: string;
  /** Document title */
  title: string;
  /** Author/creator name */
  author: string | null;
  /** Publication timestamp */
  published_at: Date;
  /** Canonical URL */
  url: string;
  /** Raw extracted text content */
  raw_text: string;
  /** Optional structured sections */
  sections?: DocumentSection[];
  /** Hash of content for change detection */
  content_hash: string;
}

export interface DocumentSection {
  heading: string;
  content: string;
  start_offset: number;
  end_offset: number;
}

/**
 * Chunk - a portion of a document for embedding
 */
export interface Chunk {
  /** Unique chunk ID: doc_id + ":" + chunk_index */
  chunk_id: string;
  /** The document this chunk belongs to */
  doc_id: string;
  /** Index of this chunk within the document */
  chunk_index: number;
  /** The text content of this chunk */
  text: string;
  /** Character offset where this chunk starts in raw_text */
  start_offset?: number;
  /** Character offset where this chunk ends in raw_text */
  end_offset?: number;
  /** Metadata for citations */
  metadata: ChunkMetadata;
}

export interface ChunkMetadata {
  url: string;
  title: string;
  author: string | null;
  published_at: string; // ISO string for serialization
  source_type: SourceType;
  group: string;
  doc_id: string;
  chunk_index: number;
}

/**
 * Citation returned in chat responses
 */
export interface Citation {
  title: string;
  url: string;
  published_at: string;
  chunk_id: string;
}

/**
 * Chat response with answer and citations
 */
export interface ChatResponse {
  answer: string;
  citations: Citation[];
}

/**
 * Job types for the queue
 */
export type JobType =
  | "poll_all_sources"
  | "poll_source"
  | "ingest_item"
  | "backfill_source";

export interface PollAllSourcesJob {
  type: "poll_all_sources";
}

export interface PollSourceJob {
  type: "poll_source";
  source_id: string;
}

export interface IngestItemJob {
  type: "ingest_item";
  source_id: string;
  url: string;
  guid?: string;
  title?: string;
  published_at?: string;
}

export interface BackfillSourceJob {
  type: "backfill_source";
  source_id: string;
  max_items: number;
}

export type Job =
  | PollAllSourcesJob
  | PollSourceJob
  | IngestItemJob
  | BackfillSourceJob;

/**
 * Item status in SQLite
 */
export type ItemStatus = "pending" | "processing" | "completed" | "failed";

/**
 * SQLite source row
 */
export interface SourceRow {
  id: string;
  type: SourceType;
  group: string;
  url: string;
  enabled: boolean;
}

/**
 * SQLite item row
 */
export interface ItemRow {
  id: string;
  source_id: string;
  canonical_url: string;
  guid_hash: string;
  published_at: string | null;
  ingested_at: string | null;
  status: ItemStatus;
  last_error: string | null;
}

/**
 * SQLite checkpoint row
 */
export interface CheckpointRow {
  source_id: string;
  last_poll_at: string;
  last_etag: string | null;
  last_modified: string | null;
}

/**
 * SQLite failure row
 */
export interface FailureRow {
  scope: string;
  key: string;
  first_seen: string;
  last_seen: string;
  count: number;
  last_error: string;
}
