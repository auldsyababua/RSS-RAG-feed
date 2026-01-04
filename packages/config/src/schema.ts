import { z } from "zod";

// ---- sources.yaml ----
export const GroupSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
});

export const SourceTypeSchema = z.enum([
  "rss",
  "youtube_channel",
  "youtube_video",
  "web",
  "podcast_rss",
]);

export const SourceSchema = z.object({
  id: z.string().min(1),
  type: SourceTypeSchema,
  group: z.string().min(1),
  url: z.string().url(),
  enabled: z.boolean().optional().default(true),
});

export const SourcesConfigSchema = z
  .object({
    groups: z.array(GroupSchema).min(1),
    sources: z.array(SourceSchema).default([]),
    polling: z
      .object({
        interval_minutes: z.number().int().min(1).max(24 * 60).default(30),
        backfill: z
          .object({
            max_items_per_source: z.number().int().min(1).max(500).default(50),
          })
          .default({}),
      })
      .default({}),
  })
  .superRefine((cfg, ctx) => {
    const groupIds = new Set(cfg.groups.map((g) => g.id));
    for (const s of cfg.sources) {
      if (!groupIds.has(s.group)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `sources[].group "${s.group}" not found in groups[].id`,
          path: ["sources"],
        });
      }
    }
  });

// ---- routing.yaml ----
export const RouteMatchSchema = z
  .object({
    host: z.string().min(1).optional(),
    regex: z.string().min(1).optional(),
  })
  .superRefine((m, ctx) => {
    const hasHost = typeof m.host === "string";
    const hasRegex = typeof m.regex === "string";
    if (hasHost === hasRegex) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "match must include exactly one of {host, regex}",
      });
    }
    if (m.regex) {
      try {
        new RegExp(m.regex);
      } catch {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `invalid regex: ${m.regex}`,
        });
      }
    }
  });

export const RoutingRuleSchema = z.object({
  match: RouteMatchSchema,
  handler: z.enum(["youtube", "rss", "web_readability", "podcast"]),
});

export const RoutingConfigSchema = z.object({
  rules: z.array(RoutingRuleSchema).default([]),
  defaults: z.object({
    group: z.string().min(1),
  }),
});

// Inferred types
export type Group = z.infer<typeof GroupSchema>;
export type SourceType = z.infer<typeof SourceTypeSchema>;
export type Source = z.infer<typeof SourceSchema>;
export type SourcesConfig = z.infer<typeof SourcesConfigSchema>;
export type RouteMatch = z.infer<typeof RouteMatchSchema>;
export type RoutingRule = z.infer<typeof RoutingRuleSchema>;
export type RoutingConfig = z.infer<typeof RoutingConfigSchema>;
