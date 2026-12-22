import {
  chromium,
  test as base,
  expect,
  type BrowserContext,
  type Page,
  type Worker,
} from '@playwright/test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import type { JobManifest } from '../../../lib/capture/types';
import { startFixtureServer } from './fixture-server';
import { FIXTURE_SAMPLE_X, FIXTURE_VIEWPORT, expectedRowRgb, type FixtureCase } from './markers';

const EXTENSION_PATH = path.resolve('.output/chrome-mv3');
const PREVIEW_PAGE_PATH = '/preview.html';
const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] as const;

interface ChromeTestApi {
  action: { onClicked: { hasListeners(): boolean } };
  commands: {
    getAll(): Promise<Array<{ name: string; description: string; shortcut: string }>>;
    onCommand: { dispatch(command: string): unknown; hasListeners(): boolean };
  };
  runtime: {
    getManifest(): {
      permissions?: string[];
      optional_permissions?: string[];
      host_permissions?: string[];
      optional_host_permissions?: string[];
      commands?: Record<string, { suggested_key?: { default?: string }; description?: string }>;
    };
  };
  permissions: { getAll(): Promise<{ permissions: string[]; origins: string[] }> };
  tabs: { captureVisibleTab(windowId?: number, options?: { format?: string }): Promise<string> };
}

/** A stored job manifest as read from IndexedDB; uses the runtime contract type directly. */
export type StoredJob = JobManifest;

export interface StoredBlob {
  blobKey: string;
  jobId: string;
  mimeType: string;
  byteSize: number;
}

export interface StoreSnapshot {
  jobs: StoredJob[];
  blobs: StoredBlob[];
}

export interface ExtensionInfo {
  manifest: Extract<
    ChromeTestApi['runtime']['getManifest'] extends () => infer R ? R : never,
    object
  >;
  permissions: { permissions: string[]; origins: string[] };
  commands: Array<{ name: string; description: string; shortcut: string }>;
}

export interface SourceState {
  scrollY: number;
  inlineScrollBehavior: string;
  computedScrollBehavior: string;
}

export interface ImageSamples {
  width: number;
  height: number;
  signature?: string;
  /** One [r, g, b, a] tuple per requested row. */
  rgba: number[][];
}

export interface ExtensionHarness {
  context: BrowserContext;
  extensionId: string;
  sw: Worker;
  baseUrl: string;
  close(): Promise<void>;
}

async function launchExtension(baseUrl: string): Promise<ExtensionHarness> {
  if (!fs.existsSync(path.join(EXTENSION_PATH, 'manifest.json'))) {
    throw new Error(`Built extension not found at ${EXTENSION_PATH}. Run "npm run build" first.`);
  }
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'webpng-e2e-'));
  const context = await chromium.launchPersistentContext(userDataDir, {
    channel: 'chromium',
    headless: process.env.WEB_PNG_E2E_MANUAL_SHORTCUT !== '1',
    viewport: { ...FIXTURE_VIEWPORT },
    deviceScaleFactor: 1,
    acceptDownloads: true,
    args: [`--disable-extensions-except=${EXTENSION_PATH}`, `--load-extension=${EXTENSION_PATH}`],
  });
  const cleanup = async (): Promise<void> => {
    try {
      await context.close();
    } finally {
      fs.rmSync(userDataDir, { recursive: true, force: true });
    }
  };
  try {
    const isExtensionWorker = (worker: Worker): boolean =>
      worker.url().startsWith('chrome-extension://');
    let sw = context.serviceWorkers().find(isExtensionWorker);
    if (sw === undefined) {
      sw = await context.waitForEvent('serviceworker', {
        predicate: isExtensionWorker,
        timeout: 15_000,
      });
    }
    // The service worker event can fire before the background script registers its listeners;
    // an action click sent before then is dropped. Wait for the listeners before any trigger.
    const extensionSw = sw;
    await waitForValue(
      async () => {
        const ready = await extensionSw.evaluate(() => {
          const api = (globalThis as unknown as { chrome: ChromeTestApi }).chrome;
          return api.action.onClicked.hasListeners() && api.commands.onCommand.hasListeners();
        });
        return ready === true;
      },
      'extension background listeners',
      10_000,
    );
    return {
      context,
      extensionId: new URL(sw.url()).host,
      sw,
      baseUrl,
      close: cleanup,
    };
  } catch (error) {
    await cleanup();
    throw error;
  }
}

type Fixtures = { extension: ExtensionHarness };

export const test = base.extend<Fixtures>({
  // eslint-disable-next-line no-empty-pattern -- Playwright fixtures require an object pattern.
  extension: async ({}, use) => {
    const server = await startFixtureServer();
    const extension = await launchExtension(server.baseUrl);
    try {
      await use(extension);
    } finally {
      await extension.close();
      await server.close();
    }
  },
});

export { expect };

function evaluateWith<T, A>(
  target: Page | Worker,
  fn: (arg: A) => T | Promise<T>,
  arg: A,
): Promise<T> {
  const evaluator = target as unknown as {
    evaluate(fn: (arg: A) => T | Promise<T>, arg: A): Promise<T>;
  };
  return evaluator.evaluate(fn, arg);
}

/** Open a local fixture tab and bring it to the front. */
export async function openFixture(extension: ExtensionHarness, fixturePath: string): Promise<Page> {
  const page = await extension.context.newPage();
  await page.goto(`${extension.baseUrl}${fixturePath}`);
  await page.bringToFront();
  return page;
}

/**
 * Trigger the extension toolbar action through Chromium's real action-click
 * emulation (CDP Extensions.triggerAction on the tab target), which grants activeTab.
 */
export async function triggerToolbarAction(extension: ExtensionHarness, page: Page): Promise<void> {
  const browser = extension.context.browser();
  if (browser === null) throw new Error('Expected a persistent browser context');
  const session = await browser.newBrowserCDPSession();
  try {
    const { targetInfos } = await session.send('Target.getTargets', {
      filter: [{ type: 'tab' }],
    });
    const tabTarget = targetInfos.find(
      (target) => target.type === 'tab' && target.url === page.url(),
    );
    if (tabTarget === undefined) throw new Error(`No CDP tab target found for ${page.url()}`);
    await session.send('Extensions.triggerAction', {
      id: extension.extensionId,
      targetId: tabTarget.targetId,
    });
  } finally {
    await session.detach();
  }
}

/** Replay the commands.onCommand event in the service worker where the listener lives. */
export async function dispatchCommand(extension: ExtensionHarness, command: string): Promise<void> {
  await extension.sw.evaluate((name) => {
    const api = (globalThis as unknown as { chrome: ChromeTestApi }).chrome;
    api.commands.onCommand.dispatch(name);
  }, command);
}

/** Terminate only the extension service worker so the next action starts a fresh one. */
export async function killServiceWorker(extension: ExtensionHarness): Promise<void> {
  const browser = extension.context.browser();
  if (browser === null) throw new Error('Expected a persistent browser context');
  const session = await browser.newBrowserCDPSession();
  try {
    const { targetInfos } = await session.send('Target.getTargets');
    const swTarget = targetInfos.find(
      (target) => target.type === 'service_worker' && target.url.includes(extension.extensionId),
    );
    if (swTarget === undefined) throw new Error('No extension service worker target found');
    await session.send('Target.closeTarget', { targetId: swTarget.targetId });
    const deadline = Date.now() + 5_000;
    for (;;) {
      const { targetInfos: remaining } = await session.send('Target.getTargets');
      if (!remaining.some((target) => target.targetId === swTarget.targetId)) break;
      if (Date.now() >= deadline) throw new Error('Service worker target did not close');
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
  } finally {
    await session.detach();
  }
}

export interface PreviewWaitOptions {
  /** Job IDs whose preview tabs already exist and must be ignored. */
  excludeJobIds?: readonly string[];
  timeoutMs?: number;
}

/** Poll open tabs for a new preview page; avoids missing page events emitted before the URL commits. */
export function waitForPreview(
  extension: ExtensionHarness,
  options: PreviewWaitOptions = {},
): Promise<Page> {
  const excluded = new Set(options.excludeJobIds ?? []);
  return waitForValue(
    async () => {
      const pages = previewPages(extension);
      for (let index = pages.length - 1; index >= 0; index -= 1) {
        const page = pages[index]!;
        const jobId = jobIdFromPreviewUrl(page);
        if (jobId !== null && !excluded.has(jobId)) return page;
      }
      return null;
    },
    'preview page to open',
    options.timeoutMs ?? 25_000,
  );
}

export async function waitForPreviewReady(preview: Page): Promise<void> {
  await preview.waitForLoadState('load');
  await expect(preview.locator('#save-png')).toBeEnabled();
}

export function previewPages(extension: ExtensionHarness): Page[] {
  return extension.context.pages().filter((page) => page.url().includes(PREVIEW_PAGE_PATH));
}

export function jobIdFromPreviewUrl(page: Page): string | null {
  return new URL(page.url()).searchParams.get('job');
}

async function readStoreInBrowser(): Promise<StoreSnapshot> {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('web-png-captures', 1);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Failed to open capture database'));
  });
  try {
    if (!db.objectStoreNames.contains('manifests') || !db.objectStoreNames.contains('blobs')) {
      return { jobs: [], blobs: [] };
    }
    const tx = db.transaction(['manifests', 'blobs'], 'readonly');
    const jobs = await new Promise<StoredJob[]>((resolve, reject) => {
      const request = tx.objectStore('manifests').getAll();
      request.onsuccess = () => resolve(request.result as StoredJob[]);
      request.onerror = () => reject(request.error ?? new Error('Failed to read manifests'));
    });
    const blobs = await new Promise<StoredBlob[]>((resolve, reject) => {
      const request = tx.objectStore('blobs').getAll();
      request.onsuccess = () =>
        resolve(
          (request.result as Array<StoredBlob & { blob?: unknown }>).map((record) => ({
            blobKey: record.blobKey,
            jobId: record.jobId,
            mimeType: record.mimeType,
            byteSize: record.byteSize,
          })),
        );
      request.onerror = () => reject(request.error ?? new Error('Failed to read blobs'));
    });
    return { jobs, blobs };
  } finally {
    db.close();
  }
}

/** Read manifests and blob metadata from IndexedDB using the service worker or an extension page. */
export function readStore(target: Page | Worker): Promise<StoreSnapshot> {
  const evaluator = target as unknown as {
    evaluate(fn: () => Promise<StoreSnapshot>): Promise<StoreSnapshot>;
  };
  return evaluator.evaluate(readStoreInBrowser);
}

export interface SeedBlob {
  blobKey: string;
  jobId: string;
  mimeType: 'image/png';
  byteSize: number;
  bytes: number[];
}

export interface SeedStore {
  manifests: unknown[];
  blobs: SeedBlob[];
}

async function seedStoreInBrowser(seed: SeedStore): Promise<void> {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('web-png-captures', 1);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains('manifests')) {
        database.createObjectStore('manifests', { keyPath: 'jobId' });
      }
      if (!database.objectStoreNames.contains('blobs')) {
        const blobs = database.createObjectStore('blobs', { keyPath: 'blobKey' });
        blobs.createIndex('jobId', 'jobId', { unique: false });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Failed to open capture database'));
  });
  try {
    const tx = db.transaction(['manifests', 'blobs'], 'readwrite');
    const manifests = tx.objectStore('manifests');
    const blobs = tx.objectStore('blobs');
    for (const manifest of seed.manifests) manifests.put(manifest);
    for (const record of seed.blobs) {
      blobs.put({
        blobKey: record.blobKey,
        jobId: record.jobId,
        mimeType: record.mimeType,
        byteSize: record.byteSize,
        blob: new Blob([new Uint8Array(record.bytes)], { type: record.mimeType }),
      });
    }
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error ?? new Error('Seed transaction aborted'));
      tx.onerror = () => reject(tx.error ?? new Error('Seed transaction failed'));
    });
  } finally {
    db.close();
  }
}

/** Write raw manifests and blobs into the extension IndexedDB store for cleanup/recovery tests. */
export function seedStore(target: Page | Worker, seed: SeedStore): Promise<void> {
  return evaluateWith(target, seedStoreInBrowser, seed);
}

export async function readExtensionInfo(extension: ExtensionHarness): Promise<ExtensionInfo> {
  return extension.sw.evaluate(async () => {
    const api = (globalThis as unknown as { chrome: ChromeTestApi }).chrome;
    return {
      manifest: api.runtime.getManifest(),
      permissions: await api.permissions.getAll(),
      commands: await api.commands.getAll(),
    };
  });
}

export function isTerminal(job: StoredJob): boolean {
  return job.state === 'ready' || job.state === 'failed' || job.state === 'canceled';
}

export async function waitForValue<T>(
  probe: () => Promise<T | null | undefined | false>,
  description: string,
  timeoutMs = 25_000,
): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    let failure: unknown = null;
    try {
      const value = await probe();
      if (value !== null && value !== undefined && value !== false) return value;
    } catch (error) {
      failure = error;
    }
    if (Date.now() >= deadline) {
      const detail = failure instanceof Error ? `: ${failure.message}` : '';
      throw new Error(`Timed out waiting for ${description}${detail}`);
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
}

export function waitForJob(
  target: Page | Worker,
  description: string,
  predicate: (job: StoredJob) => boolean,
  timeoutMs = 25_000,
): Promise<StoredJob> {
  return waitForValue(
    async () => {
      const store = await readStore(target);
      return store.jobs.find(predicate) ?? null;
    },
    description,
    timeoutMs,
  );
}

/** Wait until a job is in `capturing` state and the page driver has modified the source page. */
export function waitForCapturingJob(
  extension: ExtensionHarness,
  page: Page,
  sourcePredicate: (state: SourceState) => boolean = () => true,
  timeoutMs = 15_000,
): Promise<StoredJob> {
  return waitForValue(
    async () => {
      const [store, source] = await Promise.all([readStore(extension.sw), readSourceState(page)]);
      const job = store.jobs.find((entry) => entry.state === 'capturing');
      if (job === undefined || !sourcePredicate(source)) return null;
      return job;
    },
    'an active capture with a modified source page',
    timeoutMs,
  );
}

export function readSourceState(page: Page): Promise<SourceState> {
  return page.evaluate(() => ({
    scrollY: window.scrollY,
    inlineScrollBehavior: document.documentElement.style.scrollBehavior,
    computedScrollBehavior: getComputedStyle(document.documentElement).scrollBehavior,
  }));
}

/** Scroll to `scrollY` while scrolling is still instant, then enable inline smooth scrolling. */
export async function setInitialSourceState(page: Page, scrollY: number): Promise<void> {
  await page.evaluate((y) => window.scrollTo(0, y), scrollY);
  await page.evaluate(() => {
    document.documentElement.style.scrollBehavior = 'smooth';
  });
}

async function samplePreviewInBrowser(arg: { ys: number[]; x: number }): Promise<ImageSamples> {
  const image = document.getElementById('preview-image');
  if (!(image instanceof HTMLImageElement)) throw new Error('Preview image not found');
  if (!image.complete || image.naturalWidth === 0) throw new Error('Preview image not loaded');
  const width = image.naturalWidth;
  const height = image.naturalHeight;
  const canvas = new OffscreenCanvas(width, height);
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (context === null) throw new Error('2D context unavailable');
  context.drawImage(image, 0, 0);
  const rgba = arg.ys.map((y) => Array.from(context.getImageData(arg.x, y, 1, 1).data));
  return { width, height, rgba };
}

/** Decode the PNG shown by the preview page and sample one pixel per requested row. */
export function samplePreviewImage(
  preview: Page,
  ys: number[],
  x = FIXTURE_SAMPLE_X,
): Promise<ImageSamples> {
  return evaluateWith(preview, samplePreviewInBrowser, { ys, x });
}

/** Assert that sampled rows match the fixture's expected row colors. */
export function expectSampleRows(
  samples: ImageSamples,
  testCase: FixtureCase,
  rows: number[],
): void {
  expect(samples.rgba).toHaveLength(rows.length);
  rows.forEach((row, index) => {
    const [r, g, b] = expectedRowRgb(row, testCase.contentHeight);
    expect(samples.rgba[index], `row ${row}`).toEqual([r, g, b, 255]);
  });
}

async function samplePngInBrowser(arg: {
  base64: string;
  ys: number[];
  x: number;
}): Promise<ImageSamples> {
  const binary = atob(arg.base64);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  const signature = Array.from(bytes.slice(0, 8), (byte) =>
    byte.toString(16).padStart(2, '0'),
  ).join('');
  const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
  const width = bitmap.width;
  const height = bitmap.height;
  const canvas = new OffscreenCanvas(width, height);
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (context === null) throw new Error('2D context unavailable');
  context.drawImage(bitmap, 0, 0);
  bitmap.close();
  const rgba = arg.ys.map((y) => Array.from(context.getImageData(arg.x, y, 1, 1).data));
  return { width, height, signature, rgba };
}

/** Decode raw PNG bytes in the browser and sample one pixel per requested row. */
export function samplePngBytes(
  target: Page | Worker,
  bytes: Uint8Array,
  ys: number[],
  x = FIXTURE_SAMPLE_X,
): Promise<ImageSamples> {
  const base64 = Buffer.from(bytes).toString('base64');
  return evaluateWith(target, samplePngInBrowser, { base64, ys, x });
}

export function readPngHeader(bytes: Uint8Array): {
  signatureValid: boolean;
  width: number;
  height: number;
} {
  const signatureValid = PNG_SIGNATURE.every((byte, index) => bytes[index] === byte);
  const ihdrValid = bytes.length >= 24 && String.fromCharCode(...bytes.subarray(12, 16)) === 'IHDR';
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return {
    signatureValid,
    width: ihdrValid ? view.getUint32(16, false) : 0,
    height: ihdrValid ? view.getUint32(20, false) : 0,
  };
}
