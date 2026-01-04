import {
  Registry,
  Counter,
  Gauge,
  Histogram,
  collectDefaultMetrics,
} from "prom-client";

// Create a custom registry
export const registry = new Registry();

// Collect default Node.js metrics
collectDefaultMetrics({ register: registry });

// Ingestion metrics
export const ingestItemsTotal = new Counter({
  name: "ingest_items_total",
  help: "Total number of items ingested",
  labelNames: ["status", "source_type", "group"] as const,
  registers: [registry],
});

export const ingestFailuresTotal = new Counter({
  name: "ingest_failures_total",
  help: "Total number of ingestion failures",
  labelNames: ["scope"] as const,
  registers: [registry],
});

export const lastPollTimestamp = new Gauge({
  name: "last_poll_timestamp",
  help: "Timestamp of last successful poll",
  labelNames: ["source_id"] as const,
  registers: [registry],
});

export const queueLag = new Gauge({
  name: "queue_lag",
  help: "Number of jobs waiting in queue",
  labelNames: ["queue_name"] as const,
  registers: [registry],
});

export const embeddingDuration = new Histogram({
  name: "embedding_duration_seconds",
  help: "Duration of embedding operations in seconds",
  labelNames: ["status"] as const,
  buckets: [0.1, 0.5, 1, 2, 5, 10],
  registers: [registry],
});

export const qdrantUpsertDuration = new Histogram({
  name: "qdrant_upsert_duration_seconds",
  help: "Duration of Qdrant upsert operations in seconds",
  labelNames: ["status"] as const,
  buckets: [0.05, 0.1, 0.25, 0.5, 1, 2],
  registers: [registry],
});

/**
 * Get metrics output for Prometheus scraping
 */
export async function getMetrics(): Promise<string> {
  return registry.metrics();
}

/**
 * Get content type for Prometheus response
 */
export function getMetricsContentType(): string {
  return registry.contentType;
}
