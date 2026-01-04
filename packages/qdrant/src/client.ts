import { QdrantClient } from "@qdrant/js-client-rest";

export interface QdrantConfig {
  host: string;
  port: number;
  apiKey?: string;
}

const DEFAULT_CONFIG: QdrantConfig = {
  host: process.env.QDRANT_HOST ?? "127.0.0.1",
  port: parseInt(process.env.QDRANT_PORT ?? "6333", 10),
  apiKey: process.env.QDRANT_API_KEY,
};

let clientInstance: QdrantClient | null = null;

export function makeQdrantClient(config: QdrantConfig = DEFAULT_CONFIG): QdrantClient {
  if (!clientInstance) {
    clientInstance = new QdrantClient({
      host: config.host,
      port: config.port,
      apiKey: config.apiKey,
    });
  }
  return clientInstance;
}

/**
 * Ensure collection exists with proper schema
 */
export async function ensureCollection(
  client: QdrantClient,
  collectionName: string,
  vectorSize: number
): Promise<void> {
  const collections = await client.getCollections();
  const exists = collections.collections.some((c) => c.name === collectionName);

  if (!exists) {
    await client.createCollection(collectionName, {
      vectors: {
        size: vectorSize,
        distance: "Cosine",
      },
    });
  }
}

/**
 * Check Qdrant connectivity
 */
export async function checkConnection(
  config: QdrantConfig = DEFAULT_CONFIG
): Promise<boolean> {
  try {
    const client = new QdrantClient({
      host: config.host,
      port: config.port,
      apiKey: config.apiKey,
    });
    await client.getCollections();
    return true;
  } catch {
    return false;
  }
}
