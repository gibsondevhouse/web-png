import { CaptureJobError, type ErrorCode } from './errors';
import { isJobId, type JobId } from './types';

export const SETTLE_POLL_MS = 50;
export const STABLE_SAMPLES_REQUIRED = 2;
/** Upper bound for the post-settle paint wait so hidden tabs (no animation frames) return to identity checks. */
export const PAINT_FALLBACK_MS = 100;
/** Longer than the maximum SCROLL_AND_SETTLE timeout, so an active settle never trips it. */
export const DEFAULT_DRIVER_FAILSAFE_MS = 60_000;

export interface PageMeasurements {
  contentWidth: number;
  contentHeight: number;
  viewportWidth: number;
  viewportHeight: number;
  scrollX: number;
  scrollY: number;
  devicePixelRatio: number;
}

export interface ObservedScroll {
  scrollX: number;
  scrollY: number;
}

export interface StyleSnapshot {
  value: string;
  priority: string;
}

/** Browser-facing operations used by the page driver. Tests replace this with a fake. */
export interface PageDriverHost {
  measure(): PageMeasurements;
  scrollTo(x: number, y: number): void;
  getScrollBehavior(): StyleSnapshot;
  setScrollBehavior(value: string, priority: string): void;
  now(): number;
  sleep(ms: number): Promise<void>;
  /** Resolve after the page presented a frame at the current scroll offset, or after a bounded wait. */
  nextPaint(): Promise<void>;
}

export interface TimerHandle {
  cancel(): void;
}

export type DriverScheduler = (callback: () => void, ms: number) => TimerHandle;

export interface PageDriverOptions {
  failSafeMs?: number;
  schedule?: DriverScheduler;
  onFailSafeCleanup?: () => void;
}

export type PageDriverResponse =
  | { ok: true; measurements: PageMeasurements }
  | { ok: true; scroll: ObservedScroll }
  | { ok: true; cleaned: true }
  | { ok: false; code: ErrorCode };

const defaultSchedule: DriverScheduler = (callback, ms) => {
  const id: ReturnType<typeof setTimeout> = setTimeout(callback, ms);
  return { cancel: () => clearTimeout(id) };
};

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

export class PageDriver {
  readonly #host: PageDriverHost;
  readonly #failSafeMs: number;
  readonly #schedule: DriverScheduler;
  readonly #onFailSafeCleanup: (() => void) | undefined;
  #jobId: JobId | null = null;
  #originalScroll: ObservedScroll | null = null;
  #styleSnapshot: StyleSnapshot | null = null;
  #failSafe: TimerHandle | null = null;
  #dirty = false;
  #cleanedUp = true;

  constructor(host: PageDriverHost, options: PageDriverOptions = {}) {
    this.#host = host;
    this.#failSafeMs = options.failSafeMs ?? DEFAULT_DRIVER_FAILSAFE_MS;
    if (!isFiniteNumber(this.#failSafeMs) || this.#failSafeMs <= 0) {
      throw new RangeError('failSafeMs must be a positive number');
    }
    this.#schedule = options.schedule ?? defaultSchedule;
    this.#onFailSafeCleanup = options.onFailSafeCleanup;
  }

  get activeJobId(): JobId | null {
    return this.#cleanedUp ? null : this.#jobId;
  }

  get cleanedUp(): boolean {
    return this.#cleanedUp;
  }

  get modified(): boolean {
    return this.#dirty;
  }

  /**
   * Bind the driver to one job, snapshot the original scroll origin and the
   * one style it changes, then arm the bounded fail-safe timer.
   */
  begin(jobId: JobId): PageMeasurements {
    if (!isJobId(jobId)) throw new RangeError('jobId must be a valid job identifier');
    if (!this.#cleanedUp && this.#jobId !== null) {
      if (this.#jobId !== jobId) throw new CaptureJobError('CANCELED');
      this.#touch();
      return this.#readMeasurements();
    }
    const measurements = this.#readMeasurements();
    this.#jobId = jobId;
    this.#cleanedUp = false;
    this.#dirty = false;
    this.#originalScroll = { scrollX: measurements.scrollX, scrollY: measurements.scrollY };
    try {
      this.#styleSnapshot = { ...this.#host.getScrollBehavior() };
      this.#dirty = true;
      // Inline !important also overrides page stylesheets that force smooth scrolling.
      this.#host.setScrollBehavior('auto', 'important');
    } catch (error) {
      this.cleanup();
      throw error instanceof CaptureJobError
        ? error
        : new CaptureJobError('UNSUPPORTED_PAGE', { cause: error });
    }
    this.#touch();
    return measurements;
  }

  /**
   * Scroll to a requested CSS position, wait for bounded settling, and return
   * the actual scroll coordinates observed in the page.
   */
  async scrollAndSettle(targetY: number, timeoutMs: number): Promise<ObservedScroll> {
    if (this.#cleanedUp) throw new CaptureJobError('CANCELED');
    if (!isFiniteNumber(targetY) || targetY < 0) {
      throw new RangeError('targetY must be a non-negative finite number');
    }
    if (!isFiniteNumber(timeoutMs) || timeoutMs <= 0) {
      throw new RangeError('timeoutMs must be a positive number');
    }
    this.#touch();
    this.#host.scrollTo(0, targetY);
    const startedAt = this.#host.now();
    let previous = this.#host.measure();
    let stableSamples = 0;
    for (;;) {
      await this.#host.sleep(SETTLE_POLL_MS);
      if (this.#cleanedUp) throw new CaptureJobError('CANCELED');
      const current = this.#host.measure();
      const stable =
        Math.abs(current.scrollX - previous.scrollX) < 0.5 &&
        Math.abs(current.scrollY - previous.scrollY) < 0.5 &&
        current.contentHeight === previous.contentHeight;
      stableSamples = stable ? stableSamples + 1 : 0;
      previous = current;
      // A smooth scroll can show tiny or zero movement before it accelerates; only
      // treat the scroll as settled once it also reached the (clamped) target.
      const maxScrollY = Math.max(0, current.contentHeight - current.viewportHeight);
      const expectedY = Math.min(targetY, maxScrollY);
      const reachedTarget =
        Math.abs(current.scrollX) <= 1 && Math.abs(current.scrollY - expectedY) <= 1;
      if (stableSamples >= STABLE_SAMPLES_REQUIRED && reachedTarget) {
        // captureVisibleTab reads the last presented frame; wait for a paint at the new offset.
        await this.#host.nextPaint();
        if (this.#cleanedUp) throw new CaptureJobError('CANCELED');
        this.#touch();
        return { scrollX: current.scrollX, scrollY: current.scrollY };
      }
      if (this.#host.now() - startedAt >= timeoutMs) {
        throw new CaptureJobError('UNSTABLE_LAYOUT');
      }
    }
  }

  /** Idempotent restoration of the original scroll position and snapshotted style. */
  cleanup(): void {
    if (this.#cleanedUp) return;
    this.#cleanedUp = true;
    this.#cancelFailSafe();
    const shouldRestore = this.#dirty;
    this.#dirty = false;
    const style = this.#styleSnapshot;
    const original = this.#originalScroll;
    this.#styleSnapshot = null;
    this.#originalScroll = null;
    this.#jobId = null;
    if (!shouldRestore) return;
    // Restore scroll while scroll-behavior is still disabled, then restore the style.
    if (original !== null) {
      try {
        this.#host.scrollTo(original.scrollX, original.scrollY);
      } catch {
        // Cleanup continues so the style snapshot is still restored.
      }
    }
    if (style !== null) {
      try {
        this.#host.setScrollBehavior(style.value, style.priority);
      } catch {
        // Cleanup is best effort and must stay idempotent.
      }
    }
  }

  #readMeasurements(): PageMeasurements {
    const raw = this.#host.measure();
    const valid =
      isFiniteNumber(raw.viewportWidth) &&
      raw.viewportWidth > 0 &&
      isFiniteNumber(raw.viewportHeight) &&
      raw.viewportHeight > 0 &&
      isFiniteNumber(raw.contentWidth) &&
      raw.contentWidth >= 0 &&
      isFiniteNumber(raw.contentHeight) &&
      raw.contentHeight >= 0 &&
      isFiniteNumber(raw.scrollX) &&
      raw.scrollX >= 0 &&
      isFiniteNumber(raw.scrollY) &&
      raw.scrollY >= 0 &&
      isFiniteNumber(raw.devicePixelRatio) &&
      raw.devicePixelRatio > 0;
    if (!valid) throw new CaptureJobError('UNSUPPORTED_PAGE');
    return {
      contentWidth: Math.max(raw.contentWidth, raw.viewportWidth),
      contentHeight: Math.max(raw.contentHeight, raw.viewportHeight),
      viewportWidth: raw.viewportWidth,
      viewportHeight: raw.viewportHeight,
      scrollX: raw.scrollX,
      scrollY: raw.scrollY,
      devicePixelRatio: raw.devicePixelRatio,
    };
  }

  #touch(): void {
    this.#cancelFailSafe();
    this.#failSafe = this.#schedule(() => {
      this.#failSafe = null;
      this.cleanup();
      this.#onFailSafeCleanup?.();
    }, this.#failSafeMs);
  }

  #cancelFailSafe(): void {
    const handle = this.#failSafe;
    this.#failSafe = null;
    handle?.cancel();
  }
}

/** Real page host backed by window, document, and the documentElement inline style. */
export function createDomPageDriverHost(): PageDriverHost {
  return {
    measure(): PageMeasurements {
      const root = document.documentElement;
      const body = document.body;
      const viewportWidth = window.innerWidth;
      const viewportHeight = window.innerHeight;
      return {
        contentWidth: Math.max(root?.scrollWidth ?? 0, body?.scrollWidth ?? 0, viewportWidth),
        contentHeight: Math.max(root?.scrollHeight ?? 0, body?.scrollHeight ?? 0, viewportHeight),
        viewportWidth,
        viewportHeight,
        scrollX: window.scrollX,
        scrollY: window.scrollY,
        devicePixelRatio: window.devicePixelRatio || 1,
      };
    },
    scrollTo(x: number, y: number): void {
      const root = document.documentElement as HTMLElement | null;
      if (root !== null) {
        // Blink can use a stale computed scroll-behavior when scrollTo() runs in the same task
        // as the inline style change; resolving the computed value flushes the style first.
        void getComputedStyle(root).scrollBehavior;
      }
      window.scrollTo(x, y);
    },
    getScrollBehavior(): StyleSnapshot {
      const style = document.documentElement?.style;
      return {
        value: style?.getPropertyValue('scroll-behavior') ?? '',
        priority: style?.getPropertyPriority('scroll-behavior') ?? '',
      };
    },
    setScrollBehavior(value: string, priority: string): void {
      const style = document.documentElement?.style;
      if (!style) return;
      if (value === '') style.removeProperty('scroll-behavior');
      else style.setProperty('scroll-behavior', value, priority);
    },
    now(): number {
      return performance.now();
    },
    sleep(ms: number): Promise<void> {
      return new Promise((resolve) => setTimeout(resolve, ms));
    },
    nextPaint(): Promise<void> {
      return new Promise((resolve) => {
        let settled = false;
        const finish = (): void => {
          if (settled) return;
          settled = true;
          clearTimeout(fallback);
          resolve();
        };
        // Hidden tabs do not run animation frames; the fallback still lets the caller re-check identity.
        const fallback = setTimeout(finish, PAINT_FALLBACK_MS);
        requestAnimationFrame(() => {
          requestAnimationFrame(finish);
        });
      });
    },
  };
}
