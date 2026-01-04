import { z } from "zod";
import { Queue } from "bullmq";
import { ContentRouter, type HandlerType } from "@rag-feeds/core";
import { loadRoutingConfig } from "@rag-feeds/config";
import { createLogger } from "@rag-feeds/observability";

const logger = createLogger("skills:ingestUrl");

export const IngestUrlInputSchema = z.object({
  url: z.string().url(),
  group: z.string().min(1).optional(),
});

export type IngestUrlInput = z.infer<typeof IngestUrlInputSchema>;

export interface IngestUrlResult {
  success: boolean;
  jobId: string | null;
  handler: HandlerType;
  message: string;
}

/**
 * Ingest a single URL using the routing rules
 */
export async function ingestUrl(
  input: IngestUrlInput,
  configDir: string,
  connection: { host: string; port: number }
): Promise<IngestUrlResult> {
  // Validate input
  const validated = IngestUrlInputSchema.parse(input);

  logger.info({ url: validated.url, group: validated.group }, "Ingesting URL");

  try {
    // Load routing config and create router
    const routingConfig = loadRoutingConfig(configDir);
    const router = new ContentRouter(routingConfig);

    // Determine handler
    const handler = router.getHandler(validated.url);
    const group = validated.group ?? router.getDefaultGroup();

    // Create job based on handler type
    const queue = new Queue("ingest", { connection });

    const job = await queue.add("ingest_item", {
      type: "ingest_item",
      source_id: `manual-${Date.now()}`,
      url: validated.url,
      group,
      handler,
    });

    await queue.close();

    logger.info({ url: validated.url, handler, jobId: job.id }, "URL queued for ingestion");

    return {
      success: true,
      jobId: job.id ?? null,
      handler,
      message: `Queued URL for ingestion using ${handler} handler`,
    };
  } catch (error) {
    logger.error({ url: validated.url, error }, "Failed to queue URL");
    return {
      success: false,
      jobId: null,
      handler: "web_readability",
      message: `Failed to queue URL: ${error instanceof Error ? error.message : String(error)}`,
    };
  }
}
