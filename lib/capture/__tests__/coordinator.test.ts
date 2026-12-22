import { IDBFactory as FakeIDBFactory } from 'fake-indexeddb';
import { afterEach, describe, expect, it } from 'vitest';

import {
  CaptureCoordinator,
  isRateLimitError,
  isSupportedPageUrl,
  type ActiveTab,
  type CaptureBrowserAdapter,
  type CoordinatorTimer,
  type TabSnapshot,
} from '../coordinator';
import { CaptureJobError } from '../errors';
import type { CaptureMessage } from '../messages';
import type { ObservedScroll, PageDriverResponse, PageMeasurements } from '../page-driver';
import type { Clock } from '../rate-limit';
import {
  PngCompositor,
  type CompositorBitmap,
  type CompositorContext,
  type CompositorSurface,
  type CompositorSurfaceFactory,
} from '../../imaging/compositor';
import { planVerticalStitch } from '../../imaging/geometry';
import { CaptureJobStore, READY_JOB_TTL_MS } from '../../storage/jobs';

const PNG_BYTES = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);
const SOURCE = {
  windowId: 1,
  tabId: 10,
  documentId: 'doc-1',
  url: 'https://example.test/tall',
};

class FakeClock implements Clock {
  time = 1_700_000_000_000;
  async sleep(ms: number): Promise<void> {
    this.time += ms;
  }
  now(): number {
    return this.time;
  }
}

class FakeBitmap implements CompositorBitmap {
  readonly width: number;
  readonly height: number;
  closeCalls = 0;
  constructor(width: number, height: number) {
    this.width = width;
    this.height = height;
  }
  close(): void {
    this.closeCalls += 1;
  }
  get closed(): boolean {
    return this.closeCalls > 0;
  }
}

interface DrawCall {
  sx: number;
  sy: number;
  sw: number;
  sh: number;
  dx: number;
  dy: number;
  dw: number;
  dh: number;
}

class FakeSurface implements CompositorSurface {
  readonly width: number;
  readonly height: number;
  drawCalls: DrawCall[] = [];
  convertCalls = 0;
  convertError: unknown = null;
  blob: Blob;
  contextAvailable = true;

  constructor(width: number, height: number, blob: Blob) {
    this.width = width;
    this.height = height;
    this.blob = blob;
  }

  getContext(): CompositorContext | null {
    if (!this.contextAvailable) return null;
    return {
      drawImage: (_image, sx, sy, sw, sh, dx, dy, dw, dh) => {
        this.drawCalls.push({ sx, sy, sw, sh, dx, dy, dw, dh });
      },
    };
  }

  async convertToBlob(options: { type: string }): Promise<Blob> {
    this.convertCalls += 1;
    if (options.type !== 'image/png') throw new Error('Unexpected encode type');
    if (this.convertError !== null) throw this.convertError;
    return this.blob;
  }
}

interface FakeBrowserOptions {
  clock: FakeClock;
  contentHeight?: number;
  viewportWidth?: number;
  viewportHeight?: number;
  bitmapWidth?: number;
  bitmapHeight?: number;
  initialScrollY?: number;
}

class FakeBrowser implements CaptureBrowserAdapter {
  readonly clock: FakeClock;
  readonly viewportWidth: number;
  readonly viewportHeight: number;
  readonly bitmapWidth: number;
  readonly bitmapHeight: number;
  readonly initialScrollY: number;
  contentHeight: number;
  events: string[] = [];
  activeTab: ActiveTab | null = { windowId: 1, tabId: 10, url: SOURCE.url };
  injectResult: { documentId: string } | null = { documentId: 'doc-1' };
  injected: number[] = [];
  driverMessages: CaptureMessage[] = [];
  scrollCalls = 0;
  cleanupCalls = 0;
  captureCalls = 0;
  captureTimes: number[] = [];
  bitmaps: FakeBitmap[] = [];
  previewCalls: string[] = [];
  previewObservedReady: boolean | null = null;
  checkReady: ((jobId: string) => Promise<boolean>) | null = null;
  fractionalOffset = 0;
  probeResult = true;
  tabExists = true;
  tabUrl: string | undefined = SOURCE.url;
  tabStatus = 'complete';
  activeTabId: number | null = 10;
  tabWindowId = 1;
  windowWidth: number | null = 1200;
  windowHeight: number | null = 900;
  scrollHook: ((targetY: number, callIndex: number) => ObservedScroll | void) | null = null;
  captureHook: ((callIndex: number) => void) | null = null;
  scrollGateAt: number | null = null;
  scrollGate: Promise<void> | null = null;
  onScrollGateReached: (() => void) | null = null;

  constructor(options: FakeBrowserOptions) {
    this.clock = options.clock;
    this.contentHeight = options.contentHeight ?? 1800;
    this.viewportWidth = options.viewportWidth ?? 800;
    this.viewportHeight = options.viewportHeight ?? 600;
    this.bitmapWidth = options.bitmapWidth ?? 800;
    this.bitmapHeight = options.bitmapHeight ?? 600;
    this.initialScrollY = options.initialScrollY ?? 250;
  }

  async getActiveTab(): Promise<ActiveTab | null> {
    return this.activeTab;
  }

  async injectDriver(tabId: number): Promise<{ documentId: string } | null> {
    this.injected.push(tabId);
    return this.injectResult;
  }

  async probeDocument(): Promise<boolean> {
    return this.probeResult;
  }

  async sendDriverMessage(
    _tabId: number,
    _documentId: string,
    message: CaptureMessage,
  ): Promise<unknown> {
    this.driverMessages.push(message);
    switch (message.type) {
      case 'MEASURE': {
        const measurements: PageMeasurements = {
          contentWidth: this.viewportWidth,
          contentHeight: this.contentHeight,
          viewportWidth: this.viewportWidth,
          viewportHeight: this.viewportHeight,
          scrollX: 0,
          scrollY: this.initialScrollY,
          devicePixelRatio: 1,
        };
        return { ok: true, measurements } satisfies PageDriverResponse;
      }
      case 'SCROLL_AND_SETTLE': {
        const callIndex = this.scrollCalls;
        this.scrollCalls += 1;
        if (this.scrollGate !== null && this.scrollGateAt === callIndex) {
          this.onScrollGateReached?.();
          await this.scrollGate;
        }
        const custom = this.scrollHook?.(message.targetY, callIndex);
        if (custom !== undefined) return { ok: true, scroll: custom } satisfies PageDriverResponse;
        const maxScroll = Math.max(0, this.contentHeight - this.viewportHeight);
        let actual = Math.max(0, Math.min(message.targetY, maxScroll));
        if (this.fractionalOffset !== 0 && actual > 0 && actual < maxScroll) {
          actual += this.fractionalOffset;
        }
        return {
          ok: true,
          scroll: { scrollX: 0, scrollY: Math.max(0, actual) },
        } satisfies PageDriverResponse;
      }
      case 'CLEANUP':
        this.cleanupCalls += 1;
        this.events.push('cleanup');
        return { ok: true, cleaned: true } satisfies PageDriverResponse;
      default:
        return { ok: false, code: 'PAGE_CHANGED' } satisfies PageDriverResponse;
    }
  }

  async captureVisibleTab(): Promise<string> {
    const index = this.captureCalls;
    this.captureCalls += 1;
    this.events.push(`capture:${index}`);
    this.captureTimes.push(this.clock.now());
    this.captureHook?.(index);
    return `data:image/png;base64,capture-${index}`;
  }

  async decodeCapture(): Promise<CompositorBitmap> {
    const bitmap = new FakeBitmap(this.bitmapWidth, this.bitmapHeight);
    this.bitmaps.push(bitmap);
    return bitmap;
  }

  async getTabSnapshot(tabId: number, windowId: number): Promise<TabSnapshot | null> {
    if (!this.tabExists) return null;
    return {
      tabId,
      windowId: this.tabWindowId ?? windowId,
      url: this.tabUrl,
      status: this.tabStatus,
      activeTabId: this.activeTabId,
      windowWidth: this.windowWidth,
      windowHeight: this.windowHeight,
    };
  }

  async openPreview(jobId: string): Promise<void> {
    this.previewCalls.push(jobId);
    this.events.push('preview');
    if (this.checkReady !== null) this.previewObservedReady = await this.checkReady(jobId);
  }
}

const stores: CaptureJobStore[] = [];

function deferred(): { promise: Promise<void>; resolve: () => void } {
  let resolve!: () => void;
  const promise = new Promise<void>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

function createHarness(
  options: FakeBrowserOptions & { fixedJobId?: string } = { clock: new FakeClock() },
) {
  const clock = options.clock;
  const browser = new FakeBrowser(options);
  const store = new CaptureJobStore(new FakeIDBFactory() as unknown as IDBFactory);
  stores.push(store);
  browser.checkReady = async (jobId) => (await store.getReadyCapture(jobId)) !== null;
  const surfaceConfig = { convertError: null as unknown, blob: new Blob([PNG_BYTES]) };
  const surfaces: FakeSurface[] = [];
  const surfaceFactory: CompositorSurfaceFactory = (width, height) => {
    const surface = new FakeSurface(width, height, surfaceConfig.blob);
    surface.convertError = surfaceConfig.convertError;
    surfaces.push(surface);
    return surface;
  };
  let counter = 0;
  const newJobId = () => options.fixedJobId ?? `job-test-${String(++counter).padStart(4, '0')}`;
  const timer: CoordinatorTimer = () => ({ cancel: () => {} });
  const coordinator = new CaptureCoordinator({
    browser,
    store,
    clock,
    surfaceFactory,
    newJobId,
    timer,
  });
  return { clock, browser, store, surfaces, surfaceConfig, coordinator };
}

afterEach(async () => {
  for (const store of stores.splice(0)) await store.close();
});

describe('capture coordinator happy path', () => {
  it('captures a tall page, restores the page, commits ready, then opens preview', async () => {
    const h = createHarness({ clock: new FakeClock(), fixedJobId: 'job-test-0001' });
    const result = await h.coordinator.startCapture();

    expect(result).toEqual({ started: true, jobId: 'job-test-0001', state: 'ready' });
    expect(h.browser.injected).toEqual([10]);
    expect(h.browser.driverMessages.map((message) => message.type)).toEqual([
      'MEASURE',
      'SCROLL_AND_SETTLE',
      'SCROLL_AND_SETTLE',
      'SCROLL_AND_SETTLE',
      'SCROLL_AND_SETTLE',
      'CLEANUP',
    ]);
    const scrollTargets = h.browser.driverMessages
      .filter((message) => message.type === 'SCROLL_AND_SETTLE')
      .map((message) => message.targetY);
    expect(scrollTargets).toEqual([0, 584, 1168, 1200]);
    expect(h.browser.captureCalls).toBe(4);
    expect(h.browser.captureTimes).toHaveLength(4);
    for (let index = 1; index < h.browser.captureTimes.length; index += 1) {
      const gap = (h.browser.captureTimes[index] ?? 0) - (h.browser.captureTimes[index - 1] ?? 0);
      expect(gap).toBeGreaterThanOrEqual(500);
    }
    expect(h.browser.events).toEqual([
      'capture:0',
      'capture:1',
      'capture:2',
      'capture:3',
      'cleanup',
      'preview',
    ]);
    expect(h.browser.previewCalls).toEqual(['job-test-0001']);
    expect(h.browser.previewObservedReady).toBe(true);

    expect(h.surfaces).toHaveLength(1);
    const surface = h.surfaces[0];
    expect(surface?.width).toBe(800);
    expect(surface?.height).toBe(1800);
    expect(surface?.convertCalls).toBe(1);
    expect(surface?.drawCalls).toEqual([
      { sx: 0, sy: 0, sw: 800, sh: 600, dx: 0, dy: 0, dw: 800, dh: 600 },
      { sx: 0, sy: 16, sw: 800, sh: 584, dx: 0, dy: 600, dw: 800, dh: 584 },
      { sx: 0, sy: 16, sw: 800, sh: 584, dx: 0, dy: 1184, dw: 800, dh: 584 },
      { sx: 0, sy: 568, sw: 800, sh: 32, dx: 0, dy: 1768, dw: 800, dh: 32 },
    ]);
    expect(h.browser.bitmaps).toHaveLength(4);
    expect(h.browser.bitmaps.every((bitmap) => bitmap.closed)).toBe(true);

    const manifest = await h.store.getJob('job-test-0001');
    expect(manifest).toMatchObject({
      state: 'ready',
      source: SOURCE,
      extent: {
        scrollX: 0,
        scrollY: 250,
        width: 800,
        height: 1800,
        viewportWidth: 800,
        viewportHeight: 600,
        devicePixelRatio: 1,
      },
      pixelDimensions: { width: 800, height: 1800 },
      parts: [
        {
          index: 0,
          bounds: { x: 0, y: 0, width: 800, height: 1800 },
          mimeType: 'image/png',
          byteSize: PNG_BYTES.byteLength,
          blobKey: 'job-test-0001:0',
        },
      ],
    });
    expect(manifest?.failure).toBeUndefined();
    expect(manifest?.expiresAt).toBe(h.clock.now() + READY_JOB_TTL_MS);
    expect((await h.store.getReadyCapture('job-test-0001'))?.blob.size).toBe(PNG_BYTES.byteLength);
  });

  it('places slices from actual observed scroll offsets, not requested stops', async () => {
    const h = createHarness({ clock: new FakeClock(), fixedJobId: 'job-test-0001' });
    h.browser.fractionalOffset = -0.6;
    const result = await h.coordinator.startCapture();
    expect(result).toMatchObject({ started: true, state: 'ready' });
    expect(h.surfaces[0]?.drawCalls).toEqual([
      { sx: 0, sy: 0, sw: 800, sh: 600, dx: 0, dy: 0, dw: 800, dh: 600 },
      { sx: 0, sy: 17, sw: 800, sh: 583, dx: 0, dy: 600, dw: 800, dh: 583 },
      { sx: 0, sy: 16, sw: 800, sh: 584, dx: 0, dy: 1183, dw: 800, dh: 584 },
      { sx: 0, sy: 567, sw: 800, sh: 33, dx: 0, dy: 1767, dw: 800, dh: 33 },
    ]);
  });
});

describe('coordinator guards and recovery', () => {
  it('accepts only one active job at a time and releases the lock afterward', async () => {
    const h = createHarness({ clock: new FakeClock(), initialScrollY: 0 });
    const gate = deferred();
    const reached = deferred();
    h.browser.scrollGate = gate.promise;
    h.browser.scrollGateAt = 1;
    h.browser.onScrollGateReached = () => reached.resolve();

    const firstRun = h.coordinator.startCapture();
    await reached.promise;
    expect(h.coordinator.isBusy).toBe(true);
    expect(h.coordinator.activeJobId).toBe('job-test-0001');
    expect(await h.coordinator.startCapture()).toEqual({ started: false, reason: 'BUSY' });
    expect(h.browser.captureCalls).toBe(1);

    gate.resolve();
    expect(await firstRun).toEqual({ started: true, jobId: 'job-test-0001', state: 'ready' });
    expect(h.coordinator.isBusy).toBe(false);
    expect(h.coordinator.activeJobId).toBeNull();

    h.browser.scrollGate = null;
    const second = await h.coordinator.startCapture();
    expect(second).toMatchObject({ started: true, jobId: 'job-test-0002', state: 'ready' });
    expect(h.browser.previewCalls).toEqual(['job-test-0001', 'job-test-0002']);
  });

  it('aborts with TAB_CHANGED when the active tab changes mid-capture', async () => {
    const h = createHarness({ clock: new FakeClock(), fixedJobId: 'job-test-0001' });
    h.browser.scrollHook = (_targetY, callIndex) => {
      if (callIndex === 1) h.browser.activeTabId = 99;
    };
    const result = await h.coordinator.startCapture();
    expect(result).toMatchObject({
      started: true,
      state: 'failed',
      failure: { code: 'TAB_CHANGED' },
    });
    const manifest = await h.store.getJob('job-test-0001');
    expect(manifest).toMatchObject({
      state: 'failed',
      failure: { code: 'TAB_CHANGED' },
      parts: [],
    });
    expect(await h.store.getReadyCapture('job-test-0001')).toBeNull();
    expect(h.browser.previewCalls).toEqual([]);
    expect(h.browser.captureCalls).toBe(1);
    expect(h.browser.cleanupCalls).toBe(1);
    expect(h.browser.bitmaps.every((bitmap) => bitmap.closed)).toBe(true);
    expect(h.surfaces[0]?.convertCalls).toBe(0);
  });

  it('aborts with TAB_CHANGED when the tab closes', async () => {
    const h = createHarness({ clock: new FakeClock(), fixedJobId: 'job-test-0001' });
    h.browser.captureHook = (callIndex) => {
      if (callIndex === 1) h.browser.tabExists = false;
    };
    const result = await h.coordinator.startCapture();
    expect(result).toMatchObject({ state: 'failed', failure: { code: 'TAB_CHANGED' } });
    expect((await h.store.getJob('job-test-0001'))?.state).toBe('failed');
    expect(h.browser.previewCalls).toEqual([]);
  });

  it('aborts with PAGE_CHANGED on navigation, resize, or a replaced document', async () => {
    const navigated = createHarness({ clock: new FakeClock(), fixedJobId: 'job-test-0001' });
    navigated.browser.captureHook = (callIndex) => {
      if (callIndex === 1) navigated.browser.tabUrl = 'https://example.test/other';
    };
    const navResult = await navigated.coordinator.startCapture();
    expect(navResult).toMatchObject({ state: 'failed', failure: { code: 'PAGE_CHANGED' } });
    expect(navigated.browser.captureCalls).toBe(2);
    expect(navigated.browser.previewCalls).toEqual([]);
    expect(await navigated.store.getReadyCapture('job-test-0001')).toBeNull();

    const resized = createHarness({ clock: new FakeClock(), fixedJobId: 'job-test-0001' });
    resized.browser.scrollHook = (_targetY, callIndex) => {
      if (callIndex === 1) resized.browser.windowHeight = 777;
    };
    const resizeResult = await resized.coordinator.startCapture();
    expect(resizeResult).toMatchObject({ state: 'failed', failure: { code: 'PAGE_CHANGED' } });
    expect(resized.browser.previewCalls).toEqual([]);

    const replaced = createHarness({ clock: new FakeClock(), fixedJobId: 'job-test-0001' });
    replaced.browser.scrollHook = (_targetY, callIndex) => {
      if (callIndex === 1) replaced.browser.probeResult = false;
    };
    const replacedResult = await replaced.coordinator.startCapture();
    expect(replacedResult).toMatchObject({ state: 'failed', failure: { code: 'PAGE_CHANGED' } });
    expect(replaced.browser.captureCalls).toBe(1);
    expect(replaced.browser.cleanupCalls).toBe(1);
  });

  it('cancels an active job, cleans up the page, and never opens preview', async () => {
    const h = createHarness({ clock: new FakeClock(), fixedJobId: 'job-test-0001' });
    h.browser.scrollHook = (_targetY, callIndex) => {
      if (callIndex === 1) h.coordinator.cancelActive();
    };
    const result = await h.coordinator.startCapture();
    expect(result).toMatchObject({
      started: true,
      state: 'canceled',
      failure: { code: 'CANCELED' },
    });
    const manifest = await h.store.getJob('job-test-0001');
    expect(manifest?.state).toBe('canceled');
    expect(manifest?.failure).toBeUndefined();
    expect(await h.store.getReadyCapture('job-test-0001')).toBeNull();
    expect(h.browser.previewCalls).toEqual([]);
    expect(h.browser.cleanupCalls).toBe(1);
    expect(h.browser.captureCalls).toBe(1);
    expect(h.browser.bitmaps.every((bitmap) => bitmap.closed)).toBe(true);
    expect(h.coordinator.isBusy).toBe(false);
  });

  it('retries transient rate-limit errors with bounded spacing, then succeeds', async () => {
    const h = createHarness({ clock: new FakeClock(), fixedJobId: 'job-test-0001' });
    h.browser.captureHook = (callIndex) => {
      if (callIndex < 2) {
        throw new Error('This request exceeds the MAX_CAPTURE_VISIBLE_TAB_CALLS_PER_SECOND quota.');
      }
    };
    const result = await h.coordinator.startCapture();
    expect(result).toMatchObject({ state: 'ready' });
    expect(h.browser.captureCalls).toBe(6);
    expect(h.browser.bitmaps).toHaveLength(4);
    for (let index = 1; index < h.browser.captureTimes.length; index += 1) {
      const gap = (h.browser.captureTimes[index] ?? 0) - (h.browser.captureTimes[index - 1] ?? 0);
      expect(gap).toBeGreaterThanOrEqual(500);
    }
  });

  it('reports CAPTURE_RATE_LIMIT after bounded retries are exhausted', async () => {
    const h = createHarness({ clock: new FakeClock(), fixedJobId: 'job-test-0001' });
    h.browser.captureHook = () => {
      throw new Error('MAX_CAPTURE_VISIBLE_TAB_CALLS_PER_SECOND quota exceeded');
    };
    const result = await h.coordinator.startCapture();
    expect(result).toMatchObject({
      state: 'failed',
      failure: { code: 'CAPTURE_RATE_LIMIT' },
    });
    expect(h.browser.captureCalls).toBe(3);
    expect(h.browser.bitmaps).toHaveLength(0);
    expect(h.surfaces).toHaveLength(0);
    expect(h.browser.cleanupCalls).toBe(1);
    expect(h.browser.previewCalls).toEqual([]);
    expect((await h.store.getJob('job-test-0001'))?.failure?.code).toBe('CAPTURE_RATE_LIMIT');
  });

  it('does not retry non-rate capture errors and maps them to PAGE_CHANGED', async () => {
    const h = createHarness({ clock: new FakeClock(), fixedJobId: 'job-test-0001' });
    h.browser.captureHook = () => {
      throw new Error('permission denied');
    };
    const result = await h.coordinator.startCapture();
    expect(result).toMatchObject({ state: 'failed', failure: { code: 'PAGE_CHANGED' } });
    expect(h.browser.captureCalls).toBe(1);
    expect(h.browser.cleanupCalls).toBe(1);
  });

  it('rejects a page that exceeds the pixel budget before allocating a surface', async () => {
    const h = createHarness({
      clock: new FakeClock(),
      fixedJobId: 'job-test-0001',
      contentHeight: 20_000,
    });
    const result = await h.coordinator.startCapture();
    expect(result).toMatchObject({
      state: 'failed',
      failure: {
        code: 'PAGE_TOO_LARGE',
        recovery: 'Capture a shorter page, or split it into smaller pages.',
      },
    });
    expect(h.surfaces).toHaveLength(0);
    expect(h.browser.bitmaps).toHaveLength(1);
    expect(h.browser.bitmaps[0]?.closed).toBe(true);
    expect(h.browser.cleanupCalls).toBe(1);
    expect(h.browser.previewCalls).toEqual([]);
    expect(await h.store.getReadyCapture('job-test-0001')).toBeNull();
  });

  it('maps encode errors to ENCODE_FAILED and never commits ready', async () => {
    const h = createHarness({ clock: new FakeClock(), fixedJobId: 'job-test-0001' });
    h.surfaceConfig.convertError = new Error('encoder unavailable');
    const result = await h.coordinator.startCapture();
    expect(result).toMatchObject({ state: 'failed', failure: { code: 'ENCODE_FAILED' } });
    expect(h.surfaces[0]?.convertCalls).toBe(1);
    expect(h.browser.cleanupCalls).toBe(1);
    expect(h.browser.previewCalls).toEqual([]);
    expect((await h.store.getJob('job-test-0001'))?.state).toBe('failed');
    expect(await h.store.getReadyCapture('job-test-0001')).toBeNull();
  });

  it('fails closed with PAGE_CHANGED when coverage of the bottom strip is missing', async () => {
    const h = createHarness({ clock: new FakeClock(), fixedJobId: 'job-test-0001' });
    h.browser.scrollHook = (targetY, callIndex) => {
      if (callIndex === 3) return { scrollX: 0, scrollY: 1100 };
    };
    const result = await h.coordinator.startCapture();
    expect(result).toMatchObject({ state: 'failed', failure: { code: 'PAGE_CHANGED' } });
    expect(h.surfaces[0]?.convertCalls).toBe(0);
    expect(h.browser.previewCalls).toEqual([]);
    expect(await h.store.getReadyCapture('job-test-0001')).toBeNull();
    expect(h.browser.cleanupCalls).toBe(1);
  });

  it('rejects unsupported pages politely without injecting or creating a job', async () => {
    const h = createHarness({ clock: new FakeClock() });
    h.browser.activeTab = { windowId: 1, tabId: 10, url: 'chrome://extensions/' };
    expect(await h.coordinator.startCapture()).toEqual({
      started: false,
      reason: 'UNSUPPORTED_PAGE',
    });
    expect(h.browser.injected).toEqual([]);
    expect(await h.store.listJobs()).toEqual([]);

    h.browser.activeTab = null;
    expect(await h.coordinator.startCapture()).toEqual({
      started: false,
      reason: 'UNSUPPORTED_PAGE',
    });

    h.browser.activeTab = { windowId: 1, tabId: 10, url: 'https://example.test/tall' };
    h.browser.injectResult = null;
    expect(await h.coordinator.startCapture()).toEqual({
      started: false,
      reason: 'UNSUPPORTED_PAGE',
    });
    expect(await h.store.listJobs()).toEqual([]);
    expect(h.browser.previewCalls).toEqual([]);
  });

  it('reconciles interrupted jobs and expires stale captures on startup', async () => {
    const h = createHarness({ clock: new FakeClock() });
    const now = h.clock.now();
    await h.store.createJob({ jobId: 'job-old-0001', source: SOURCE, now });
    await h.store.createJob({
      jobId: 'job-old-0002',
      source: SOURCE,
      now: now - READY_JOB_TTL_MS - 5_000,
    });
    await h.store.updateJobDetails(
      'job-old-0002',
      {
        extent: {
          scrollX: 0,
          scrollY: 0,
          width: 800,
          height: 600,
          viewportWidth: 800,
          viewportHeight: 600,
          devicePixelRatio: 1,
        },
        pixelDimensions: { width: 800, height: 600 },
      },
      now - READY_JOB_TTL_MS - 5_000,
    );
    await h.store.transitionJob('job-old-0002', 'capturing', now - READY_JOB_TTL_MS - 5_000);
    await h.store.transitionJob('job-old-0002', 'composing', now - READY_JOB_TTL_MS - 5_000);
    await h.store.commitReadyJob('job-old-0002', {
      blob: new Blob([PNG_BYTES]),
      blobKey: 'job-old-0002:0',
      now: now - READY_JOB_TTL_MS - 1_000,
    });

    const summary = await h.coordinator.reconcileOnStartup();
    expect(summary).toEqual({ expired: 1, orphansDeleted: 0, reconciled: 1, kept: 0 });
    expect(await h.store.getJob('job-old-0001')).toMatchObject({
      state: 'failed',
      failure: { code: 'CANCELED' },
    });
    expect(await h.store.getJob('job-old-0002')).toBeNull();
    expect(await h.store.getReadyCapture('job-old-0002')).toBeNull();
  });

  it('normalizes errors that are not CaptureJobError and validates URL and rate-limit helpers', async () => {
    const h = createHarness({ clock: new FakeClock(), fixedJobId: 'job-test-0001' });
    h.browser.sendDriverMessage = async () => {
      throw new Error('message port closed');
    };
    const result = await h.coordinator.startCapture();
    expect(result).toMatchObject({ state: 'failed', failure: { code: 'PAGE_CHANGED' } });
    expect((await h.store.getJob('job-test-0001'))?.failure?.code).toBe('PAGE_CHANGED');

    expect(isSupportedPageUrl('https://example.test/')).toBe(true);
    expect(isSupportedPageUrl('http://localhost:8080/page')).toBe(true);
    expect(isSupportedPageUrl('chrome://extensions/')).toBe(false);
    expect(isSupportedPageUrl('about:blank')).toBe(false);
    expect(isSupportedPageUrl('file:///C:/page.html')).toBe(false);
    expect(isSupportedPageUrl('chrome-extension://abc/page.html')).toBe(false);
    expect(isSupportedPageUrl('https://chromewebstore.google.com/detail/x')).toBe(false);
    expect(isSupportedPageUrl('https://chrome.google.com/webstore/category/extensions')).toBe(
      false,
    );
    expect(isSupportedPageUrl('not a url')).toBe(false);
    expect(isRateLimitError(new Error('MAX_CAPTURE_VISIBLE_TAB_CALLS_PER_SECOND'))).toBe(true);
    expect(isRateLimitError('rate limit exceeded')).toBe(true);
    expect(isRateLimitError(new Error('permission denied'))).toBe(false);
    expect(isRateLimitError(null)).toBe(false);
  });
});

describe('PngCompositor guards', () => {
  const plan = planVerticalStitch({
    contentHeightCss: 1200,
    viewportWidthCss: 800,
    viewportHeightCss: 600,
    bitmapWidthPx: 800,
    bitmapHeightPx: 600,
  });

  it('checks the budget before calling the surface factory', () => {
    const huge = planVerticalStitch({
      contentHeightCss: 20_000,
      viewportWidthCss: 800,
      viewportHeightCss: 600,
      bitmapWidthPx: 800,
      bitmapHeightPx: 600,
    });
    let created = 0;
    let caught: unknown;
    try {
      new PngCompositor(huge, {
        surfaceFactory: () => {
          created += 1;
          return new FakeSurface(1, 1, new Blob([PNG_BYTES]));
        },
      });
    } catch (error) {
      caught = error;
    }
    expect(created).toBe(0);
    expect(caught).toBeInstanceOf(CaptureJobError);
    expect((caught as CaptureJobError).code).toBe('PAGE_TOO_LARGE');

    let contextError: unknown;
    try {
      new PngCompositor(plan, {
        surfaceFactory: (width, height) => {
          const surface = new FakeSurface(width, height, new Blob([PNG_BYTES]));
          surface.contextAvailable = false;
          return surface;
        },
      });
    } catch (error) {
      contextError = error;
    }
    expect(contextError).toBeInstanceOf(CaptureJobError);
    expect((contextError as CaptureJobError).code).toBe('ENCODE_FAILED');
  });

  it('closes the bitmap even when drawing throws and rejects mismatched bitmap sizes', async () => {
    const surface = new FakeSurface(plan.pixelWidth, plan.pixelHeight, new Blob([PNG_BYTES]));
    const compositor = new PngCompositor(plan, { surfaceFactory: () => surface });
    const wrong = new FakeBitmap(801, 600);
    expect(() => compositor.addSlice(wrong, 0)).toThrow(CaptureJobError);
    expect(wrong.closed).toBe(true);
    expect(surface.drawCalls).toEqual([]);

    const broken = new PngCompositor(plan, {
      surfaceFactory: () => ({
        getContext: () => ({
          drawImage: () => {
            throw new Error('draw failed');
          },
        }),
        convertToBlob: async () => new Blob([PNG_BYTES]),
      }),
    });
    const bitmap = new FakeBitmap(800, 600);
    let caught: unknown;
    try {
      broken.addSlice(bitmap, 0);
    } catch (error) {
      caught = error;
    }
    expect(bitmap.closed).toBe(true);
    expect((caught as CaptureJobError).code).toBe('ENCODE_FAILED');
    await expect(compositor.finish()).rejects.toMatchObject({ code: 'PAGE_CHANGED' });
    expect(surface.convertCalls).toBe(0);
  });

  it('rejects an invalid PNG signature and finishes a complete plan', async () => {
    const badSurface = new FakeSurface(
      plan.pixelWidth,
      plan.pixelHeight,
      new Blob(['not really a png']),
    );
    const bad = new PngCompositor(plan, { surfaceFactory: () => badSurface });
    const first = new FakeBitmap(800, 600);
    const second = new FakeBitmap(800, 600);
    bad.addSlice(first, 0);
    bad.addSlice(second, 600);
    expect(first.closed).toBe(true);
    expect(second.closed).toBe(true);
    await expect(bad.finish()).rejects.toMatchObject({ code: 'ENCODE_FAILED' });

    const goodSurface = new FakeSurface(plan.pixelWidth, plan.pixelHeight, new Blob([PNG_BYTES]));
    const good = new PngCompositor(plan, { surfaceFactory: () => goodSurface });
    expect(good.addSlice(new FakeBitmap(800, 600), 0)).not.toBeNull();
    expect(good.addSlice(new FakeBitmap(800, 600), 600)).not.toBeNull();
    const result = await good.finish();
    expect(result.blob.size).toBe(PNG_BYTES.byteLength);
    expect(result.placements).toHaveLength(2);
    await expect(good.finish()).rejects.toThrow(/already finished/);
  });
});
