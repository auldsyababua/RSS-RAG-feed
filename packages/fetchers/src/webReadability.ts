import { JSDOM } from "jsdom";
import { Readability } from "@mozilla/readability";
import { createLogger } from "@rag-feeds/observability";

const logger = createLogger("fetchers:web");

export interface WebArticle {
  title: string;
  content: string;
  textContent: string;
  author: string | null;
  publishedTime: Date | null;
  siteName: string | null;
}

export interface WebFetchOptions {
  /** Timeout in milliseconds */
  timeout?: number;
  /** User agent string */
  userAgent?: string;
}

const DEFAULT_OPTIONS: Required<WebFetchOptions> = {
  timeout: 30000,
  userAgent: "rag-feeds/0.1.0 (compatible; Readability)",
};

/**
 * Fetch and extract article content from a web page using Readability
 */
export async function fetchWebArticle(
  url: string,
  options: WebFetchOptions = {}
): Promise<WebArticle | null> {
  const opts = { ...DEFAULT_OPTIONS, ...options };
  logger.info({ url }, "Fetching web article");

  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), opts.timeout);

    const response = await fetch(url, {
      headers: {
        "User-Agent": opts.userAgent,
        Accept: "text/html,application/xhtml+xml",
      },
      signal: controller.signal,
    });

    clearTimeout(timeoutId);

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}: ${response.statusText}`);
    }

    const html = await response.text();
    const dom = new JSDOM(html, { url });

    // Extract metadata from meta tags
    const doc = dom.window.document;
    const ogTitle = doc.querySelector('meta[property="og:title"]')?.getAttribute("content");
    const ogAuthor = doc.querySelector('meta[name="author"]')?.getAttribute("content");
    const ogSiteName = doc.querySelector('meta[property="og:site_name"]')?.getAttribute("content");
    const publishedTime =
      doc.querySelector('meta[property="article:published_time"]')?.getAttribute("content") ??
      doc.querySelector('meta[name="date"]')?.getAttribute("content") ??
      doc.querySelector("time")?.getAttribute("datetime");

    // Use Readability to extract main content
    const reader = new Readability(doc);
    const article = reader.parse();

    if (!article) {
      logger.warn({ url }, "Readability failed to parse article");
      return null;
    }

    logger.info(
      { url, title: article.title, textLength: article.textContent.length },
      "Extracted web article"
    );

    return {
      title: article.title || ogTitle || "Untitled",
      content: article.content,
      textContent: article.textContent,
      author: article.byline || ogAuthor || null,
      publishedTime: publishedTime ? new Date(publishedTime) : null,
      siteName: article.siteName || ogSiteName || null,
    };
  } catch (error) {
    logger.error({ url, error }, "Failed to fetch web article");
    throw error;
  }
}

/**
 * Check if a URL is likely to need a headless browser
 * (SPA, JS-rendered content, etc.)
 */
export function needsHeadlessBrowser(url: string): boolean {
  const jsHeavyDomains = [
    "twitter.com",
    "x.com",
    "instagram.com",
    "facebook.com",
    "linkedin.com",
  ];

  try {
    const parsed = new URL(url);
    return jsHeavyDomains.some((domain) => parsed.host.includes(domain));
  } catch {
    return false;
  }
}
