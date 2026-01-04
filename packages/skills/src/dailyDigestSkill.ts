import { z } from "zod";
import { createLogger } from "@rag-feeds/observability";

const logger = createLogger("skills:dailyDigest");

export const DailyDigestInputSchema = z.object({
  userId: z.string().min(1).default("default"),
});

export type DailyDigestInput = z.infer<typeof DailyDigestInputSchema>;

export interface FailureSummary {
  scope: string;
  key: string;
  count: number;
  lastError: string;
  firstSeen: Date;
  lastSeen: Date;
}

export interface DigestResult {
  failures: FailureSummary[];
  totalFailures: number;
  newSinceLastDigest: number;
  suggestedFixes: string[];
  generatedAt: Date;
}

/**
 * Database interface for reading failures
 * (to be implemented with SQLite in the worker)
 */
export interface DigestDatabase {
  getFailuresSince(since: Date): Promise<FailureSummary[]>;
  getLastDigestTime(userId: string): Promise<Date | null>;
  updateLastDigestTime(userId: string, time: Date): Promise<void>;
}

/**
 * Generate suggested fixes based on failure patterns
 */
function generateSuggestedFixes(failures: FailureSummary[]): string[] {
  const fixes: string[] = [];

  // Group failures by scope
  const byScope = new Map<string, FailureSummary[]>();
  for (const f of failures) {
    const existing = byScope.get(f.scope) ?? [];
    existing.push(f);
    byScope.set(f.scope, existing);
  }

  // Generate fixes based on patterns
  for (const [scope, scopeFailures] of byScope) {
    if (scope === "rss" || scope === "fetch") {
      const networkErrors = scopeFailures.filter(
        (f) => f.lastError.includes("ECONNREFUSED") || f.lastError.includes("timeout")
      );
      if (networkErrors.length > 0) {
        fixes.push(`${networkErrors.length} RSS feeds have network issues - check URLs are still valid`);
      }

      const notFound = scopeFailures.filter((f) => f.lastError.includes("404"));
      if (notFound.length > 0) {
        fixes.push(`${notFound.length} RSS feeds return 404 - feeds may have moved or been deleted`);
      }
    }

    if (scope === "youtube") {
      const noSubtitles = scopeFailures.filter((f) => f.lastError.includes("No subtitles"));
      if (noSubtitles.length > 0) {
        fixes.push(`${noSubtitles.length} YouTube videos have no subtitles - consider ASR pipeline`);
      }
    }

    if (scope === "embedding") {
      fixes.push("Embedding service issues detected - check embedding model availability");
    }

    if (scope === "qdrant") {
      fixes.push("Qdrant connection issues - verify Qdrant is running on the expected port");
    }
  }

  return fixes;
}

/**
 * Generate a daily digest of failures and issues
 */
export async function generateDailyDigest(
  input: DailyDigestInput,
  db: DigestDatabase
): Promise<DigestResult> {
  const validated = DailyDigestInputSchema.parse(input);

  logger.info({ userId: validated.userId }, "Generating daily digest");

  try {
    // Get last digest time
    const lastDigestTime = await db.getLastDigestTime(validated.userId);
    const lookbackTime = lastDigestTime ?? new Date(Date.now() - 24 * 60 * 60 * 1000);

    // Get failures since last digest
    const failures = await db.getFailuresSince(lookbackTime);

    // Calculate new failures
    const newSinceLastDigest = failures.filter(
      (f) => f.firstSeen >= lookbackTime
    ).length;

    // Generate suggested fixes
    const suggestedFixes = generateSuggestedFixes(failures);

    // Update last digest time
    const now = new Date();
    await db.updateLastDigestTime(validated.userId, now);

    logger.info(
      { userId: validated.userId, totalFailures: failures.length, newFailures: newSinceLastDigest },
      "Daily digest generated"
    );

    return {
      failures,
      totalFailures: failures.length,
      newSinceLastDigest,
      suggestedFixes,
      generatedAt: now,
    };
  } catch (error) {
    logger.error({ userId: validated.userId, error }, "Failed to generate digest");
    throw error;
  }
}

/**
 * Format digest as human-readable text
 */
export function formatDigest(digest: DigestResult): string {
  const lines: string[] = [];

  lines.push(`# Daily Digest - ${digest.generatedAt.toISOString()}`);
  lines.push("");
  lines.push(`## Summary`);
  lines.push(`- Total failures: ${digest.totalFailures}`);
  lines.push(`- New since last digest: ${digest.newSinceLastDigest}`);
  lines.push("");

  if (digest.suggestedFixes.length > 0) {
    lines.push(`## Suggested Fixes`);
    for (const fix of digest.suggestedFixes) {
      lines.push(`- ${fix}`);
    }
    lines.push("");
  }

  if (digest.failures.length > 0) {
    lines.push(`## Failure Details`);
    for (const f of digest.failures.slice(0, 10)) {
      lines.push(`- [${f.scope}] ${f.key}: ${f.lastError} (${f.count}x)`);
    }
    if (digest.failures.length > 10) {
      lines.push(`... and ${digest.failures.length - 10} more`);
    }
  } else {
    lines.push("No failures to report!");
  }

  return lines.join("\n");
}
