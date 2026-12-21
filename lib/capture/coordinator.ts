import {
  CaptureJobError,
  isErrorCode,
  toJobFailure,
  type ErrorCode,
  type JobFailure,
} from './errors';
import { CaptureMessageGuard, type CaptureMessage } from './messages';
import type { ObservedScroll, PageDriverResponse, PageMeasurements } from './page-driver';
import { CaptureThrottle, systemClock, type Clock } from './rate-limit';
import type { JobId, JobManifest, SourceBinding } from './types';
import {
  PngCompositor,
  type CompositorBitmap,
  type CompositorSurfaceFactory,
} from '../imaging/compositor';
import { planVerticalStitch, type VerticalStitchPlan } from '../imaging/geometry';
import { cleanupOrphanedJobs, type CleanupSummary } from '../storage/cleanup';
import type { CaptureJobStore } from '../storage/jobs';

export const MEASURE_TIMEOUT_MS = 5_000;
export const SCROLL_TIMEOUT_MS = 10_000;
export const CLEANUP_TIMEOUT_MS = 5_000;
export const RESPONSE_GRACE_MS = 1_000;
export const DEFAULT_RESPONSE_TIMEOUT_MS = 5_000;
export const MAX_CAPTURE_ATTEMPTS = 3;

export interface ActiveTab {
  windowId: number;
  tabId: number;
  url: string;
}

export interface TabSnapshot {
  tabId: number;
  windowId: number;
  url: string | undefined;
  status: string;
  activeTabId: number | null;
  windowWidth: number | null;
  windowHeight: number | null;
}

/** Chrome-facing operations needed by the coordinator. Tests provide a fake. */
export interface CaptureBrowserAdapter {
  getActiveTab(): Promise<ActiveTab | null>;
  injectDriver(tabId: number): Promise<{ documentId: string } | null>;
  probeDocument(tabId: number, documentId: string): Promise<boolean>;
  sendDriverMessage(tabId: number, documentId: string, message: CaptureMessage): Promise<unknown>;
  captureVisibleTab(windowId: number): Promise<string>;
  decodeCapture(dataUrl: string): Promise<CompositorBitmap>;
  getTabSnapshot(tabId: number, windowId: number): Promise<TabSnapshot | null>;
  openPreview(jobId: JobId): Promise<void>;
}

export interface TimerHandle {
  cancel(): void;
}

export type CoordinatorTimer = (callback: () => void, ms: number) => TimerHandle;

const defaultTimer: CoordinatorTimer = (callback, ms) => {
  const id: ReturnType<typeof setTimeout> = setTimeout(callback, ms);
  return { cancel: () => clearTimeout(id) };
};

export interface CaptureCoordinatorOptions {
  browser: CaptureBrowserAdapter;
  store: CaptureJobStore;
  clock?: Clock;
  throttle?: CaptureThrottle;
  surfaceFactory?: CompositorSurfaceFactory;
  newJobId?: () => string;
  timer?: CoordinatorTimer;
}

export type CaptureStartResult =
  | { started: false; reason: 'BUSY' | 'UNSUPPORTED_PAGE' }
  | {
      started: true;
      jobId: JobId;
      state: 'ready' | 'failed' | 'canceled';
      failure?: JobFailure;
    };

interface SourceSnapshot extends SourceBinding {
  windowWidth: number | null;
  windowHeight: number | null;
}

const CHROME_WEB_STORE_HOSTS = new Set(['chromewebstore.google.com']);

/** Only regular http(s) pages can be captured; restricted browser pages fail politely. */
export function isSupportedPageUrl(url: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
  if (CHROME_WEB_STORE_HOSTS.has(parsed.hostname)) return false;
  if (parsed.hostname === 'chrome.google.com' && parsed.pathname.startsWith('/webstore')) {
    return false;
  }
  return true;
}

export function isRateLimitError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : typeof error === 'string' ? error : '';
  return /MAX_CAPTURE_VISIBLE_TAB_CALLS_PER_SECOND|captureVisibleTab.*(quota|rate)|rate limit|too many calls/i.test(
    message,
  );
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function isObservedScroll(value: unknown): value is ObservedScroll {
  if (typeof value !== 'object' || value === null) return false;
  const record = value as Record<string, unknown>;
  return (
    isFiniteNumber(record.scrollX) &&
    record.scrollX >= 0 &&
    isFiniteNumber(record.scrollY) &&
    record.scrollY >= 0
  );
}

function isMeasurements(value: unknown): value is PageMeasurements {
  if (typeof value !== 'object' || value === null) return false;
  const record = value as Record<string, unknown>;
  return (
    isFiniteNumber(record.contentWidth) &&
    record.contentWidth >= 0 &&
    isFiniteNumber(record.contentHeight) &&
    record.contentHeight >= 0 &&
    isFiniteNumber(record.viewportWidth) &&
    record.viewportWidth > 0 &&
    isFiniteNumber(record.viewportHeight) &&
    record.viewportHeight > 0 &&
    isFiniteNumber(record.scrollX) &&
    record.scrollX >= 0 &&
    isFiniteNumber(record.scrollY) &&
    record.scrollY >= 0 &&
    isFiniteNumber(record.devicePixelRatio) &&
    record.devicePixelRatio > 0
  );
}

function parseDriverResponse(raw: unknown): PageDriverResponse {
  if (typeof raw !== 'object' || raw === null) throw new CaptureJobError('PAGE_CHANGED');
  const record = raw as Record<string, unknown>;
  if (record.ok === false) {
    if (isErrorCode(record.code)) return { ok: false, code: record.code };
    throw new CaptureJobError('PAGE_CHANGED');
  }
  if (record.ok !== true) throw new CaptureJobError('PAGE_CHANGED');
  if (record.cleaned === true) return { ok: true, cleaned: true };
  if (isMeasurements(record.measurements)) return { ok: true, measurements: record.measurements };
  if (isObservedScroll(record.scroll)) return { ok: true, scroll: record.scroll };
  throw new CaptureJobError('PAGE_CHANGED');
}

function withRequestTimeout<T>(
  promise: Promise<T>,
  schedule: CoordinatorTimer,
  ms: number,
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const handle = schedule(() => reject(new CaptureJobError('PAGE_CHANGED')), ms);
    promise.then(
      (value) => {
        handle.cancel();
        resolve(value);
      },
      (error: unknown) => {
        handle.cancel();
        reject(error);
      },
    );
  });
}

/**
 * Single-job MV3 capture coordinator. It owns the job lock, throttle, source
 * identity checks, page cleanup, atomic ready commit, and preview launch.
 */
export class CaptureCoordinator {
  readonly #browser: CaptureBrowserAdapter;
  readonly #store: CaptureJobStore;
  readonly #clock: Clock;
  readonly #throttle: CaptureThrottle;
  readonly #surfaceFactory: CompositorSurfaceFactory | undefined;
  readonly #newJobId: () => string;
  readonly #timer: CoordinatorTimer;
  #busy = false;
  #activeJobId: JobId | null = null;
  #cancelRequested = false;
  #startupSweep: Promise<CleanupSummary | null> | null = null;

  constructor(options: CaptureCoordinatorOptions) {
    this.#browser = options.browser;
    this.#store = options.store;
    this.#clock = options.clock ?? systemClock;
    this.#throttle = options.throttle ?? new CaptureThrottle(this.#clock);
    this.#surfaceFactory = options.surfaceFactory;
    this.#newJobId = options.newJobId ?? (() => crypto.randomUUID());
    this.#timer = options.timer ?? defaultTimer;
  }

  get isBusy(): boolean {
    return this.#busy;
  }

  get activeJobId(): JobId | null {
    return this.#activeJobId;
  }

  cancelActive(): void {
    if (this.#busy) this.#cancelRequested = true;
  }

  /** Reconcile interrupted jobs on worker startup and expire stale artifacts. */
  reconcileOnStartup(): Promise<CleanupSummary | null> {
    const sweep = cleanupOrphanedJobs(this.#store, this.#clock.now(), this.#activeJobId, {
      startup: true,
    }).catch(() => null);
    this.#startupSweep = sweep;
    return sweep;
  }

  async startCapture(): Promise<CaptureStartResult> {
    if (this.#busy) return { started: false, reason: 'BUSY' };
    this.#busy = true;
    this.#cancelRequested = false;
    try {
      if (this.#startupSweep !== null) {
        const sweep = this.#startupSweep;
        this.#startupSweep = null;
        await sweep;
      }
      try {
        return await this.#runCapture();
      } catch {
        // Adapter failures before job creation never leave an owned job behind.
        return { started: false, reason: 'UNSUPPORTED_PAGE' };
      }
    } finally {
      this.#busy = false;
      this.#activeJobId = null;
      this.#cancelRequested = false;
    }
  }

  async #runCapture(): Promise<CaptureStartResult> {
    const activeTab = await this.#browser.getActiveTab();
    if (activeTab === null || !isSupportedPageUrl(activeTab.url)) {
      return { started: false, reason: 'UNSUPPORTED_PAGE' };
    }
    const injected = await this.#browser.injectDriver(activeTab.tabId);
    if (injected === null) return { started: false, reason: 'UNSUPPORTED_PAGE' };
    const tabState = await this.#browser.getTabSnapshot(activeTab.tabId, activeTab.windowId);
    if (tabState === null) return { started: false, reason: 'UNSUPPORTED_PAGE' };

    const jobId = this.#newJobId();
    this.#activeJobId = jobId;
    const source: SourceBinding = {
      windowId: activeTab.windowId,
      tabId: activeTab.tabId,
      documentId: injected.documentId,
      url: activeTab.url,
    };
    const snapshot: SourceSnapshot = {
      ...source,
      windowWidth: tabState.windowWidth,
      windowHeight: tabState.windowHeight,
    };
    const tileGuard = new CaptureMessageGuard(jobId);
    let pageCleaned = false;
    let pendingBitmap: CompositorBitmap | null = null;

    try {
      await this.#store.createJob({ jobId, source, now: this.#clock.now() });

      const measured = await this.#askDriver(snapshot, {
        type: 'MEASURE',
        jobId,
        timeoutMs: MEASURE_TIMEOUT_MS,
      });
      if (!measured.ok) throw new CaptureJobError(measured.code);
      if (!('measurements' in measured)) throw new CaptureJobError('PAGE_CHANGED');
      const metrics = measured.measurements;

      await this.#store.updateJobDetails(
        jobId,
        {
          extent: {
            scrollX: metrics.scrollX,
            scrollY: metrics.scrollY,
            width: metrics.contentWidth,
            height: metrics.contentHeight,
            viewportWidth: metrics.viewportWidth,
            viewportHeight: metrics.viewportHeight,
            devicePixelRatio: metrics.devicePixelRatio,
          },
        },
        this.#clock.now(),
      );
      await this.#store.transitionJob(jobId, 'capturing', this.#clock.now());

      await this.#throttle.waitForTurn();
      const initialScroll = await this.#scrollAndSettle(snapshot, jobId, 0);
      await this.#assertSourceUnchanged(snapshot);
      const firstBitmap = await this.#captureSlice(snapshot, false);
      pendingBitmap = firstBitmap;
      await this.#assertSourceUnchanged(snapshot);

      let plan: VerticalStitchPlan;
      try {
        plan = planVerticalStitch({
          contentHeightCss: metrics.contentHeight,
          viewportWidthCss: metrics.viewportWidth,
          viewportHeightCss: metrics.viewportHeight,
          bitmapWidthPx: firstBitmap.width,
          bitmapHeightPx: firstBitmap.height,
        });
      } catch (error) {
        throw new CaptureJobError('UNSUPPORTED_PAGE', { cause: error });
      }
      const compositor = new PngCompositor(plan, { surfaceFactory: this.#surfaceFactory });
      await this.#store.updateJobDetails(
        jobId,
        { pixelDimensions: { width: plan.pixelWidth, height: plan.pixelHeight } },
        this.#clock.now(),
      );

      const addSlice = (
        bitmap: CompositorBitmap,
        actualScrollY: number,
        sequence: number,
      ): void => {
        const tile = tileGuard.accept({
          type: 'TILE_READY',
          jobId,
          sequence,
          actualScrollY,
          pixelWidth: bitmap.width,
          pixelHeight: bitmap.height,
        });
        if (!tile.ok) throw new CaptureJobError('PAGE_CHANGED');
        // The compositor always closes the bitmap, so ownership passes to it now.
        if (pendingBitmap === bitmap) pendingBitmap = null;
        compositor.addSlice(bitmap, actualScrollY);
      };

      addSlice(firstBitmap, initialScroll.scrollY, 0);
      for (let index = 1; index < plan.stops.length; index += 1) {
        if (this.#cancelRequested) throw new CaptureJobError('CANCELED');
        const targetY = plan.stops[index];
        if (targetY === undefined) throw new CaptureJobError('PAGE_CHANGED');
        await this.#throttle.waitForTurn();
        const observed = await this.#scrollAndSettle(snapshot, jobId, targetY);
        if (this.#cancelRequested) throw new CaptureJobError('CANCELED');
        await this.#assertSourceUnchanged(snapshot);
        const bitmap = await this.#captureSlice(snapshot, false);
        pendingBitmap = bitmap;
        await this.#assertSourceUnchanged(snapshot);
        addSlice(bitmap, observed.scrollY, index);
        await this.#store.updateJobDetails(jobId, {}, this.#clock.now());
      }

      await this.#store.transitionJob(jobId, 'composing', this.#clock.now());
      await this.#sendCleanup(snapshot, jobId);
      pageCleaned = true;
      const composed = await compositor.finish();
      if (this.#cancelRequested) throw new CaptureJobError('CANCELED');
      await this.#store.commitReadyJob(jobId, {
        blob: composed.blob,
        blobKey: `${jobId}:0`,
        now: this.#clock.now(),
      });
      try {
        await this.#browser.openPreview(jobId);
      } catch {
        // The job is already committed as ready; a preview launch failure does not change it.
      }
      return { started: true, jobId, state: 'ready' };
    } catch (error) {
      if (pendingBitmap !== null) {
        try {
          pendingBitmap.close();
        } catch {
          // The compositor already closed it.
        }
        pendingBitmap = null;
      }
      const code: ErrorCode = error instanceof CaptureJobError ? error.code : 'PAGE_CHANGED';
      if (!pageCleaned) await this.#safeCleanup(snapshot, jobId);
      let manifest: JobManifest | null = null;
      try {
        manifest =
          code === 'CANCELED'
            ? await this.#store.cancelJob(jobId, this.#clock.now())
            : await this.#store.failJob(jobId, code, this.#clock.now());
      } catch {
        // The job may not exist yet, or storage may be full.
      }
      const state = manifest?.state === 'canceled' || code === 'CANCELED' ? 'canceled' : 'failed';
      return { started: true, jobId, state, failure: toJobFailure(code) };
    }
  }

  #timeoutFor(message: CaptureMessage): number {
    return 'timeoutMs' in message
      ? message.timeoutMs + RESPONSE_GRACE_MS
      : DEFAULT_RESPONSE_TIMEOUT_MS;
  }

  async #askDriver(snapshot: SourceSnapshot, message: CaptureMessage): Promise<PageDriverResponse> {
    let raw: unknown;
    try {
      raw = await withRequestTimeout(
        this.#browser.sendDriverMessage(snapshot.tabId, snapshot.documentId, message),
        this.#timer,
        this.#timeoutFor(message),
      );
    } catch (error) {
      if (error instanceof CaptureJobError) throw error;
      throw new CaptureJobError('PAGE_CHANGED', { cause: error });
    }
    return parseDriverResponse(raw);
  }

  async #scrollAndSettle(
    snapshot: SourceSnapshot,
    jobId: JobId,
    targetY: number,
  ): Promise<ObservedScroll> {
    const response = await this.#askDriver(snapshot, {
      type: 'SCROLL_AND_SETTLE',
      jobId,
      targetY,
      timeoutMs: SCROLL_TIMEOUT_MS,
    });
    if (!response.ok) throw new CaptureJobError(response.code);
    if (!('scroll' in response)) throw new CaptureJobError('PAGE_CHANGED');
    return response.scroll;
  }

  async #sendCleanup(snapshot: SourceSnapshot, jobId: JobId): Promise<void> {
    const response = await this.#askDriver(snapshot, {
      type: 'CLEANUP',
      jobId,
      timeoutMs: CLEANUP_TIMEOUT_MS,
    });
    if (!response.ok) throw new CaptureJobError(response.code);
    if (!('cleaned' in response)) throw new CaptureJobError('PAGE_CHANGED');
  }

  async #safeCleanup(snapshot: SourceSnapshot, jobId: JobId): Promise<void> {
    try {
      await this.#sendCleanup(snapshot, jobId);
    } catch {
      // The document may be gone; the driver is also guarded by its own fail-safe.
    }
  }

  async #captureSlice(snapshot: SourceSnapshot, waitFirst = true): Promise<CompositorBitmap> {
    let lastError: unknown = null;
    let rateLimited = false;
    for (let attempt = 0; attempt < MAX_CAPTURE_ATTEMPTS; attempt += 1) {
      if (waitFirst || attempt > 0) await this.#throttle.waitForTurn();
      try {
        if (this.#cancelRequested) throw new CaptureJobError('CANCELED');
        const dataUrl = await this.#browser.captureVisibleTab(snapshot.windowId);
        this.#throttle.markCaptured();
        return await this.#browser.decodeCapture(dataUrl);
      } catch (error) {
        if (error instanceof CaptureJobError) throw error;
        lastError = error;
        rateLimited = isRateLimitError(error);
        if (!rateLimited) break;
      }
    }
    if (rateLimited) throw new CaptureJobError('CAPTURE_RATE_LIMIT', { cause: lastError });
    throw new CaptureJobError('PAGE_CHANGED', { cause: lastError });
  }

  /** Validate active tab, URL, window bounds, and recorded document before and after each slice. */
  async #assertSourceUnchanged(snapshot: SourceSnapshot): Promise<void> {
    const tab = await this.#browser.getTabSnapshot(snapshot.tabId, snapshot.windowId);
    if (tab === null) throw new CaptureJobError('TAB_CHANGED');
    if (tab.activeTabId !== snapshot.tabId) throw new CaptureJobError('TAB_CHANGED');
    if (tab.windowId !== snapshot.windowId) throw new CaptureJobError('TAB_CHANGED');
    if (tab.url !== snapshot.url) throw new CaptureJobError('PAGE_CHANGED');
    if (tab.status !== 'complete') throw new CaptureJobError('PAGE_CHANGED');
    if (
      snapshot.windowWidth !== null &&
      tab.windowWidth !== null &&
      tab.windowWidth !== snapshot.windowWidth
    ) {
      throw new CaptureJobError('PAGE_CHANGED');
    }
    if (
      snapshot.windowHeight !== null &&
      tab.windowHeight !== null &&
      tab.windowHeight !== snapshot.windowHeight
    ) {
      throw new CaptureJobError('PAGE_CHANGED');
    }
    const documentExists = await this.#browser.probeDocument(snapshot.tabId, snapshot.documentId);
    if (!documentExists) throw new CaptureJobError('PAGE_CHANGED');
  }
}
