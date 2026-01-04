import { Queue } from "bullmq";
import { loadSourcesConfig } from "@rag-feeds/config";
import { createLogger } from "@rag-feeds/observability";

const logger = createLogger("scheduler");

// Connection to Dragonfly/Redis
const connection = {
  host: process.env.REDIS_HOST ?? "127.0.0.1",
  port: parseInt(process.env.REDIS_PORT ?? "6379", 10),
};

const CONFIG_DIR = process.env.CONFIG_DIR ?? "./config";

/**
 * Register all job schedulers using BullMQ's upsertJobScheduler
 */
export async function registerSchedulers(): Promise<void> {
  const queue = new Queue("ingest", { connection });

  try {
    // Load config to get polling interval
    const config = loadSourcesConfig(CONFIG_DIR);
    const intervalMs = config.polling.interval_minutes * 60 * 1000;

    logger.info(
      { intervalMinutes: config.polling.interval_minutes },
      "Registering job schedulers"
    );

    // Poll all sources periodically
    await queue.upsertJobScheduler(
      "poll-all-sources",
      { every: intervalMs },
      {
        name: "poll_all_sources",
        data: { type: "poll_all_sources" },
      }
    );

    logger.info("Registered poll-all-sources scheduler");

    // Register individual source schedulers
    for (const source of config.sources) {
      if (!source.enabled) continue;

      await queue.upsertJobScheduler(
        `poll-source-${source.id}`,
        { every: intervalMs },
        {
          name: "poll_source",
          data: { type: "poll_source", source_id: source.id },
        }
      );

      logger.info({ sourceId: source.id }, "Registered source scheduler");
    }

    logger.info(
      { totalSources: config.sources.filter((s) => s.enabled).length },
      "All schedulers registered"
    );
  } finally {
    await queue.close();
  }
}

/**
 * Trigger immediate poll for catch-up after downtime
 */
export async function triggerImmediatePoll(): Promise<void> {
  const queue = new Queue("ingest", { connection });

  try {
    logger.info("Triggering immediate poll for catch-up");

    await queue.add(
      "poll_all_sources",
      { type: "poll_all_sources" },
      { priority: 1 } // High priority
    );

    logger.info("Immediate poll triggered");
  } finally {
    await queue.close();
  }
}

/**
 * Main entry point
 */
async function main(): Promise<void> {
  logger.info("Starting scheduler");

  try {
    // Register all schedulers
    await registerSchedulers();

    // Trigger immediate poll on startup (catch-up logic)
    await triggerImmediatePoll();

    logger.info("Scheduler initialized successfully");

    // Keep process alive
    process.on("SIGINT", () => {
      logger.info("Received SIGINT, shutting down");
      process.exit(0);
    });

    process.on("SIGTERM", () => {
      logger.info("Received SIGTERM, shutting down");
      process.exit(0);
    });

    // Keep alive
    setInterval(() => {
      logger.debug("Scheduler heartbeat");
    }, 60000);
  } catch (error) {
    logger.error({ error }, "Scheduler failed to initialize");
    process.exit(1);
  }
}

main();
