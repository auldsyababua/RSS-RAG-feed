import type { FastifyInstance, FastifyRequest } from "fastify";
import { addSource, ingestUrl } from "@rag-feeds/skills";
import { createLogger } from "@rag-feeds/observability";

const logger = createLogger("routes:admin");

const CONFIG_DIR = process.env.CONFIG_DIR ?? "./config";
const connection = {
  host: process.env.REDIS_HOST ?? "127.0.0.1",
  port: parseInt(process.env.REDIS_PORT ?? "6379", 10),
};

interface AddSourceBody {
  url: string;
  group: string;
  type?: "rss" | "youtube_channel" | "youtube_video" | "web" | "podcast_rss";
  id?: string;
}

interface IngestUrlBody {
  url: string;
  group?: string;
}

export async function adminRoutes(fastify: FastifyInstance): Promise<void> {
  // Add a new source
  fastify.post<{ Body: AddSourceBody }>(
    "/admin/add-source",
    {
      schema: {
        body: {
          type: "object",
          required: ["url", "group"],
          properties: {
            url: { type: "string", format: "uri" },
            group: { type: "string", minLength: 1 },
            type: {
              type: "string",
              enum: ["rss", "youtube_channel", "youtube_video", "web", "podcast_rss"],
            },
            id: { type: "string", minLength: 1 },
          },
        },
        response: {
          200: {
            type: "object",
            properties: {
              success: { type: "boolean" },
              sourceId: { type: "string" },
              message: { type: "string" },
            },
          },
        },
      },
    },
    async (request: FastifyRequest<{ Body: AddSourceBody }>) => {
      const { url, group, type, id } = request.body;

      logger.info({ url, group, type }, "Adding source");

      const result = await addSource({ url, group, type, id }, CONFIG_DIR, connection);

      if (!result.success) {
        return { ...result, statusCode: 400 };
      }

      return result;
    }
  );

  // Ingest a single URL
  fastify.post<{ Body: IngestUrlBody }>(
    "/admin/ingest-url",
    {
      schema: {
        body: {
          type: "object",
          required: ["url"],
          properties: {
            url: { type: "string", format: "uri" },
            group: { type: "string", minLength: 1 },
          },
        },
        response: {
          200: {
            type: "object",
            properties: {
              success: { type: "boolean" },
              jobId: { type: "string", nullable: true },
              handler: { type: "string" },
              message: { type: "string" },
            },
          },
        },
      },
    },
    async (request: FastifyRequest<{ Body: IngestUrlBody }>) => {
      const { url, group } = request.body;

      logger.info({ url, group }, "Ingesting URL");

      const result = await ingestUrl({ url, group }, CONFIG_DIR, connection);

      if (!result.success) {
        return { ...result, statusCode: 400 };
      }

      return result;
    }
  );

  // Health check
  fastify.get("/admin/health", async () => {
    return { status: "ok", timestamp: new Date().toISOString() };
  });
}
