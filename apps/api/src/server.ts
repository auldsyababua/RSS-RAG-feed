import Fastify from "fastify";
import cors from "@fastify/cors";
import { createLogger } from "@rag-feeds/observability";
import { chatRoutes } from "./routes/chat.js";
import { adminRoutes } from "./routes/admin.js";
import { metricsRoutes } from "./routes/metrics.js";

const logger = createLogger("api");

const PORT = parseInt(process.env.API_PORT ?? "3000", 10);
const HOST = process.env.API_HOST ?? "0.0.0.0";

async function main(): Promise<void> {
  const fastify = Fastify({
    logger: false, // We use our own logger
  });

  // Register CORS
  await fastify.register(cors, {
    origin: true,
  });

  // Register routes
  await fastify.register(chatRoutes);
  await fastify.register(adminRoutes);
  await fastify.register(metricsRoutes);

  // Global error handler
  fastify.setErrorHandler((error, request, reply) => {
    logger.error({ error: error.message, url: request.url }, "Request error");
    reply.status(500).send({
      error: "Internal Server Error",
      message: error.message,
    });
  });

  // Start server
  try {
    await fastify.listen({ port: PORT, host: HOST });
    logger.info({ port: PORT, host: HOST }, "API server started");
  } catch (error) {
    logger.error({ error }, "Failed to start server");
    process.exit(1);
  }

  // Graceful shutdown
  const shutdown = async () => {
    logger.info("Shutting down API server");
    await fastify.close();
    process.exit(0);
  };

  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

main();
