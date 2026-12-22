import { describe, expect, it } from 'vitest';

import { CaptureJobError } from '../errors';
import {
  DEFAULT_DRIVER_FAILSAFE_MS,
  PageDriver,
  type DriverScheduler,
  type PageDriverHost,
  type PageMeasurements,
  type StyleSnapshot,
} from '../page-driver';

const JOB = 'job-0001-abcd';
const OTHER_JOB = 'job-0002-abcd';

class FakeHost implements PageDriverHost {
  measurements: PageMeasurements = {
    contentWidth: 800,
    contentHeight: 1800,
    viewportWidth: 800,
    viewportHeight: 600,
    scrollX: 0,
    scrollY: 250,
    devicePixelRatio: 1,
  };
  style: StyleSnapshot = { value: 'smooth', priority: 'important' };
  nowMs = 0;
  events: string[] = [];
  onScrollTo: ((y: number) => void) | null = null;
  onSleep: (() => void) | null = null;
  onNextPaint: (() => Promise<void>) | null = null;
  paintCalls = 0;
  failRestoreStyle = false;

  measure(): PageMeasurements {
    return { ...this.measurements };
  }

  scrollTo(x: number, y: number): void {
    this.events.push(`scroll:${x},${y}`);
    if (this.onScrollTo !== null) {
      this.measurements.scrollX = x;
      this.onScrollTo(y);
      return;
    }
    const maxScroll = Math.max(
      0,
      this.measurements.contentHeight - this.measurements.viewportHeight,
    );
    this.measurements.scrollX = x;
    this.measurements.scrollY = Math.max(0, Math.min(y, maxScroll));
  }

  getScrollBehavior(): StyleSnapshot {
    return { ...this.style };
  }

  setScrollBehavior(value: string, priority: string): void {
    this.events.push(`style:${value}:${priority}`);
    if (value === 'smooth' && this.failRestoreStyle) throw new Error('style restore failed');
    this.style = { value, priority };
  }

  now(): number {
    return this.nowMs;
  }

  async sleep(ms: number): Promise<void> {
    this.nowMs += ms;
    this.onSleep?.();
  }

  nextPaint(): Promise<void> {
    this.paintCalls += 1;
    return this.onNextPaint === null ? Promise.resolve() : this.onNextPaint();
  }
}

interface ManualTimer {
  id: number;
  callback: () => void;
  ms: number;
  cancelled: boolean;
}

function createManualScheduler(): {
  schedule: DriverScheduler;
  pending: () => ManualTimer[];
  firePending: () => void;
} {
  let nextId = 1;
  const timers: ManualTimer[] = [];
  const schedule: DriverScheduler = (callback, ms) => {
    const timer: ManualTimer = { id: nextId++, callback, ms, cancelled: false };
    timers.push(timer);
    return {
      cancel: () => {
        timer.cancelled = true;
      },
    };
  };
  return {
    schedule,
    pending: () => timers.filter((timer) => !timer.cancelled),
    firePending: () => {
      for (const timer of timers.filter((entry) => !entry.cancelled)) {
        timer.cancelled = true;
        timer.callback();
      }
    },
  };
}

function setup(options: { failSafeMs?: number; onFailSafeCleanup?: () => void } = {}) {
  const host = new FakeHost();
  const scheduler = createManualScheduler();
  const driver = new PageDriver(host, {
    schedule: scheduler.schedule,
    failSafeMs: options.failSafeMs,
    onFailSafeCleanup: options.onFailSafeCleanup,
  });
  return { host, scheduler, driver };
}

describe('page measurement and reversible style snapshotting', () => {
  it('returns normalized measurements and disables smooth scrolling with a saved snapshot', () => {
    const { host, scheduler, driver } = setup();
    host.measurements.contentHeight = 400;
    host.measurements.contentWidth = 300;
    expect(driver.cleanedUp).toBe(true);
    expect(driver.activeJobId).toBeNull();

    const measurements = driver.begin(JOB);
    expect(measurements).toEqual({
      contentWidth: 800,
      contentHeight: 600,
      viewportWidth: 800,
      viewportHeight: 600,
      scrollX: 0,
      scrollY: 250,
      devicePixelRatio: 1,
    });
    expect(host.style).toEqual({ value: 'auto', priority: 'important' });
    expect(host.events).toEqual(['style:auto:important']);
    expect(driver.modified).toBe(true);
    expect(driver.cleanedUp).toBe(false);
    expect(driver.activeJobId).toBe(JOB);
    expect(scheduler.pending().map((timer) => timer.ms)).toEqual([DEFAULT_DRIVER_FAILSAFE_MS]);

    driver.begin(JOB);
    expect(scheduler.pending()).toHaveLength(1);
    driver.cleanup();
  });

  it('rejects invalid measurements without touching styles or scroll', () => {
    const { host, driver, scheduler } = setup();
    host.measurements.viewportWidth = 0;
    let caught: unknown;
    try {
      driver.begin(JOB);
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(CaptureJobError);
    expect((caught as CaptureJobError).code).toBe('UNSUPPORTED_PAGE');
    expect(host.events).toEqual([]);
    expect(driver.cleanedUp).toBe(true);
    expect(scheduler.pending()).toHaveLength(0);

    host.measurements.viewportWidth = 800;
    host.measurements.devicePixelRatio = Number.NaN;
    expect(() => driver.begin(JOB)).toThrow(CaptureJobError);
    host.measurements.devicePixelRatio = 1;
    expect(driver.begin(JOB).viewportWidth).toBe(800);
    driver.cleanup();
  });

  it('rejects a different job while a capture is active', () => {
    const { host, driver } = setup();
    driver.begin(JOB);
    let caught: unknown;
    try {
      driver.begin(OTHER_JOB);
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(CaptureJobError);
    expect((caught as CaptureJobError).code).toBe('CANCELED');
    expect(host.style.value).toBe('auto');
    expect(driver.activeJobId).toBe(JOB);
    driver.cleanup();
    expect(driver.begin(OTHER_JOB).viewportWidth).toBe(800);
    driver.cleanup();
  });

  it('validates constructor and method inputs', async () => {
    const host = new FakeHost();
    expect(() => new PageDriver(host, { failSafeMs: 0 })).toThrow(RangeError);
    const { driver } = setup();
    expect(() => driver.begin('bad')).toThrow(RangeError);
    await expect(driver.scrollAndSettle(0, 100)).rejects.toMatchObject({ code: 'CANCELED' });
    driver.begin(JOB);
    await expect(driver.scrollAndSettle(-1, 100)).rejects.toThrow(RangeError);
    await expect(driver.scrollAndSettle(0, 0)).rejects.toThrow(RangeError);
    driver.cleanup();
  });
});

describe('scroll-and-settle and observed offsets', () => {
  it('returns actual observed coordinates instead of the requested position', async () => {
    const { host, driver, scheduler } = setup();
    driver.begin(JOB);
    const observed = await driver.scrollAndSettle(9999, 1000);
    expect(observed).toEqual({ scrollX: 0, scrollY: 1200 });
    expect(host.events).toContain('scroll:0,9999');
    expect(host.nowMs).toBe(100);
    expect(host.paintCalls).toBe(1);
    expect(scheduler.pending()).toHaveLength(1);
    expect(scheduler.pending()[0]?.ms).toBe(DEFAULT_DRIVER_FAILSAFE_MS);
    driver.cleanup();
  });

  it('waits until scrolling and layout stop changing', async () => {
    const { host, driver } = setup();
    let queue = [300, 520, 760, 900];
    host.onScrollTo = () => {
      host.measurements.scrollY = 0;
      host.onSleep = () => {
        host.measurements.scrollY = queue.shift() ?? host.measurements.scrollY;
      };
    };
    driver.begin(JOB);
    const observed = await driver.scrollAndSettle(900, 2000);
    expect(observed).toEqual({ scrollX: 0, scrollY: 900 });
    expect(host.nowMs).toBe(300);
    expect(host.paintCalls).toBe(1);
    queue = [];
    driver.cleanup();
  });

  it('does not settle during a slow scroll start before the target is reached', async () => {
    const { host, driver } = setup();
    let queue = [249.8, 249.6, 240, 150, 20, 0, 0, 0];
    host.onScrollTo = () => {
      host.onSleep = () => {
        host.measurements.scrollY = queue.shift() ?? host.measurements.scrollY;
      };
    };
    driver.begin(JOB);
    const observed = await driver.scrollAndSettle(0, 2000);
    expect(observed).toEqual({ scrollX: 0, scrollY: 0 });
    expect(host.nowMs).toBe(400);
    queue = [];
    driver.cleanup();
  });

  it('fails closed when the page never reaches the requested position', async () => {
    const { host, driver } = setup();
    host.onScrollTo = () => {
      host.measurements.scrollY = 250;
    };
    driver.begin(JOB);
    let caught: unknown;
    try {
      await driver.scrollAndSettle(500, 200);
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(CaptureJobError);
    expect((caught as CaptureJobError).code).toBe('UNSTABLE_LAYOUT');
    expect(host.nowMs).toBe(200);
    driver.cleanup();
  });

  it('cancels a settled scroll if cleanup happens while waiting for the frame paint', async () => {
    const { host, driver } = setup();
    let release: () => void = () => {};
    host.onNextPaint = () =>
      new Promise<void>((resolve) => {
        release = resolve;
      });
    driver.begin(JOB);
    const settling = driver.scrollAndSettle(0, 1000);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(host.paintCalls).toBe(1);
    driver.cleanup();
    release();
    await expect(settling).rejects.toMatchObject({ code: 'CANCELED' });
  });

  it('throws UNSTABLE_LAYOUT when layout never settles within the timeout', async () => {
    const { host, driver } = setup();
    driver.begin(JOB);
    host.onScrollTo = () => {};
    host.onSleep = () => {
      host.measurements.contentHeight += 100;
    };
    let caught: unknown;
    try {
      await driver.scrollAndSettle(500, 300);
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(CaptureJobError);
    expect((caught as CaptureJobError).code).toBe('UNSTABLE_LAYOUT');
    expect(host.nowMs).toBe(300);
    driver.cleanup();
  });
});

describe('idempotent cleanup and worker-disconnect fail-safe', () => {
  it('restores scroll before style and restores an empty style by priority', async () => {
    const { host, driver, scheduler } = setup();
    driver.begin(JOB);
    await driver.scrollAndSettle(900, 1000);
    expect(host.measurements.scrollY).toBe(900);
    host.events.length = 0;

    driver.cleanup();
    expect(host.measurements.scrollX).toBe(0);
    expect(host.measurements.scrollY).toBe(250);
    expect(host.style).toEqual({ value: 'smooth', priority: 'important' });
    expect(host.events).toEqual(['scroll:0,250', 'style:smooth:important']);
    expect(driver.cleanedUp).toBe(true);
    expect(driver.activeJobId).toBeNull();
    expect(scheduler.pending()).toHaveLength(0);

    host.events.length = 0;
    driver.cleanup();
    expect(host.events).toEqual([]);
  });

  it('still restores scroll when restoring the style throws', async () => {
    const { host, driver } = setup();
    driver.begin(JOB);
    await driver.scrollAndSettle(900, 1000);
    host.failRestoreStyle = true;
    expect(() => driver.cleanup()).not.toThrow();
    expect(host.measurements.scrollY).toBe(250);
    expect(host.style.value).toBe('auto');
    expect(driver.cleanedUp).toBe(true);
  });

  it('fires a bounded fail-safe cleanup and refreshes the timer on worker contact', async () => {
    let failSafeCalls = 0;
    const { host, driver, scheduler } = setup({
      failSafeMs: 60_000,
      onFailSafeCleanup: () => {
        failSafeCalls += 1;
      },
    });
    driver.begin(JOB);
    expect(scheduler.pending()).toHaveLength(1);
    await driver.scrollAndSettle(900, 1000);
    const pending = scheduler.pending();
    expect(pending).toHaveLength(1);
    expect(pending[0]?.ms).toBe(60_000);

    scheduler.firePending();
    expect(failSafeCalls).toBe(1);
    expect(driver.cleanedUp).toBe(true);
    expect(host.measurements.scrollY).toBe(250);
    expect(host.style).toEqual({ value: 'smooth', priority: 'important' });
    expect(scheduler.pending()).toHaveLength(0);

    scheduler.firePending();
    expect(failSafeCalls).toBe(1);
  });

  it('allows a new job after cleanup with a fresh scroll origin', async () => {
    const { host, driver } = setup();
    driver.begin(JOB);
    await driver.scrollAndSettle(900, 1000);
    driver.cleanup();
    host.measurements.scrollY = 500;
    const second = driver.begin(OTHER_JOB);
    expect(second.scrollY).toBe(500);
    expect(driver.activeJobId).toBe(OTHER_JOB);
    driver.cleanup();
    expect(host.measurements.scrollY).toBe(500);
  });
});
