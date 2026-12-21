import { isTerminalJobState } from '../capture/state-machine';
import type { JobId } from '../capture/types';
import { ORPHAN_JOB_TTL_MS, type CaptureJobStore } from './jobs';

export interface CleanupSummary {
  /** Ready jobs past 24 hours or terminal jobs past their expiry that were deleted. */
  expired: number;
  /** Stale non-ready jobs past 10 minutes since their last heartbeat that were deleted. */
  orphansDeleted: number;
  /** Interrupted non-ready jobs moved to explicit failure on startup. */
  reconciled: number;
  /** Jobs left in place (active, fresh, or still within their TTL). */
  kept: number;
}

export interface CleanupOptions {
  /** Startup sweeps reconcile every interrupted non-terminal job instead of resuming it. */
  startup?: boolean;
}

/**
 * Temporary artifact sweep.
 * - Ready jobs expire 24 hours after their ready commit.
 * - Terminal failed/canceled jobs are deleted after their expiry.
 * - Non-ready jobs older than 10 minutes since their last heartbeat are deleted.
 * - On startup, fresh non-ready jobs are reconciled to failed (never resumed).
 * - The actively running job is never deleted.
 */
export async function cleanupOrphanedJobs(
  store: CaptureJobStore,
  now: number = Date.now(),
  activeJobId: JobId | null = null,
  options: CleanupOptions = {},
): Promise<CleanupSummary> {
  const summary: CleanupSummary = { expired: 0, orphansDeleted: 0, reconciled: 0, kept: 0 };
  const jobs = await store.listJobs();
  for (const job of jobs) {
    if (job.jobId === activeJobId) {
      summary.kept += 1;
      continue;
    }
    if (isTerminalJobState(job.state)) {
      if (job.expiresAt <= now) {
        await store.deleteJob(job.jobId);
        summary.expired += 1;
      } else {
        summary.kept += 1;
      }
      continue;
    }
    if (job.heartbeatAt + ORPHAN_JOB_TTL_MS <= now) {
      await store.deleteJob(job.jobId);
      summary.orphansDeleted += 1;
      continue;
    }
    if (options.startup) {
      await store.reconcileInterruptedJob(job.jobId, now);
      summary.reconciled += 1;
      continue;
    }
    summary.kept += 1;
  }
  return summary;
}
