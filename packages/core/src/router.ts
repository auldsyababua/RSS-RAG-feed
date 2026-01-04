import type { RoutingConfig, RoutingRule } from "@rag-feeds/config";

export type HandlerType = "youtube" | "rss" | "web_readability" | "podcast";

/**
 * Router for determining which handler to use for a URL
 */
export class ContentRouter {
  private rules: RoutingRule[];
  private defaultGroup: string;

  constructor(config: RoutingConfig) {
    this.rules = config.rules;
    this.defaultGroup = config.defaults.group;
  }

  /**
   * Determine the handler for a given URL
   */
  getHandler(url: string): HandlerType {
    const parsed = new URL(url);

    for (const rule of this.rules) {
      if (rule.match.host && parsed.host.includes(rule.match.host)) {
        return rule.handler;
      }
      if (rule.match.regex) {
        const regex = new RegExp(rule.match.regex, "i");
        if (regex.test(url)) {
          return rule.handler;
        }
      }
    }

    // Default fallback based on URL patterns
    if (
      parsed.host.includes("youtube.com") ||
      parsed.host.includes("youtu.be")
    ) {
      return "youtube";
    }

    // Default to web_readability for unknown URLs
    return "web_readability";
  }

  /**
   * Get the default group for new items
   */
  getDefaultGroup(): string {
    return this.defaultGroup;
  }
}
