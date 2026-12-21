import { toJobFailure, type ErrorCode } from '../../lib/capture/errors';
import type { JobManifest, PartDescriptor } from '../../lib/capture/types';
import {
  LONG_VERTICAL,
  OTHER_FIXTURE_PATH,
  UNEVEN_FINAL_STRIDE,
  expectedRowRgb,
  sampleRows,
  type FixtureCase,
} from './fixtures/markers';
import {
  expect,
  isTerminal,
  jobIdFromPreviewUrl,
  killServiceWorker,
  openFixture,
  previewPages,
  readSourceState,
  readStore,
  samplePreviewImage,
  seedStore,
  setInitialSourceState,
  test,
  triggerToolbarAction,
  waitForCapturingJob,
  waitForJob,
  waitForPreview,
  waitForPreviewReady,
  type ImageSamples,
  type StoredJob,
} from './fixtures/extension-harness';

const INITIAL_SOURCE = { scrollY: 0, inlineScrollBehavior: '', computedScrollBehavior: 'auto' };
const SEEDED_SOURCE = {
  windowId: 1,
  tabId: 1,
  documentId: 'seeded-document',
  url: 'http://127.0.0.1/seeded',
};
const SEEDED_EXTENT = {
  scrollX: 0,
  scrollY: 0,
  width: 800,
  height: 600,
  viewportWidth: 800,
  viewportHeight: 600,
  devicePixelRatio: 1,
};
const SEEDED_PIXELS = { width: 800, height: 600 };
const SEEDED_BYTES = [0x89, 0x50, 0x4e, 0x47];

function seededPart(jobId: string): PartDescriptor {
  return {
    index: 0,
    bounds: { x: 0, y: 0, width: 800, height: 600 },
    mimeType: 'image/png',
    byteSize: SEEDED_BYTES.length,
    blobKey: `${jobId}:0`,
  };
}

type SeededManifestFields = Pick<
  JobManifest,
  'state' | 'createdAt' | 'updatedAt' | 'heartbeatAt' | 'expiresAt'
> &
  Partial<Pick<JobManifest, 'failure' | 'extent' | 'pixelDimensions' | 'parts'>>;

function seededManifest(jobId: string, fields: SeededManifestFields): JobManifest {
  return {
    schemaVersion: 1,
    jobId,
    source: SEEDED_SOURCE,
    warnings: [],
    extent: null,
    pixelDimensions: null,
    parts: [],
    ...fields,
  };
}

function expectSampleRows(samples: ImageSamples, testCase: FixtureCase, rows: number[]): void {
  expect(samples.rgba).toHaveLength(rows.length);
  rows.forEach((row, index) => {
    const [r, g, b] = expectedRowRgb(row, testCase.contentHeight);
    expect(samples.rgba[index], `row ${row}`).toEqual([r, g, b, 255]);
  });
}

function expectFailedJob(job: StoredJob | undefined, ...codes: [ErrorCode, ...ErrorCode[]]): void {
  expect(job?.state).toBe('failed');
  const code = job?.failure?.code as ErrorCode | undefined;
  expect(code).toBeDefined();
  expect(codes).toContain(code);
  if (code !== undefined && codes.includes(code)) {
    expect(job?.failure).toEqual(toJobFailure(code));
  }
  expect(job?.parts).toEqual([]);
}

test('mid-capture tab switch fails with TAB_CHANGED, restores the source, and persists no image', async ({
  extension,
}) => {
  const other = await openFixture(extension, OTHER_FIXTURE_PATH);
  const source = await openFixture(extension, LONG_VERTICAL.path);
  const pagesBefore = extension.context.pages().length;

  await triggerToolbarAction(extension, source);
  const capturing = await waitForCapturingJob(
    extension,
    source,
    (state) => state.inlineScrollBehavior === 'auto',
  );
  await other.bringToFront();

  const failed = await waitForJob(
    extension.sw,
    'tab-switch job to fail',
    (job) => job.jobId === capturing.jobId && isTerminal(job),
  );
  expectFailedJob(failed, 'TAB_CHANGED');
  const store = await readStore(extension.sw);
  expect(store.jobs).toHaveLength(1);
  expect(store.blobs).toEqual([]);
  expect(previewPages(extension)).toEqual([]);
  expect(extension.context.pages()).toHaveLength(pagesBefore);
  await expect.poll(() => readSourceState(source)).toEqual(INITIAL_SOURCE);
});

test('mid-capture navigation fails with PAGE_CHANGED and persists no image', async ({
  extension,
}) => {
  const source = await openFixture(extension, LONG_VERTICAL.path);
  const pagesBefore = extension.context.pages().length;

  await triggerToolbarAction(extension, source);
  const capturing = await waitForCapturingJob(
    extension,
    source,
    (state) => state.inlineScrollBehavior === 'auto',
  );
  await source.goto(`${extension.baseUrl}${OTHER_FIXTURE_PATH}`);

  const failed = await waitForJob(
    extension.sw,
    'navigation job to fail',
    (job) => job.jobId === capturing.jobId && isTerminal(job),
  );
  expectFailedJob(failed, 'PAGE_CHANGED');
  const store = await readStore(extension.sw);
  expect(store.jobs).toHaveLength(1);
  expect(store.blobs).toEqual([]);
  expect(previewPages(extension)).toEqual([]);
  expect(extension.context.pages()).toHaveLength(pagesBefore);
  expect(await readSourceState(source)).toEqual(INITIAL_SOURCE);
});

test('mid-capture tab close fails, never opens a preview, and persists no image', async ({
  extension,
}) => {
  const source = await openFixture(extension, LONG_VERTICAL.path);
  const pagesBefore = extension.context.pages().length;

  await triggerToolbarAction(extension, source);
  const capturing = await waitForCapturingJob(
    extension,
    source,
    (state) => state.inlineScrollBehavior === 'auto',
  );
  await source.close();

  const failed = await waitForJob(
    extension.sw,
    'tab-close job to fail',
    (job) => job.jobId === capturing.jobId && isTerminal(job),
  );
  // A closed tab surfaces as TAB_CHANGED in identity checks, or as PAGE_CHANGED when its driver port closes.
  expectFailedJob(failed, 'TAB_CHANGED', 'PAGE_CHANGED');
  const store = await readStore(extension.sw);
  expect(store.jobs).toHaveLength(1);
  expect(store.blobs).toEqual([]);
  expect(previewPages(extension)).toEqual([]);
  expect(extension.context.pages()).toHaveLength(pagesBefore - 1);
});

test('a capture exception fails with PAGE_CHANGED, restores the source, and persists no image', async ({
  extension,
}) => {
  const source = await openFixture(extension, LONG_VERTICAL.path);
  const pagesBefore = extension.context.pages().length;
  await extension.sw.evaluate(() => {
    const api = (
      globalThis as unknown as { chrome: { tabs: { captureVisibleTab: () => Promise<string> } } }
    ).chrome;
    api.tabs.captureVisibleTab = () => Promise.reject(new Error('synthetic capture failure'));
  });

  await triggerToolbarAction(extension, source);
  const failed = await waitForJob(extension.sw, 'capture-exception job to fail', isTerminal);
  expectFailedJob(failed, 'PAGE_CHANGED');
  const store = await readStore(extension.sw);
  expect(store.jobs).toHaveLength(1);
  expect(store.blobs).toEqual([]);
  expect(previewPages(extension)).toEqual([]);
  expect(extension.context.pages()).toHaveLength(pagesBefore);
  await expect.poll(() => readSourceState(source)).toEqual(INITIAL_SOURCE);
});

test('a storage quota failure fails with STORAGE_FULL, restores the source, and opens no preview', async ({
  extension,
}) => {
  const source = await openFixture(extension, UNEVEN_FINAL_STRIDE.path);
  const pagesBefore = extension.context.pages().length;
  await extension.sw.evaluate(() => {
    const originalPut = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function patchedPut(
      this: IDBObjectStore,
      value: unknown,
      key?: IDBValidKey,
    ): IDBRequest<IDBValidKey> {
      if (this.name === 'blobs') {
        throw new DOMException('synthetic quota failure', 'QuotaExceededError');
      }
      return key === undefined ? originalPut.call(this, value) : originalPut.call(this, value, key);
    };
  });

  await triggerToolbarAction(extension, source);
  const failed = await waitForJob(extension.sw, 'quota job to fail', isTerminal);
  expectFailedJob(failed, 'STORAGE_FULL');
  const store = await readStore(extension.sw);
  expect(store.jobs).toHaveLength(1);
  expect(store.blobs).toEqual([]);
  expect(previewPages(extension)).toEqual([]);
  expect(extension.context.pages()).toHaveLength(pagesBefore);
  await expect.poll(() => readSourceState(source)).toEqual(INITIAL_SOURCE);
});

test('worker startup deletes expired artifacts, reconciles interrupted jobs, and keeps fresh captures', async ({
  extension,
}) => {
  const now = Date.now();
  const minute = 60 * 1000;
  const hour = 60 * minute;
  const expiredReady = 'seed-expired-ready';
  const expiredFailed = 'seed-expired-failed';
  const staleCapturing = 'seed-stale-capturing';
  const interrupted = 'seed-interrupted';
  const keptReady = 'seed-kept-ready';
  await seedStore(extension.sw, {
    manifests: [
      seededManifest(expiredReady, {
        state: 'ready',
        createdAt: now - 25 * hour,
        updatedAt: now - 25 * hour,
        heartbeatAt: now - 25 * hour,
        expiresAt: now - hour,
        extent: SEEDED_EXTENT,
        pixelDimensions: SEEDED_PIXELS,
        parts: [seededPart(expiredReady)],
      }),
      seededManifest(expiredFailed, {
        state: 'failed',
        failure: toJobFailure('ENCODE_FAILED'),
        createdAt: now - 30 * minute,
        updatedAt: now - 30 * minute,
        heartbeatAt: now - 30 * minute,
        expiresAt: now - 5 * minute,
      }),
      seededManifest(staleCapturing, {
        state: 'capturing',
        createdAt: now - 11 * minute,
        updatedAt: now - 11 * minute,
        heartbeatAt: now - 11 * minute,
        expiresAt: now - minute,
        extent: SEEDED_EXTENT,
        pixelDimensions: SEEDED_PIXELS,
      }),
      seededManifest(interrupted, {
        state: 'capturing',
        createdAt: now - 2_000,
        updatedAt: now - 2_000,
        heartbeatAt: now - 1_000,
        expiresAt: now + 9 * minute,
        extent: SEEDED_EXTENT,
        pixelDimensions: SEEDED_PIXELS,
      }),
      seededManifest(keptReady, {
        state: 'ready',
        createdAt: now - 1_000,
        updatedAt: now - 1_000,
        heartbeatAt: now - 1_000,
        expiresAt: now + 23 * hour,
        extent: SEEDED_EXTENT,
        pixelDimensions: SEEDED_PIXELS,
        parts: [seededPart(keptReady)],
      }),
    ],
    blobs: [
      {
        blobKey: `${expiredReady}:0`,
        jobId: expiredReady,
        mimeType: 'image/png',
        byteSize: SEEDED_BYTES.length,
        bytes: SEEDED_BYTES,
      },
      {
        blobKey: `${keptReady}:0`,
        jobId: keptReady,
        mimeType: 'image/png',
        byteSize: SEEDED_BYTES.length,
        bytes: SEEDED_BYTES,
      },
    ],
  });
  const source = await openFixture(extension, UNEVEN_FINAL_STRIDE.path);
  await killServiceWorker(extension);
  await triggerToolbarAction(extension, source);

  const preview = await waitForPreview(extension);
  await waitForPreviewReady(preview);
  const newJobId = jobIdFromPreviewUrl(preview);
  expect(newJobId).not.toBeNull();
  expect(newJobId).not.toBe(keptReady);

  const store = await readStore(preview);
  const byId = new Map(store.jobs.map((job) => [job.jobId, job]));
  expect(byId.has(expiredReady)).toBe(false);
  expect(byId.has(expiredFailed)).toBe(false);
  expect(byId.has(staleCapturing)).toBe(false);
  expect(byId.get(interrupted)).toMatchObject({
    state: 'failed',
    failure: toJobFailure('CANCELED'),
    parts: [],
  });
  expect(byId.get(keptReady)).toMatchObject({ state: 'ready', parts: [seededPart(keptReady)] });
  expect(byId.get(newJobId ?? '')).toMatchObject({
    state: 'ready',
    pixelDimensions: { width: 800, height: 1800 },
  });
  expect(store.jobs).toHaveLength(3);
  expect(store.blobs.map((blob) => blob.jobId).sort()).toEqual([keptReady, newJobId ?? ''].sort());
  expect(previewPages(extension)).toHaveLength(1);
  expect(jobIdFromPreviewUrl(preview)).toBe(newJobId);

  const rows = sampleRows(UNEVEN_FINAL_STRIDE);
  const samples = await samplePreviewImage(preview, rows);
  expect({ width: samples.width, height: samples.height }).toEqual({ width: 800, height: 1800 });
  expectSampleRows(samples, UNEVEN_FINAL_STRIDE, rows);
  await expect.poll(() => readSourceState(source)).toEqual(INITIAL_SOURCE);
});

test('a worker restart mid-capture fails the old job as CANCELED, reclaims the source, and finishes a new capture', async ({
  extension,
}) => {
  const restored = {
    scrollY: 420,
    inlineScrollBehavior: 'smooth',
    computedScrollBehavior: 'smooth',
  };
  const source = await openFixture(extension, LONG_VERTICAL.path);
  await setInitialSourceState(source, 420);
  await expect.poll(() => readSourceState(source)).toEqual(restored);

  await triggerToolbarAction(extension, source);
  const interrupted = await waitForCapturingJob(
    extension,
    source,
    (state) => state.inlineScrollBehavior === 'auto',
  );
  await killServiceWorker(extension);
  await triggerToolbarAction(extension, source);

  const preview = await waitForPreview(extension);
  await waitForPreviewReady(preview);
  const newJobId = jobIdFromPreviewUrl(preview);
  expect(newJobId).not.toBeNull();
  expect(newJobId).not.toBe(interrupted.jobId);

  const store = await readStore(preview);
  const oldJob = store.jobs.find((job) => job.jobId === interrupted.jobId);
  expectFailedJob(oldJob, 'CANCELED');
  expect(store.jobs.find((job) => job.jobId === newJobId)).toMatchObject({
    state: 'ready',
    pixelDimensions: { width: 800, height: 3000 },
  });
  expect(store.jobs).toHaveLength(2);
  expect(store.blobs.map((blob) => blob.jobId)).toEqual([newJobId]);
  expect(previewPages(extension)).toHaveLength(1);
  expect(jobIdFromPreviewUrl(preview)).toBe(newJobId);

  const rows = sampleRows(LONG_VERTICAL);
  const samples = await samplePreviewImage(preview, rows);
  expect({ width: samples.width, height: samples.height }).toEqual({ width: 800, height: 3000 });
  expectSampleRows(samples, LONG_VERTICAL, rows);
  await expect.poll(() => readSourceState(source)).toEqual(restored);
});
