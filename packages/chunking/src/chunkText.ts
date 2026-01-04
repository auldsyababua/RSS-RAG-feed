import { createChunk, type Document, type Chunk } from "@rag-feeds/core";

export interface ChunkOptions {
  /** Maximum characters per chunk */
  maxChunkSize?: number;
  /** Overlap between chunks in characters */
  overlap?: number;
  /** Separator to split on (defaults to sentence boundaries) */
  separator?: RegExp;
}

const DEFAULT_OPTIONS: Required<ChunkOptions> = {
  maxChunkSize: 1000,
  overlap: 200,
  separator: /(?<=[.!?])\s+/,
};

/**
 * Split text into sentences
 */
function splitIntoSentences(text: string, separator: RegExp): string[] {
  return text.split(separator).filter((s) => s.trim().length > 0);
}

/**
 * Chunk a document's raw text into overlapping segments
 */
export function chunkDocument(
  doc: Document,
  options: ChunkOptions = {}
): Chunk[] {
  const opts = { ...DEFAULT_OPTIONS, ...options };
  const { maxChunkSize, overlap, separator } = opts;

  const text = doc.raw_text.trim();
  if (!text) {
    return [];
  }

  // If text is smaller than max chunk size, return single chunk
  if (text.length <= maxChunkSize) {
    return [createChunk(doc, text, 0, 0, text.length)];
  }

  const sentences = splitIntoSentences(text, separator);
  const chunks: Chunk[] = [];
  let currentChunk = "";
  let chunkStart = 0;
  let currentOffset = 0;

  for (const sentence of sentences) {
    const trimmedSentence = sentence.trim();
    if (!trimmedSentence) continue;

    // If adding this sentence exceeds max size, save current chunk
    if (
      currentChunk.length > 0 &&
      currentChunk.length + trimmedSentence.length + 1 > maxChunkSize
    ) {
      const chunkEnd = currentOffset;
      chunks.push(
        createChunk(doc, currentChunk.trim(), chunks.length, chunkStart, chunkEnd)
      );

      // Start new chunk with overlap
      const overlapStart = Math.max(0, currentChunk.length - overlap);
      currentChunk = currentChunk.slice(overlapStart);
      chunkStart = chunkEnd - currentChunk.length;
    }

    currentChunk += (currentChunk ? " " : "") + trimmedSentence;
    currentOffset += trimmedSentence.length + 1; // +1 for space
  }

  // Don't forget the last chunk
  if (currentChunk.trim()) {
    chunks.push(
      createChunk(
        doc,
        currentChunk.trim(),
        chunks.length,
        chunkStart,
        text.length
      )
    );
  }

  return chunks;
}

/**
 * Chunk text without document context (for testing)
 */
export function chunkText(text: string, options: ChunkOptions = {}): string[] {
  const opts = { ...DEFAULT_OPTIONS, ...options };
  const { maxChunkSize, overlap, separator } = opts;

  if (text.length <= maxChunkSize) {
    return [text];
  }

  const sentences = splitIntoSentences(text, separator);
  const chunks: string[] = [];
  let currentChunk = "";

  for (const sentence of sentences) {
    const trimmed = sentence.trim();
    if (!trimmed) continue;

    if (
      currentChunk.length > 0 &&
      currentChunk.length + trimmed.length + 1 > maxChunkSize
    ) {
      chunks.push(currentChunk.trim());
      // Start with overlap
      const overlapStart = Math.max(0, currentChunk.length - overlap);
      currentChunk = currentChunk.slice(overlapStart);
    }

    currentChunk += (currentChunk ? " " : "") + trimmed;
  }

  if (currentChunk.trim()) {
    chunks.push(currentChunk.trim());
  }

  return chunks;
}
