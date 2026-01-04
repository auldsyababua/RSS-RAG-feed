/**
 * Backfill script
 * Triggers backfill jobs for all sources
 */

import { Queue } from "bullmq";
import { loadSourcesConfig } from "@rag-feeds/config";

const CONFIG_DIR = process.env.CONFIG_DIR ?? "./config";

const connection = {
  host: process.env.REDIS_HOST ?? "127.0.0.1",
  port: parseInt(process.env.REDIS_PORT ?? "6379", 10),
};

async function main(): Promise<void> {
  console.log("Starting backfill...");

  // Load config
  const config = loadSourcesConfig(CONFIG_DIR);
  console.log(`Found ${config.sources.length} sources`);

  const queue = new Queue("ingest", { connection });

  try {
    for (const source of config.sources) {
      if (!source.enabled) {
        console.log(`Skipping disabled source: ${source.id}`);
        continue;
      }

      console.log(`Queueing backfill for: ${source.id}`);
      await queue.add("backfill_source", {
        type: "backfill_source",
        source_id: source.id,
        max_items: config.polling.backfill.max_items_per_source,
      });
    }

    console.log("Backfill jobs queued!");
  } finally {
    await queue.close();
  }
}

main().catch((error) => {
  console.error("Backfill failed:", error);
  process.exit(1);
});
