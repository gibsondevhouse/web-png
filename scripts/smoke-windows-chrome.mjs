import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { chromium } from 'playwright-core';

// Packaged M1 smoke checks for Windows Chrome Stable. Branded Chrome 137+ ignores
// --load-extension, so this runner extracts nothing itself: the PowerShell wrapper
// unpacks the release ZIP, then this script loads that unpacked directory with the
// CDP Extensions.loadUnpacked command under --enable-unsafe-extension-debugging.

const VIEWPORT = { width: 800, height: 600 };
const OVERLAP_CSS_PX = 16;
const BACKGROUND_CSS = '#101828';
const BACKGROUND_RGB = [16, 24, 40];
const SAMPLE_X = 400;
const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const INITIAL_SOURCE = { scrollY: 0, inlineScrollBehavior: '', computedScrollBehavior: 'auto' };
const RESTORED_SMOOTH_SOURCE = {
  scrollY: 420,
  inlineScrollBehavior: 'smooth',
  computedScrollBehavior: 'smooth',
};

const FIXTURES = {
  oneViewport: { name: 'one viewport', path: '/fixtures/one-viewport', contentHeight: 420 },
  longVertical: { name: 'long vertical', path: '/fixtures/long-vertical', contentHeight: 3000 },
  unevenFinalStride: {
    name: 'uneven final stride',
    path: '/fixtures/uneven-final-stride',
    contentHeight: 1800,
  },
  other: { name: 'other', path: '/fixtures/other', contentHeight: 600 },
  maxHeight: { name: 'max height', path: '/fixtures/max-height', contentHeight: 16_384 },
  oversized: { name: 'oversized', path: '/fixtures/oversized', contentHeight: 16_385 },
};

function rowColor(y) {
  return [(y * 37 + 11) % 251, (y * 73 + 29) % 241, (y * 13 + 7) % 239];
}

/** Mirror the pure vertical stitch geometry: scroll stops and stitched seam rows. */
function geometryFor(fixture) {
  const pixelHeight = Math.max(fixture.contentHeight, VIEWPORT.height);
  const stride = VIEWPORT.height - OVERLAP_CSS_PX;
  const maxScroll = pixelHeight - VIEWPORT.height;
  const stops = [];
  if (maxScroll === 0) {
    stops.push(0);
  } else {
    const stepCount = Math.ceil(maxScroll / stride - 1e-9);
    for (let step = 0; step < stepCount; step += 1) {
      stops.push(Math.min(step * stride, maxScroll));
    }
    stops.push(maxScroll);
  }
  const seams = [];
  for (let index = 0; index < stops.length - 1; index += 1) {
    const end = Math.min(stops[index] + VIEWPORT.height, pixelHeight);
    if (end < pixelHeight) seams.push(end);
  }
  return { pixelHeight, stops, seams };
}

function sampleRows(fixture) {
  const { pixelHeight, stops, seams } = geometryFor(fixture);
  const rows = new Set([0, 1, pixelHeight - 2, pixelHeight - 1, ...stops]);
  if (fixture.contentHeight < pixelHeight) {
    rows.add(fixture.contentHeight - 1);
    rows.add(fixture.contentHeight);
  }
  for (const seam of seams) {
    rows.add(seam - 1);
    rows.add(seam);
    rows.add(seam + 1);
  }
  return [...rows].filter((y) => y >= 0 && y < pixelHeight).sort((a, b) => a - b);
}

function buildFixtureHtml(contentHeight) {
  let rows = '';
  for (let y = 0; y < contentHeight; y += 1) {
    const [r, g, b] = rowColor(y);
    rows += `<div class="row" style="background:rgb(${r},${g},${b})"></div>`;
  }
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>Web PNG smoke fixture ${contentHeight}</title>
    <style>
      html, body { margin: 0; padding: 0; background: ${BACKGROUND_CSS}; overflow-anchor: none; }
      .row { width: 100%; height: 1px; }
    </style>
  </head>
  <body data-fixture-height="${contentHeight}">${rows}</body>
</html>`;
}

async function startFixtureServer() {
  const pages = new Map();
  for (const fixture of Object.values(FIXTURES)) {
    pages.set(fixture.path, buildFixtureHtml(fixture.contentHeight));
  }
  const server = http.createServer((request, response) => {
    const { pathname } = new URL(request.url ?? '/', 'http://127.0.0.1');
    if (pathname === '/favicon.ico') {
      response.writeHead(204).end();
      return;
    }
    const html = pages.get(pathname);
    if (html === undefined) {
      response.writeHead(404, { 'content-type': 'text/plain' }).end('Not found');
      return;
    }
    response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(html);
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => resolve());
  });
  const address = server.address();
  if (address === null || typeof address === 'string') {
    server.close();
    throw new Error('Fixture server did not bind a TCP port');
  }
  return {
    baseUrl: `http://127.0.0.1:${address.port}`,
    close: () =>
      new Promise((resolve) => {
        server.close(() => resolve());
        server.closeAllConnections();
      }),
  };
}

async function waitFor(probe, description, timeoutMs = 20_000) {
  const deadline = Date.now() + timeoutMs;
  let lastFailure = null;
  for (;;) {
    let value;
    try {
      value = await probe();
      if (value !== null && value !== undefined && value !== false) return value;
    } catch (error) {
      lastFailure = error;
    }
    if (Date.now() >= deadline) {
      const detail = lastFailure instanceof Error ? `: ${lastFailure.message}` : '';
      throw new Error(`Timed out waiting for ${description}${detail}`);
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
}

function readPngHeader(bytes) {
  const signatureValid = PNG_SIGNATURE.every((byte, index) => bytes[index] === byte);
  const ihdrValid = bytes.length >= 24 && bytes.subarray(12, 16).toString('latin1') === 'IHDR';
  return {
    signatureValid,
    width: ihdrValid ? bytes.readUInt32BE(16) : 0,
    height: ihdrValid ? bytes.readUInt32BE(20) : 0,
  };
}

function parseArgs(argv) {
  const options = {};
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === '--extension' && argv[index + 1] !== undefined) {
      options.extension = argv[index + 1];
      index += 1;
    } else if (arg === '--chrome' && argv[index + 1] !== undefined) {
      options.chrome = argv[index + 1];
      index += 1;
    } else {
      throw new Error(`Unknown or incomplete argument: ${String(arg)}`);
    }
  }
  if (options.extension === undefined || options.chrome === undefined) {
    throw new Error(
      'Usage: node scripts/smoke-windows-chrome.mjs --extension <unpacked-zip-dir> --chrome <chrome.exe>',
    );
  }
  return options;
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  const extensionDir = path.resolve(options.extension);
  const chromePath = path.resolve(options.chrome);
  if (!fs.existsSync(path.join(extensionDir, 'manifest.json'))) {
    throw new Error(`No manifest.json found in unpacked extension directory: ${extensionDir}`);
  }
  if (!fs.existsSync(chromePath)) {
    throw new Error(`Chrome executable not found: ${chromePath}`);
  }

  const server = await startFixtureServer();
  const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'webpng-smoke-profile-'));
  let context = null;
  let exitCode = 0;
  const results = [];

  try {
    context = await chromium.launchPersistentContext(profileDir, {
      executablePath: chromePath,
      headless: true,
      viewport: { ...VIEWPORT },
      deviceScaleFactor: 1,
      acceptDownloads: true,
      ignoreDefaultArgs: ['--disable-extensions'],
      args: ['--enable-unsafe-extension-debugging'],
    });
    const browser = context.browser();
    if (browser === null) throw new Error('Expected a persistent browser context');
    const browserVersion = browser.version();
    const cdp = await browser.newBrowserCDPSession();
    const baseUrl = server.baseUrl;
    let extensionId = '';

    const isExtensionWorker = (worker) =>
      extensionId !== '' && worker.url().startsWith(`chrome-extension://${extensionId}/`);
    const currentWorker = (timeoutMs = 5000) =>
      waitFor(
        () => context.serviceWorkers().find(isExtensionWorker),
        'extension worker',
        timeoutMs,
      );
    const countPreviewPages = () =>
      context.pages().filter((page) => page.url().includes('/preview.html')).length;
    const seenPreviewUrls = new Set();

    const check = async (name, fn) => {
      const started = Date.now();
      try {
        const detail = await fn();
        results.push({ name, ok: true });
        const seconds = ((Date.now() - started) / 1000).toFixed(1);
        console.log(`PASS  ${name}${detail ? ` - ${detail}` : ''} (${seconds}s)`);
      } catch (error) {
        results.push({ name, ok: false });
        const detail = error instanceof Error ? (error.stack ?? error.message) : String(error);
        console.error(`FAIL  ${name}: ${detail}`);
        throw error;
      }
    };

    const openFixture = async (fixture) => {
      const page = await context.newPage();
      await page.goto(`${baseUrl}${fixture.path}`, { waitUntil: 'load' });
      await page.bringToFront();
      return page;
    };

    const triggerToolbarAction = async (page) => {
      const { targetInfos } = await cdp.send('Target.getTargets', { filter: [{ type: 'tab' }] });
      const target = targetInfos.find((entry) => entry.type === 'tab' && entry.url === page.url());
      if (target === undefined) throw new Error(`No CDP tab target found for ${page.url()}`);
      await cdp.send('Extensions.triggerAction', { id: extensionId, targetId: target.targetId });
    };

    const waitForPreview = (timeoutMs = 30_000) =>
      waitFor(
        () => {
          const pages = context.pages().filter((page) => page.url().includes('/preview.html'));
          for (let index = pages.length - 1; index >= 0; index -= 1) {
            const page = pages[index];
            const jobId = new URL(page.url()).searchParams.get('job');
            if (jobId !== null && jobId !== '' && !seenPreviewUrls.has(page.url())) return page;
          }
          return null;
        },
        'preview tab to open',
        timeoutMs,
      );

    const waitForPreviewReady = async (preview, timeoutMs = 30_000) => {
      await preview.waitForLoadState('load');
      await waitFor(
        () => preview.locator('#save-png').isEnabled(),
        'Save PNG button to enable',
        timeoutMs,
      );
      await waitFor(
        () =>
          preview.evaluate(() => {
            const image = document.getElementById('preview-image');
            return image instanceof HTMLImageElement && image.complete && image.naturalWidth > 0;
          }),
        'preview image to decode',
        timeoutMs,
      );
    };

    const readStore = (target) =>
      target.evaluate(async () => {
        const db = await new Promise((resolve, reject) => {
          const request = indexedDB.open('web-png-captures', 1);
          request.onsuccess = () => resolve(request.result);
          request.onerror = () =>
            reject(request.error ?? new Error('Failed to open capture database'));
        });
        try {
          if (
            !db.objectStoreNames.contains('manifests') ||
            !db.objectStoreNames.contains('blobs')
          ) {
            return { jobs: [], blobs: [] };
          }
          const tx = db.transaction(['manifests', 'blobs'], 'readonly');
          const jobs = await new Promise((resolve, reject) => {
            const request = tx.objectStore('manifests').getAll();
            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error ?? new Error('Failed to read manifests'));
          });
          const blobs = await new Promise((resolve, reject) => {
            const request = tx.objectStore('blobs').getAll();
            request.onsuccess = () =>
              resolve(
                request.result.map((record) => ({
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
      });

    const readLiveStore = async () => readStore(await currentWorker());

    const waitForJob = (description, predicate, timeoutMs = 30_000) =>
      waitFor(
        async () => {
          const store = await readLiveStore();
          return store.jobs.find(predicate) ?? null;
        },
        description,
        timeoutMs,
      );

    const readSourceState = (page) =>
      page.evaluate(() => ({
        scrollY: window.scrollY,
        inlineScrollBehavior: document.documentElement.style.scrollBehavior,
        computedScrollBehavior: getComputedStyle(document.documentElement).scrollBehavior,
      }));

    const waitForSourceState = (page, expected, timeoutMs = 10_000) =>
      waitFor(
        async () => {
          const state = await readSourceState(page);
          return JSON.stringify(state) === JSON.stringify(expected) ? state : null;
        },
        `source state ${JSON.stringify(expected)}`,
        timeoutMs,
      );

    const waitForCapturingJob = (page, excludeIds, timeoutMs = 15_000) =>
      waitFor(
        async () => {
          const worker = await currentWorker();
          const [store, source] = await Promise.all([readStore(worker), readSourceState(page)]);
          const job = store.jobs.find(
            (entry) => entry.state === 'capturing' && !excludeIds.has(entry.jobId),
          );
          if (job === undefined || source.inlineScrollBehavior !== 'auto') return null;
          return job;
        },
        'active capture with modified source page',
        timeoutMs,
      );

    const assertSampleRows = (samples, fixture, rows) => {
      const { pixelHeight } = geometryFor(fixture);
      assert.equal(samples.width, VIEWPORT.width, `${fixture.name} width`);
      assert.equal(samples.height, pixelHeight, `${fixture.name} height`);
      assert.equal(samples.rgba.length, rows.length, `${fixture.name} sampled rows`);
      rows.forEach((row, index) => {
        const [r, g, b] = row >= 0 && row < fixture.contentHeight ? rowColor(row) : BACKGROUND_RGB;
        assert.deepEqual(samples.rgba[index], [r, g, b, 255], `${fixture.name} row ${row}`);
      });
    };

    const samplePreview = (preview, rows) =>
      preview.evaluate(
        (arg) => {
          const image = document.getElementById('preview-image');
          if (!(image instanceof HTMLImageElement)) throw new Error('Preview image not found');
          if (!image.complete || image.naturalWidth === 0) {
            throw new Error('Preview image not loaded');
          }
          const canvas = new OffscreenCanvas(image.naturalWidth, image.naturalHeight);
          const ctx = canvas.getContext('2d', { willReadFrequently: true });
          if (ctx === null) throw new Error('2D context unavailable');
          ctx.drawImage(image, 0, 0);
          const rgba = arg.ys.map((y) => Array.from(ctx.getImageData(arg.x, y, 1, 1).data));
          return { width: image.naturalWidth, height: image.naturalHeight, rgba };
        },
        { ys: rows, x: SAMPLE_X },
      );

    const samplePngBytes = (preview, bytes, rows) =>
      preview.evaluate(
        async (arg) => {
          const binary = atob(arg.base64);
          const data = new Uint8Array(binary.length);
          for (let index = 0; index < binary.length; index += 1) {
            data[index] = binary.charCodeAt(index);
          }
          const bitmap = await createImageBitmap(new Blob([data], { type: 'image/png' }));
          const width = bitmap.width;
          const height = bitmap.height;
          const canvas = new OffscreenCanvas(width, height);
          const ctx = canvas.getContext('2d', { willReadFrequently: true });
          if (ctx === null) throw new Error('2D context unavailable');
          ctx.drawImage(bitmap, 0, 0);
          bitmap.close();
          const rgba = arg.ys.map((y) => Array.from(ctx.getImageData(arg.x, y, 1, 1).data));
          return { width, height, rgba };
        },
        { base64: bytes.toString('base64'), ys: rows, x: SAMPLE_X },
      );

    console.log(`Chrome Stable: ${browserVersion} (${chromePath})`);
    console.log(`Packaged extension directory: ${extensionDir}`);
    console.log('');

    await check('Package loads in Chrome Stable with minimal manifest permissions', async () => {
      const { id } = await cdp.send('Extensions.loadUnpacked', { path: extensionDir });
      extensionId = id;
      const sw = await waitFor(
        () => context.serviceWorkers().find(isExtensionWorker),
        'extension service worker',
        15_000,
      );
      await waitFor(
        () =>
          sw.evaluate(() => {
            const api = globalThis.chrome;
            return api.action.onClicked.hasListeners() && api.commands.onCommand.hasListeners();
          }),
        'extension background listeners',
        10_000,
      );
      const info = await sw.evaluate(async () => {
        const api = globalThis.chrome;
        return {
          manifest: api.runtime.getManifest(),
          permissions: await api.permissions.getAll(),
          commands: await api.commands.getAll(),
        };
      });
      assert.equal(info.manifest.manifest_version, 3);
      assert.equal(info.manifest.name, 'Web PNG');
      assert.deepEqual(info.manifest.permissions, ['activeTab', 'scripting']);
      assert.deepEqual(info.manifest.host_permissions ?? [], []);
      assert.deepEqual(info.manifest.optional_permissions ?? [], []);
      assert.deepEqual(info.manifest.optional_host_permissions ?? [], []);
      assert.equal(info.manifest.action?.default_title, 'Capture full page');
      assert.equal(info.manifest.action?.default_popup, undefined);
      assert.equal(info.manifest.commands?.['capture-page']?.suggested_key?.default, 'Alt+Shift+G');
      assert.deepEqual(info.permissions, { permissions: ['activeTab', 'scripting'], origins: [] });
      const command = info.commands.find((entry) => entry.name === 'capture-page');
      assert.equal(command?.description, 'Capture full page');
      return `extension ${id} v${info.manifest.version}, permissions [activeTab, scripting], Alt+Shift+G assigned="${command?.shortcut ?? ''}"`;
    });

    await check('One viewport capture produces 800x600 PNG with markers', async () => {
      const fixture = FIXTURES.oneViewport;
      const source = await openFixture(fixture);
      await triggerToolbarAction(source);
      const preview = await waitForPreview();
      seenPreviewUrls.add(preview.url());
      await waitForPreviewReady(preview);
      const rows = sampleRows(fixture);
      assertSampleRows(await samplePreview(preview, rows), fixture, rows);
      const jobId = new URL(preview.url()).searchParams.get('job');
      const store = await readLiveStore();
      const job = store.jobs.find((entry) => entry.jobId === jobId);
      assert.equal(job?.state, 'ready');
      assert.deepEqual(job?.pixelDimensions, { width: 800, height: 600 });
      assert.ok(store.blobs.some((blob) => blob.jobId === jobId));
      await waitForSourceState(source, INITIAL_SOURCE);
      await source.close();
      return '800x600 PNG, top/bottom markers, ready job, and source state verified';
    });

    await check('Long vertical capture stitches seams and restores scroll state', async () => {
      const fixture = FIXTURES.longVertical;
      const source = await openFixture(fixture);
      await source.evaluate((y) => window.scrollTo(0, y), 420);
      await source.evaluate(() => {
        document.documentElement.style.scrollBehavior = 'smooth';
      });
      await waitForSourceState(source, RESTORED_SMOOTH_SOURCE);
      await triggerToolbarAction(source);
      const preview = await waitForPreview();
      seenPreviewUrls.add(preview.url());
      await waitForPreviewReady(preview);
      const rows = sampleRows(fixture);
      assertSampleRows(await samplePreview(preview, rows), fixture, rows);
      const jobId = new URL(preview.url()).searchParams.get('job');
      const store = await readLiveStore();
      const job = store.jobs.find((entry) => entry.jobId === jobId);
      assert.equal(job?.state, 'ready');
      assert.deepEqual(job?.pixelDimensions, { width: 800, height: 3000 });
      await waitForSourceState(source, RESTORED_SMOOTH_SOURCE);
      await source.close();
      return '800x3000 PNG, seam/top/bottom markers, scrollY 420 and smooth scroll-behavior restored';
    });

    await check('Uneven final stride capture and Save PNG download verify', async () => {
      const fixture = FIXTURES.unevenFinalStride;
      const source = await openFixture(fixture);
      await triggerToolbarAction(source);
      const preview = await waitForPreview();
      seenPreviewUrls.add(preview.url());
      await waitForPreviewReady(preview);
      const rows = sampleRows(fixture);
      assertSampleRows(await samplePreview(preview, rows), fixture, rows);
      const meta = await preview.locator('#meta').textContent();
      assert.ok((meta ?? '').includes('800 × 1800 px'), `unexpected preview meta: ${meta}`);
      const pagesBefore = context.pages().length;
      const downloadPromise = preview.waitForEvent('download', { timeout: 15_000 });
      await preview.click('#save-png');
      const download = await downloadPromise;
      const filename = download.suggestedFilename();
      assert.match(filename, /^web-png-127\.0\.0\.1-\d{8}-\d{6}\.png$/);
      assert.equal(await download.failure(), null);
      const downloadPath = await download.path();
      if (downloadPath === null) throw new Error('Download has no local path');
      const bytes = fs.readFileSync(downloadPath);
      assert.deepEqual(readPngHeader(bytes), { signatureValid: true, width: 800, height: 1800 });
      const decoded = await samplePngBytes(preview, bytes, rows);
      assertSampleRows(decoded, fixture, rows);
      await waitFor(
        async () =>
          ((await preview.locator('#meta').textContent()) ?? '').includes(`Saved ${filename}`),
        'saved filename in preview meta',
        5000,
      );
      assert.equal(context.pages().length, pagesBefore, 'Save PNG opened an extra page');
      const worker = await currentWorker();
      const permissions = await worker.evaluate(async () => {
        const api = globalThis.chrome;
        return api.permissions.getAll();
      });
      assert.deepEqual(permissions, { permissions: ['activeTab', 'scripting'], origins: [] });
      await source.close();
      return `downloaded ${filename} (${bytes.length} bytes); 800x1800 markers decoded; no extra page or permission`;
    });

    await check('Missing job preview fails closed with accessible recovery', async () => {
      const page = await context.newPage();
      await page.goto(`chrome-extension://${extensionId}/preview.html?job=missing-job-id`);
      const state = await waitFor(
        () =>
          page.evaluate(() => {
            const panel = document.getElementById('status-panel');
            const save = document.getElementById('save-png');
            if (!(panel instanceof HTMLElement) || !(save instanceof HTMLButtonElement))
              return null;
            if (panel.hidden || panel.getAttribute('role') !== 'alert') return null;
            return {
              role: panel.getAttribute('role'),
              title: document.getElementById('status-title')?.textContent ?? '',
              recovery: document.getElementById('status-recovery')?.textContent ?? '',
              saveDisabled: save.disabled,
              frameHidden: document.getElementById('preview-frame')?.hidden === true,
            };
          }),
        'preview error state',
        10_000,
      );
      assert.equal(state.role, 'alert');
      assert.equal(state.saveDisabled, true);
      assert.equal(state.frameHidden, true);
      assert.ok(state.title.length > 0, 'expected an error title');
      assert.ok(state.recovery.length > 0, 'expected a recovery suggestion');
      await page.close();
      return `role=alert "${state.title}" with recovery text; Save PNG disabled`;
    });

    await check('Oversized page is rejected with PAGE_TOO_LARGE and cleaned up', async () => {
      const fixture = FIXTURES.oversized;
      const before = await readLiveStore();
      const beforeIds = new Set(before.jobs.map((entry) => entry.jobId));
      const previewCountBefore = countPreviewPages();
      const source = await openFixture(fixture);
      await triggerToolbarAction(source);
      const job = await waitForJob(
        'oversized job failure',
        (entry) =>
          !beforeIds.has(entry.jobId) && ['ready', 'failed', 'canceled'].includes(entry.state),
        30_000,
      );
      assert.equal(job.state, 'failed');
      assert.equal(job.failure?.code, 'PAGE_TOO_LARGE');
      assert.equal(job.failure?.message, 'This page is too large to capture as one image.');
      assert.deepEqual(job.parts, []);
      const store = await readLiveStore();
      assert.equal(
        store.blobs.some((blob) => blob.jobId === job.jobId),
        false,
        'oversized job stored a blob',
      );
      assert.equal(countPreviewPages(), previewCountBefore, 'oversized job opened a preview');
      assert.equal(
        context.pages().some((page) => page.url().includes(`job=${job.jobId}`)),
        false,
        'preview URL exists for oversized job',
      );
      await waitForSourceState(source, INITIAL_SOURCE);
      await source.close();
      return '16,385 px page failed with PAGE_TOO_LARGE; no preview, no blob, source restored';
    });

    await check('Maximum-height page at 16,384 px is captured within the limit', async () => {
      const fixture = FIXTURES.maxHeight;
      const source = await openFixture(fixture);
      await triggerToolbarAction(source);
      const preview = await waitForPreview(120_000);
      seenPreviewUrls.add(preview.url());
      await waitForPreviewReady(preview, 60_000);
      const rows = sampleRows(fixture);
      assertSampleRows(await samplePreview(preview, rows), fixture, rows);
      const jobId = new URL(preview.url()).searchParams.get('job');
      const store = await readLiveStore();
      const job = store.jobs.find((entry) => entry.jobId === jobId);
      assert.equal(job?.state, 'ready');
      assert.deepEqual(job?.pixelDimensions, { width: 800, height: 16_384 });
      assert.ok(store.blobs.some((blob) => blob.jobId === jobId));
      const meta = await preview.locator('#meta').textContent();
      assert.ok((meta ?? '').includes('800 × 16384 px'), `unexpected preview meta: ${meta}`);
      await waitForSourceState(source, INITIAL_SOURCE);
      await source.close();
      return '800x16,384 PNG accepted at the 16,384 px height limit; seam/top/bottom markers verified';
    });

    await check('Mid-capture tab switch aborts with TAB_CHANGED and restores source', async () => {
      const other = await openFixture(FIXTURES.other);
      const source = await openFixture(FIXTURES.longVertical);
      const previewCountBefore = countPreviewPages();
      const before = await readLiveStore();
      const beforeIds = new Set(before.jobs.map((entry) => entry.jobId));
      await triggerToolbarAction(source);
      const capturing = await waitForCapturingJob(source, beforeIds);
      await other.bringToFront();
      const failed = await waitForJob(
        'tab-switch job failure',
        (entry) =>
          entry.jobId === capturing.jobId && ['ready', 'failed', 'canceled'].includes(entry.state),
        20_000,
      );
      assert.equal(failed.state, 'failed');
      assert.equal(failed.failure?.code, 'TAB_CHANGED');
      assert.deepEqual(failed.parts, []);
      const store = await readLiveStore();
      assert.equal(
        store.blobs.some((blob) => blob.jobId === failed.jobId),
        false,
      );
      assert.equal(countPreviewPages(), previewCountBefore);
      assert.equal(
        context.pages().some((page) => page.url().includes(`job=${failed.jobId}`)),
        false,
      );
      await waitForSourceState(source, INITIAL_SOURCE);
      await source.close();
      await other.close();
      return 'TAB_CHANGED job has no preview or blob; source scroll position and style restored';
    });

    await check('Mid-capture navigation aborts with PAGE_CHANGED and restores source', async () => {
      const source = await openFixture(FIXTURES.longVertical);
      const previewCountBefore = countPreviewPages();
      const before = await readLiveStore();
      const beforeIds = new Set(before.jobs.map((entry) => entry.jobId));
      await triggerToolbarAction(source);
      const capturing = await waitForCapturingJob(source, beforeIds);
      await source.goto(`${baseUrl}${FIXTURES.other.path}`, { waitUntil: 'load' });
      const failed = await waitForJob(
        'navigation job failure',
        (entry) =>
          entry.jobId === capturing.jobId && ['ready', 'failed', 'canceled'].includes(entry.state),
        20_000,
      );
      assert.equal(failed.state, 'failed');
      assert.equal(failed.failure?.code, 'PAGE_CHANGED');
      assert.deepEqual(failed.parts, []);
      const store = await readLiveStore();
      assert.equal(
        store.blobs.some((blob) => blob.jobId === failed.jobId),
        false,
      );
      assert.equal(countPreviewPages(), previewCountBefore);
      assert.equal(
        context.pages().some((page) => page.url().includes(`job=${failed.jobId}`)),
        false,
      );
      await waitForSourceState(source, INITIAL_SOURCE);
      await source.close();
      return 'PAGE_CHANGED job has no preview or blob; new document source state clean';
    });

    const passed = results.filter((result) => result.ok).length;
    console.log('');
    console.log(
      `SMOKE PASS: ${passed}/${results.length} packaged checks passed on Chrome ${browserVersion}.`,
    );
  } catch (error) {
    exitCode = 1;
    console.error('');
    console.error(
      `SMOKE FAIL: ${error instanceof Error ? (error.message ?? String(error)) : String(error)}`,
    );
  } finally {
    if (context !== null) {
      try {
        await context.close();
      } catch {
        // Chrome may already be gone after a launch failure.
      }
    }
    await server.close();
    try {
      fs.rmSync(profileDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
    } catch {
      console.warn(`Could not remove temporary Chrome profile: ${profileDir}`);
    }
  }
  return exitCode;
}

main()
  .then((code) => {
    process.exitCode = code;
  })
  .catch((error) => {
    console.error(error instanceof Error ? (error.stack ?? error.message) : String(error));
    process.exitCode = 1;
  });
