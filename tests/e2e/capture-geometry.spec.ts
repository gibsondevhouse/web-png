import fs from 'node:fs';
import type { Page } from '@playwright/test';

import { LONG_VERTICAL, ONE_VIEWPORT, UNEVEN_FINAL_STRIDE, sampleRows } from './fixtures/markers';
import {
  dispatchCommand,
  expect,
  expectSampleRows,
  jobIdFromPreviewUrl,
  openFixture,
  previewPages,
  readExtensionInfo,
  readPngHeader,
  readSourceState,
  readStore,
  samplePngBytes,
  samplePreviewImage,
  setInitialSourceState,
  test,
  triggerToolbarAction,
  waitForCapturingJob,
  waitForPreview,
  waitForPreviewReady,
} from './fixtures/extension-harness';

const testManualShortcut = process.env.WEB_PNG_E2E_MANUAL_SHORTCUT === '1' ? test : test.skip;

test('one viewport fixture produces 800×600 PNG with top and bottom markers', async ({
  extension,
}) => {
  const source = await openFixture(extension, ONE_VIEWPORT.path);
  await triggerToolbarAction(extension, source);
  const preview = await waitForPreview(extension);
  await waitForPreviewReady(preview);

  const rows = sampleRows(ONE_VIEWPORT);
  expect(rows).toEqual(expect.arrayContaining([0, 1, 419, 420, 598, 599]));
  const samples = await samplePreviewImage(preview, rows);
  expect({ width: samples.width, height: samples.height }).toEqual({ width: 800, height: 600 });
  expectSampleRows(samples, ONE_VIEWPORT, rows);

  const store = await readStore(extension.sw);
  expect(store.jobs).toHaveLength(1);
  const job = store.jobs[0]!;
  expect(job.state).toBe('ready');
  expect(job.pixelDimensions).toEqual({ width: 800, height: 600 });
  expect(jobIdFromPreviewUrl(preview)).toBe(job.jobId);
  expect(store.blobs).toHaveLength(1);
  expect(store.blobs[0]?.jobId).toBe(job.jobId);
  expect(await readSourceState(source)).toEqual({
    scrollY: 0,
    inlineScrollBehavior: '',
    computedScrollBehavior: 'auto',
  });
});

test('long vertical fixture produces 800×3000 PNG with exact seam and bottom markers', async ({
  extension,
}) => {
  const source = await openFixture(extension, LONG_VERTICAL.path);
  await setInitialSourceState(source, 420);
  await expect
    .poll(() => readSourceState(source))
    .toEqual({
      scrollY: 420,
      inlineScrollBehavior: 'smooth',
      computedScrollBehavior: 'smooth',
    });

  await triggerToolbarAction(extension, source);
  const preview = await waitForPreview(extension);
  await waitForPreviewReady(preview);

  const rows = sampleRows(LONG_VERTICAL);
  expect(rows).toEqual(
    expect.arrayContaining([0, 584, 599, 600, 601, 1183, 1184, 1185, 1767, 1768, 1769]),
  );
  expect(rows).toEqual(
    expect.arrayContaining([2351, 2352, 2353, 2935, 2936, 2937, 2998, 2999, 2400]),
  );
  const samples = await samplePreviewImage(preview, rows);
  expect({ width: samples.width, height: samples.height }).toEqual({ width: 800, height: 3000 });
  expectSampleRows(samples, LONG_VERTICAL, rows);

  const store = await readStore(extension.sw);
  expect(store.jobs).toHaveLength(1);
  const job = store.jobs[0]!;
  expect(job.state).toBe('ready');
  expect(job.pixelDimensions).toEqual({ width: 800, height: 3000 });
  expect(jobIdFromPreviewUrl(preview)).toBe(job.jobId);
  // The preview opens after cleanup, so the source is already restored when it appears.
  expect(await readSourceState(source)).toEqual({
    scrollY: 420,
    inlineScrollBehavior: 'smooth',
    computedScrollBehavior: 'smooth',
  });
});

test('uneven final stride fixture produces 800×1800 PNG with last-stripe markers', async ({
  extension,
}) => {
  const source = await openFixture(extension, UNEVEN_FINAL_STRIDE.path);
  await triggerToolbarAction(extension, source);
  const preview = await waitForPreview(extension);
  await waitForPreviewReady(preview);

  const rows = sampleRows(UNEVEN_FINAL_STRIDE);
  // The last stripe is 32 px tall (rows 1768..1799).
  expect(rows).toEqual(
    expect.arrayContaining([0, 599, 600, 601, 1183, 1184, 1185, 1767, 1768, 1769, 1798, 1799]),
  );
  const samples = await samplePreviewImage(preview, rows);
  expect({ width: samples.width, height: samples.height }).toEqual({ width: 800, height: 1800 });
  expectSampleRows(samples, UNEVEN_FINAL_STRIDE, rows);

  const store = await readStore(extension.sw);
  expect(store.jobs.map((job) => job.state)).toEqual(['ready']);
  expect(store.jobs[0]?.pixelDimensions).toEqual({ width: 800, height: 1800 });
  expect(jobIdFromPreviewUrl(preview)).toBe(store.jobs[0]?.jobId);
  expect(await readSourceState(source)).toEqual({
    scrollY: 0,
    inlineScrollBehavior: '',
    computedScrollBehavior: 'auto',
  });
});

test('toolbar activation opens preview only after ready and Save PNG downloads a decodable PNG', async ({
  extension,
}) => {
  const source = await openFixture(extension, UNEVEN_FINAL_STRIDE.path);
  const info = await readExtensionInfo(extension);
  expect(info.manifest.permissions).toEqual(['activeTab', 'scripting']);
  expect(info.manifest.host_permissions ?? []).toEqual([]);
  expect(info.manifest.optional_permissions ?? []).toEqual([]);
  expect(info.manifest.optional_host_permissions ?? []).toEqual([]);
  expect(info.permissions).toEqual({ permissions: ['activeTab', 'scripting'], origins: [] });

  const pagesBefore = extension.context.pages().length;
  const openedPages: Page[] = [];
  extension.context.on('page', (page) => openedPages.push(page));
  await triggerToolbarAction(extension, source);
  await waitForCapturingJob(extension, source, (state) => state.inlineScrollBehavior === 'auto');
  expect((await readStore(extension.sw)).jobs.map((job) => job.state)).toEqual(['capturing']);
  expect(previewPages(extension)).toEqual([]);
  expect(extension.context.pages()).toHaveLength(pagesBefore);
  const preview = await waitForPreview(extension);
  await waitForPreviewReady(preview);

  // The preview opens only after the job is durably ready, with no extra page or prompt.
  const store = await readStore(extension.sw);
  expect(store.jobs).toHaveLength(1);
  const job = store.jobs[0]!;
  expect(job.state).toBe('ready');
  expect(store.blobs).toEqual([
    {
      blobKey: `${job.jobId}:0`,
      jobId: job.jobId,
      mimeType: 'image/png',
      byteSize: job.parts[0]!.byteSize,
    },
  ]);
  expect(jobIdFromPreviewUrl(preview)).toBe(job.jobId);
  expect(job.jobId).toMatch(/^[A-Za-z0-9_-]{8,128}$/);
  expect(preview.url()).not.toContain(extension.baseUrl);
  await expect.poll(() => openedPages.map((page) => page.url())).toEqual([preview.url()]);
  expect(previewPages(extension)).toHaveLength(1);
  expect(extension.context.pages()).toHaveLength(pagesBefore + 1);

  await expect(preview.locator('#status-panel')).toBeHidden();
  await expect(preview.locator('#meta')).toContainText('800 × 1800 px');
  const image = preview.locator('#preview-image');
  await expect(image).toHaveAttribute('alt', 'Full-page capture preview');
  await expect(image).toHaveJSProperty('naturalWidth', 800);
  await expect(image).toHaveJSProperty('naturalHeight', 1800);

  const downloadPromise = preview.waitForEvent('download');
  await preview.click('#save-png');
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toMatch(/^web-png-127\.0\.0\.1-\d{8}-\d{6}\.png$/);
  expect(await download.failure()).toBeNull();
  const filePath = await download.path();
  if (filePath === null) throw new Error('Download has no local path');
  const bytes = fs.readFileSync(filePath);
  expect(readPngHeader(bytes)).toEqual({ signatureValid: true, width: 800, height: 1800 });

  const rows = sampleRows(UNEVEN_FINAL_STRIDE);
  const decoded = await samplePngBytes(preview, bytes, rows);
  expect(decoded.signature).toBe('89504e470d0a1a0a');
  expect({ width: decoded.width, height: decoded.height }).toEqual({ width: 800, height: 1800 });
  expectSampleRows(decoded, UNEVEN_FINAL_STRIDE, rows);
  await expect(preview.locator('#meta')).toContainText(`Saved ${download.suggestedFilename()}`);
});

test('capture-page command starts a capture and unknown commands are ignored', async ({
  extension,
}, testInfo) => {
  const source = await openFixture(extension, UNEVEN_FINAL_STRIDE.path);
  await triggerToolbarAction(extension, source);
  const firstPreview = await waitForPreview(extension);
  await waitForPreviewReady(firstPreview);
  const firstStore = await readStore(extension.sw);
  expect(firstStore.jobs).toHaveLength(1);
  const firstJob = firstStore.jobs[0]!;
  expect(firstJob.state).toBe('ready');

  const info = await readExtensionInfo(extension);
  expect(info.manifest.commands?.['capture-page']?.suggested_key?.default).toBe('Alt+Shift+G');
  const command = info.commands.find((entry) => entry.name === 'capture-page');
  expect(command?.description).toBe('Capture full page');
  const assigned = command?.shortcut;
  testInfo.annotations.push({
    type: 'chrome-assigned-shortcut',
    description: assigned === undefined || assigned === '' ? 'unassigned' : assigned,
  });

  await source.bringToFront();
  await dispatchCommand(extension, 'not-a-command');
  await new Promise((resolve) => setTimeout(resolve, 500));
  expect((await readStore(extension.sw)).jobs).toHaveLength(1);
  expect(previewPages(extension)).toHaveLength(1);

  await dispatchCommand(extension, 'capture-page');
  const secondPreview = await waitForPreview(extension, {
    excludeJobIds: [firstJob.jobId],
  });
  await waitForPreviewReady(secondPreview);

  const store = await readStore(extension.sw);
  expect(store.jobs.map((job) => job.state)).toEqual(['ready', 'ready']);
  const secondJob = store.jobs.find((job) => job.jobId !== firstJob.jobId);
  expect(secondJob?.state).toBe('ready');
  expect(jobIdFromPreviewUrl(secondPreview)).toBe(secondJob?.jobId);
  expect(store.blobs.map((blob) => blob.jobId).sort()).toEqual(
    store.jobs.map((job) => job.jobId).sort(),
  );
  const rows = sampleRows(UNEVEN_FINAL_STRIDE);
  const samples = await samplePreviewImage(secondPreview, rows);
  expect({ width: samples.width, height: samples.height }).toEqual({ width: 800, height: 1800 });
  expectSampleRows(samples, UNEVEN_FINAL_STRIDE, rows);
  expect(previewPages(extension)).toHaveLength(2);
  expect(await readSourceState(source)).toEqual({
    scrollY: 0,
    inlineScrollBehavior: '',
    computedScrollBehavior: 'auto',
  });
});

testManualShortcut(
  'actual Alt+Shift+G activation captures without toolbar priming',
  async ({ extension }) => {
    const source = await openFixture(extension, UNEVEN_FINAL_STRIDE.path);
    const info = await readExtensionInfo(extension);
    expect(info.manifest.commands?.['capture-page']?.suggested_key?.default).toBe('Alt+Shift+G');
    expect(info.commands.find((entry) => entry.name === 'capture-page')?.shortcut).toBe(
      'Alt+Shift+G',
    );

    await source.bringToFront();
    const preview = await waitForPreview(extension, { timeoutMs: 60_000 });
    await waitForPreviewReady(preview);

    const store = await readStore(extension.sw);
    expect(store.jobs.map((job) => job.state)).toEqual(['ready']);
    const job = store.jobs[0]!;
    expect(jobIdFromPreviewUrl(preview)).toBe(job.jobId);
    expect(store.blobs.map((blob) => blob.jobId)).toEqual([job.jobId]);
    expect((await readExtensionInfo(extension)).permissions).toEqual({
      permissions: ['activeTab', 'scripting'],
      origins: [],
    });
    expect(await readSourceState(source)).toEqual({
      scrollY: 0,
      inlineScrollBehavior: '',
      computedScrollBehavior: 'auto',
    });
  },
);
