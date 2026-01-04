import Parser from "rss-parser";
import { createLogger } from "@rag-feeds/observability";

const logger = createLogger("fetchers:rss");

export interface RSSItem {
  guid: string;
  title: string;
  link: string;
  pubDate: Date | null;
  content: string;
  author: string | null;
}

export interface RSSFetchResult {
  items: RSSItem[];
  etag: string | null;
  lastModified: string | null;
}

export interface RSSFetchOptions {
  /** Previous ETag for conditional requests */
  etag?: string;
  /** Previous Last-Modified for conditional requests */
  lastModified?: string;
}

const parser = new Parser({
  timeout: 30000,
  headers: {
    "User-Agent": "rag-feeds/0.1.0",
  },
});

/**
 * Fetch and parse an RSS feed
 */
export async function fetchRSS(
  url: string,
  options: RSSFetchOptions = {}
): Promise<RSSFetchResult> {
  logger.info({ url }, "Fetching RSS feed");

  // Build headers for conditional requests
  const headers: Record<string, string> = {
    "User-Agent": "rag-feeds/0.1.0",
  };

  if (options.etag) {
    headers["If-None-Match"] = options.etag;
  }
  if (options.lastModified) {
    headers["If-Modified-Since"] = options.lastModified;
  }

  try {
    // Fetch with conditional headers
    const response = await fetch(url, { headers });

    // Handle 304 Not Modified
    if (response.status === 304) {
      logger.info({ url }, "Feed not modified (304)");
      return {
        items: [],
        etag: options.etag ?? null,
        lastModified: options.lastModified ?? null,
      };
    }

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}: ${response.statusText}`);
    }

    const xml = await response.text();
    const feed = await parser.parseString(xml);

    const items: RSSItem[] = (feed.items ?? []).map((item) => ({
      guid: item.guid ?? item.link ?? item.title ?? "",
      title: item.title ?? "Untitled",
      link: item.link ?? "",
      pubDate: item.pubDate ? new Date(item.pubDate) : null,
      content:
        item.contentSnippet ??
        item.content ??
        item.summary ??
        item.description ??
        "",
      author: item.creator ?? item.author ?? null,
    }));

    logger.info({ url, itemCount: items.length }, "Fetched RSS feed");

    return {
      items,
      etag: response.headers.get("etag"),
      lastModified: response.headers.get("last-modified"),
    };
  } catch (error) {
    logger.error({ url, error }, "Failed to fetch RSS feed");
    throw error;
  }
}

/**
 * Dedupe RSS items by GUID
 */
export function dedupeItems(
  items: RSSItem[],
  existingGuids: Set<string>
): RSSItem[] {
  return items.filter((item) => !existingGuids.has(item.guid));
}
