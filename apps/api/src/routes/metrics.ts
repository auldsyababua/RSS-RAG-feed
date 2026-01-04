import type { FastifyInstance } from "fastify";
import { getMetrics, getMetricsContentType } from "@rag-feeds/observability";

export async function metricsRoutes(fastify: FastifyInstance): Promise<void> {
  fastify.get("/metrics", async (_request, reply) => {
    const metrics = await getMetrics();
    reply.header("Content-Type", getMetricsContentType());
    return metrics;
  });
}
