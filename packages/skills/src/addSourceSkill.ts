import fs from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import YAML from "yaml";
import { Queue } from "bullmq";
import { loadSourcesConfig, type SourceType } from "@rag-feeds/config";
import { createLogger } from "@rag-feeds/observability";

const logger = createLogger("skills:addSource");

export const AddSourceInputSchema = z.object({
  url: z.string().url(),
  group: z.string().min(1),
  type: z.enum(["rss", "youtube_channel", "youtube_video", "web", "podcast_rss"]).optional(),
  id: z.string().min(1).optional(),
});

export type AddSourceInput = z.infer<typeof AddSourceInputSchema>;

export interface AddSourceResult {
  success: boolean;
  sourceId: string;
  message: string;
}

/**
 * Infer source type from URL
 */
function inferSourceType(url: string): SourceType {
  const parsed = new URL(url);

  if (parsed.host.includes("youtube.com") || parsed.host.includes("youtu.be")) {
    // Check if it's a channel or video
    if (url.includes("/channel/") || url.includes("/@")) {
      return "youtube_channel";
    }
    return "youtube_video";
  }

  if (parsed.pathname.includes("feed") || parsed.pathname.includes("rss")) {
    return "rss";
  }

  // Default to web
  return "web";
}

/**
 * Generate a source ID from URL
 */
function generateSourceId(url: string): string {
  const parsed = new URL(url);
  // Use host + first path segment
  const pathPart = parsed.pathname.split("/")[1] ?? "";
  const id = `${parsed.host.replace(/\./g, "-")}${pathPart ? "-" + pathPart : ""}`;
  return id.toLowerCase().replace(/[^a-z0-9-]/g, "");
}

/**
 * Add a new source to the configuration
 */
export async function addSource(
  input: AddSourceInput,
  configDir: string,
  connection: { host: string; port: number }
): Promise<AddSourceResult> {
  // Validate input
  const validated = AddSourceInputSchema.parse(input);

  const sourceId = validated.id ?? generateSourceId(validated.url);
  const sourceType = validated.type ?? inferSourceType(validated.url);

  logger.info({ sourceId, url: validated.url, type: sourceType, group: validated.group }, "Adding source");

  try {
    // Load current config
    const configPath = path.join(configDir, "sources.yaml");
    const currentConfig = loadSourcesConfig(configDir);

    // Check if group exists
    if (!currentConfig.groups.find((g) => g.id === validated.group)) {
      return {
        success: false,
        sourceId,
        message: `Group "${validated.group}" does not exist`,
      };
    }

    // Check if source already exists
    if (currentConfig.sources.find((s) => s.id === sourceId)) {
      return {
        success: false,
        sourceId,
        message: `Source "${sourceId}" already exists`,
      };
    }

    // Add new source
    const newSource = {
      id: sourceId,
      type: sourceType,
      group: validated.group,
      url: validated.url,
      enabled: true,
    };

    currentConfig.sources.push(newSource);

    // Write updated config
    const yamlContent = YAML.stringify({
      groups: currentConfig.groups,
      sources: currentConfig.sources,
      polling: currentConfig.polling,
    });

    await fs.writeFile(configPath, yamlContent, "utf-8");

    // Trigger backfill job
    const queue = new Queue("ingest", { connection });
    await queue.add("backfill_source", {
      type: "backfill_source",
      source_id: sourceId,
      max_items: currentConfig.polling.backfill.max_items_per_source,
    });
    await queue.close();

    logger.info({ sourceId }, "Source added successfully");

    return {
      success: true,
      sourceId,
      message: `Added source "${sourceId}" and triggered backfill`,
    };
  } catch (error) {
    logger.error({ sourceId, error }, "Failed to add source");
    return {
      success: false,
      sourceId,
      message: `Failed to add source: ${error instanceof Error ? error.message : String(error)}`,
    };
  }
}
