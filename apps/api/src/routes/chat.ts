import type { FastifyInstance, FastifyRequest, FastifyReply } from "fastify";
import { searchChunks, resultsToCitations } from "@rag-feeds/qdrant";
import type { ChatResponse, Citation } from "@rag-feeds/core";
import { createLogger } from "@rag-feeds/observability";

const logger = createLogger("routes:chat");

const QDRANT_COLLECTION = process.env.QDRANT_COLLECTION ?? "rag-feeds";

interface ChatRequestBody {
  message: string;
  group?: string;
  top_k?: number;
}

/**
 * Placeholder embedding function - replace with your actual embedding model
 */
async function embedQuery(text: string): Promise<number[]> {
  // TODO: Replace with actual embedding model call
  // This should use the same embedding model as ingestion
  const vector = Array.from({ length: 384 }, () => Math.random() * 2 - 1);
  const magnitude = Math.sqrt(vector.reduce((sum, v) => sum + v * v, 0));
  return vector.map((v) => v / magnitude);
}

/**
 * Placeholder LLM function - replace with your actual LLM
 */
async function generateAnswer(
  query: string,
  contexts: Array<{ text: string; citation: Citation }>
): Promise<string> {
  // TODO: Replace with actual LLM call
  // This should call your local LLM with the query and retrieved contexts

  if (contexts.length === 0) {
    return "I couldn't find any relevant information to answer your question.";
  }

  // Placeholder response that references the sources
  const sourceRefs = contexts
    .map((c, i) => `[${i + 1}] ${c.citation.title}`)
    .join("\n");

  return `Based on the retrieved documents:\n\n${contexts
    .map((c) => c.text.slice(0, 200) + "...")
    .join("\n\n")}\n\nSources:\n${sourceRefs}`;
}

export async function chatRoutes(fastify: FastifyInstance): Promise<void> {
  fastify.post<{ Body: ChatRequestBody }>(
    "/chat",
    {
      schema: {
        body: {
          type: "object",
          required: ["message"],
          properties: {
            message: { type: "string", minLength: 1 },
            group: { type: "string" },
            top_k: { type: "number", minimum: 1, maximum: 20, default: 5 },
          },
        },
        response: {
          200: {
            type: "object",
            properties: {
              answer: { type: "string" },
              citations: {
                type: "array",
                items: {
                  type: "object",
                  properties: {
                    title: { type: "string" },
                    url: { type: "string" },
                    published_at: { type: "string" },
                    chunk_id: { type: "string" },
                  },
                },
              },
            },
          },
        },
      },
    },
    async (
      request: FastifyRequest<{ Body: ChatRequestBody }>,
      reply: FastifyReply
    ): Promise<ChatResponse> => {
      const { message, group, top_k = 5 } = request.body;

      logger.info({ message, group, top_k }, "Processing chat request");

      try {
        // Embed the query
        const queryVector = await embedQuery(message);

        // Search for relevant chunks
        const results = await searchChunks(QDRANT_COLLECTION, queryVector, {
          limit: top_k,
          group,
          scoreThreshold: 0.3,
        });

        logger.info({ resultCount: results.length }, "Retrieved chunks");

        // Convert to citations
        const citations = resultsToCitations(results);

        // Build contexts for LLM
        const contexts = results.map((r) => ({
          text: r.text,
          citation: {
            title: r.metadata.title,
            url: r.metadata.url,
            published_at: r.metadata.published_at,
            chunk_id: r.chunk_id,
          },
        }));

        // Generate answer
        const answer = await generateAnswer(message, contexts);

        logger.info({ citationCount: citations.length }, "Generated response");

        return { answer, citations };
      } catch (error) {
        logger.error({ error }, "Chat request failed");
        throw error;
      }
    }
  );
}
