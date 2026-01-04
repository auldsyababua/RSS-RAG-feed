/**
 * Validation script
 * Validates configs, checks connectivity, and runs dry-run tests
 */

import { loadAllConfig } from "@rag-feeds/config";
import { checkConnection } from "@rag-feeds/qdrant";
import { fetchRSS, checkYtDlp } from "@rag-feeds/fetchers";

const CONFIG_DIR = process.env.CONFIG_DIR ?? "./config";

interface ValidationResult {
  name: string;
  status: "pass" | "fail" | "skip";
  message: string;
}

const results: ValidationResult[] = [];

function log(result: ValidationResult): void {
  const icon = result.status === "pass" ? "✓" : result.status === "fail" ? "✗" : "○";
  console.log(`${icon} ${result.name}: ${result.message}`);
  results.push(result);
}

async function validateConfigs(): Promise<void> {
  console.log("\n--- Config Validation ---");

  try {
    const config = loadAllConfig(CONFIG_DIR);
    log({
      name: "sources.yaml",
      status: "pass",
      message: `Valid. ${config.sources.groups.length} groups, ${config.sources.sources.length} sources`,
    });
    log({
      name: "routing.yaml",
      status: "pass",
      message: `Valid. ${config.routing.rules.length} rules`,
    });
  } catch (error) {
    log({
      name: "Config files",
      status: "fail",
      message: error instanceof Error ? error.message : String(error),
    });
  }
}

async function checkQdrant(): Promise<void> {
  console.log("\n--- Qdrant Connectivity ---");

  const connected = await checkConnection();
  if (connected) {
    log({
      name: "Qdrant",
      status: "pass",
      message: "Connected successfully",
    });
  } else {
    log({
      name: "Qdrant",
      status: "fail",
      message: "Failed to connect to Qdrant at 127.0.0.1:6333",
    });
  }
}

async function checkDragonfly(): Promise<void> {
  console.log("\n--- Dragonfly/Redis Connectivity ---");

  const host = process.env.REDIS_HOST ?? "127.0.0.1";
  const port = parseInt(process.env.REDIS_PORT ?? "6379", 10);

  try {
    // Simple TCP connection test
    const net = await import("node:net");
    await new Promise<void>((resolve, reject) => {
      const socket = net.createConnection({ host, port }, () => {
        socket.destroy();
        resolve();
      });
      socket.on("error", reject);
      socket.setTimeout(5000, () => {
        socket.destroy();
        reject(new Error("Connection timeout"));
      });
    });

    log({
      name: "Dragonfly/Redis",
      status: "pass",
      message: `Connected to ${host}:${port}`,
    });
  } catch (error) {
    log({
      name: "Dragonfly/Redis",
      status: "fail",
      message: `Failed to connect to ${host}:${port}`,
    });
  }
}

async function checkYtDlpInstalled(): Promise<void> {
  console.log("\n--- yt-dlp ---");

  const available = await checkYtDlp();
  if (available) {
    log({
      name: "yt-dlp",
      status: "pass",
      message: "Installed and available",
    });
  } else {
    log({
      name: "yt-dlp",
      status: "fail",
      message: "Not installed or not in PATH",
    });
  }
}

async function dryRunRSS(): Promise<void> {
  console.log("\n--- Dry-run RSS Fetch ---");

  try {
    const config = loadAllConfig(CONFIG_DIR);
    const rssSource = config.sources.sources.find(
      (s) => s.type === "rss" || s.type === "podcast_rss"
    );

    if (!rssSource) {
      log({
        name: "RSS dry-run",
        status: "skip",
        message: "No RSS sources configured",
      });
      return;
    }

    const result = await fetchRSS(rssSource.url);
    log({
      name: "RSS dry-run",
      status: "pass",
      message: `Fetched ${result.items.length} items from ${rssSource.id}`,
    });
  } catch (error) {
    log({
      name: "RSS dry-run",
      status: "fail",
      message: error instanceof Error ? error.message : String(error),
    });
  }
}

async function main(): Promise<void> {
  console.log("=== rag-feeds Validation ===");

  await validateConfigs();
  await checkQdrant();
  await checkDragonfly();
  await checkYtDlpInstalled();
  await dryRunRSS();

  // Summary
  console.log("\n=== Summary ===");
  const passed = results.filter((r) => r.status === "pass").length;
  const failed = results.filter((r) => r.status === "fail").length;
  const skipped = results.filter((r) => r.status === "skip").length;

  console.log(`Passed: ${passed}, Failed: ${failed}, Skipped: ${skipped}`);

  if (failed > 0) {
    console.log("\n⚠️  Some validations failed. Check the issues above.");
    process.exit(1);
  } else {
    console.log("\n✓ All validations passed!");
  }
}

main().catch((error) => {
  console.error("Validation script failed:", error);
  process.exit(1);
});
