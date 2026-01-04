import { Worker, Job } from "bullmq";
import { createLogger, queueLag } from "@rag-feeds/observability";
import { initDb, closeDb } from "./db.js";
import { pollSource, pollAllSources } from "./processors/pollSource.js";
import { ingestItem } from "./processors/ingestItem.js";

const logger = createLogger("worker");

// Connection to Dragonfly/Redis
const connection = {
  host: process.env.REDIS_HOST ?? "127.0.0.1",
  port: parseInt(process.env.REDIS_PORT ?? "6379", 10),
};

type JobData =
  | { type: "poll_all_sources" }
  | { type: "poll_source"; source_id: string }
  | {
      type: "ingest_item";
      source_id: string;
      url: string;
      guid?: string;
      title?: string;
      published_at?: string;
      group?: string;
      handler?: string;
    }
  | { type: "backfill_source"; source_id: string; max_items: number };

/**
 * Process a job based on its type
 */
async function processJob(job: Job<JobData>): Promise<void> {
  const { data } = job;
  logger.info({ jobId: job.id, type: data.type }, "Processing job");

  switch (data.type) {
    case "poll_all_sources":
      await pollAllSources(data, connection);
      break;

    case "poll_source":
      await pollSource(data, connection);
      break;

    case "ingest_item":
      await ingestItem(data);
      break;

    case "backfill_source":
      // Backfill is essentially a poll with higher item limit
      await pollSource(
        { type: "poll_source", source_id: data.source_id },
        connection
      );
      break;

    default:
      logger.warn({ data }, "Unknown job type");
  }
}

/**
 * Start the worker
 */
async function main(): Promise<void> {
  logger.info("Starting worker");

  // Initialize database
  initDb();
  logger.info("Database initialized");

  // Create worker
  const worker = new Worker<JobData>("ingest", processJob, {
    connection,
    concurrency: parseInt(process.env.WORKER_CONCURRENCY ?? "5", 10),
    removeOnComplete: { count: 1000 },
    removeOnFail: { count: 5000 },
  });

  // Handle worker events
  worker.on("completed", (job) => {
    logger.info({ jobId: job.id, type: job.data.type }, "Job completed");
  });

  worker.on("failed", (job, error) => {
    logger.error(
      { jobId: job?.id, type: job?.data.type, error: error.message },
      "Job failed"
    );
  });

  worker.on("error", (error) => {
    logger.error({ error: error.message }, "Worker error");
  });

  // Update queue lag metric periodically
  setInterval(async () => {
    try {
      const counts = await worker.getJobCounts();
      queueLag.set({ queue_name: "ingest" }, counts.waiting + counts.delayed);
    } catch (error) {
      logger.error({ error }, "Failed to update queue lag metric");
    }
  }, 10000);

  // Graceful shutdown
  const shutdown = async () => {
    logger.info("Shutting down worker");
    await worker.close();
    closeDb();
    process.exit(0);
  };

  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);

  logger.info("Worker started successfully");
}

main().catch((error) => {
  logger.error({ error }, "Worker failed to start");
  process.exit(1);
});
