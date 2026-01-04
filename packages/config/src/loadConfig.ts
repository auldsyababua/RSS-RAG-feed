import fs from "node:fs";
import path from "node:path";
import YAML from "yaml";
import {
  SourcesConfigSchema,
  RoutingConfigSchema,
  type SourcesConfig,
  type RoutingConfig,
} from "./schema.js";

export function loadSourcesConfig(configDir: string): SourcesConfig {
  const p = path.join(configDir, "sources.yaml");
  const raw = fs.readFileSync(p, "utf8");
  const parsed = YAML.parse(raw);
  return SourcesConfigSchema.parse(parsed);
}

export function loadRoutingConfig(configDir: string): RoutingConfig {
  const p = path.join(configDir, "routing.yaml");
  const raw = fs.readFileSync(p, "utf8");
  const parsed = YAML.parse(raw);
  return RoutingConfigSchema.parse(parsed);
}

export function loadAllConfig(configDir: string): {
  sources: SourcesConfig;
  routing: RoutingConfig;
} {
  return {
    sources: loadSourcesConfig(configDir),
    routing: loadRoutingConfig(configDir),
  };
}
