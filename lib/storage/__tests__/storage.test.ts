import { IDBFactory as FakeIDBFactory, IDBObjectStore as FakeIDBObjectStore } from 'fake-indexeddb';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { CaptureJobError } from '../../capture/errors';
import { JOB_SCHEMA_VERSION } from '../../capture/types';
import { cleanupOrphanedJobs } from '../cleanup';
import { CAPTURE_DB_NAME, isQuotaExceededError, requestToPromise } from '../db';
import { CaptureJobStore, ORPHAN_JOB_TTL_MS, READY_JOB_TTL_MS } from '../jobs';

const NOW = 1_700_000_000_000;
const SOURCE = {
  windowId: 1,
  tabId: 2,
  documentId: 'doc-1',
  url: 'https://example.test/page',
};
const EXTENT = {
  scrollX: 0,
  scrollY: 0,
  width: 800,
  height: 1200,
  viewportWidth: 800,
  viewportHeight: 600,
  devicePixelRatio: 1,
};

const stores: CaptureJobStore[] = [];

function createStore(): { store: CaptureJobStore; factory: IDBFactory } {
  const factory = new FakeIDBFactory() as unknown as IDBFactory;
  const store = new CaptureJobStore(factory);
  stores.push(store);
  return { store, factory };
}

function pngBlob(text = 'fake-png-bytes'): Blob {
  return new Blob([text], { type: 'image/png' });
}

async function seedJob(
  store: CaptureJobStore,
  jobId: string,
  now: number,
  state: 'preparing' | 'capturing' | 'composing',
): Promise<void> {
  await store.createJob({ jobId, source: SOURCE, now });
  if (state === 'preparing') return;
  await store.updateJobDetails(
    jobId,
    { extent: EXTENT, pixelDimensions: { width: 800, height: 1200 } },
    now,
  );
  await store.transitionJob(jobId, 'capturing', now);
  if (state === 'capturing') return;
  await store.transitionJob(jobId, 'composing', now);
}

async function countBlobs(factory: IDBFactory): Promise<number> {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = factory.open(CAPTURE_DB_NAME);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  const count = await requestToPromise(
    db.transaction('blobs', 'readonly').objectStore('blobs').count(),
  );
  db.close();
  return count;
}

afterEach(async () => {
  vi.restoreAllMocks();
  for (const store of stores.splice(0)) await store.close();
});

describe('IndexedDB job and blob persistence', () => {
  it('creates a preparing manifest and updates measured details', async () => {
    const { store } = createStore();
    const created = await store.createJob({ jobId: 'job-0001-abcd', source: SOURCE, now: NOW });
    expect(created).toMatchObject({
      schemaVersion: JOB_SCHEMA_VERSION,
      jobId: 'job-0001-abcd',
      state: 'preparing',
      extent: null,
      pixelDimensions: null,
      parts: [],
      warnings: [],
      createdAt: NOW,
      heartbeatAt: NOW,
      expiresAt: NOW + ORPHAN_JOB_TTL_MS,
    });
    expect(await store.getJob('job-0001-abcd')).toEqual(created);

    const updated = await store.updateJobDetails(
      'job-0001-abcd',
      { extent: EXTENT, pixelDimensions: { width: 800, height: 1200 }, warnings: ['sample'] },
      NOW + 5_000,
    );
    expect(updated).toMatchObject({
      extent: EXTENT,
      pixelDimensions: { width: 800, height: 1200 },
      warnings: ['sample'],
      updatedAt: NOW + 5_000,
      heartbeatAt: NOW + 5_000,
      expiresAt: NOW + 5_000 + ORPHAN_JOB_TTL_MS,
    });
    expect(await store.getJob('job-0001-abcd')).toEqual(updated);
    expect(await store.getJob('short')).toBeNull();
    expect(await store.getJob('missing-job-1')).toBeNull();
  });

  it('enforces legal state transitions and idempotent terminal failure or cancel', async () => {
    const { store } = createStore();
    await seedJob(store, 'job-0002-abcd', NOW, 'preparing');
    await expect(store.transitionJob('job-0002-abcd', 'composing', NOW)).rejects.toThrow(
      /Illegal job state transition/,
    );
    await store.transitionJob('job-0002-abcd', 'capturing', NOW + 1);
    await expect(store.transitionJob('job-0002-abcd', 'failed', NOW + 2)).rejects.toThrow(
      /require a failure/,
    );
    const composing = await store.transitionJob('job-0002-abcd', 'composing', NOW + 3);
    expect(composing.state).toBe('composing');
    const failed = await store.failJob('job-0002-abcd', 'UNSTABLE_LAYOUT', NOW + 4);
    expect(failed).toMatchObject({
      state: 'failed',
      failure: { code: 'UNSTABLE_LAYOUT' },
      expiresAt: NOW + 4 + ORPHAN_JOB_TTL_MS,
    });
    expect(failed?.failure?.recovery.length).toBeGreaterThan(0);
    const again = await store.failJob('job-0002-abcd', 'STORAGE_FULL', NOW + 5);
    expect(again?.failure?.code).toBe('UNSTABLE_LAYOUT');
    await expect(store.updateJobDetails('job-0002-abcd', {}, NOW + 6)).rejects.toThrow(
      /terminal job/,
    );

    await seedJob(store, 'job-0003-abcd', NOW, 'capturing');
    const canceled = await store.cancelJob('job-0003-abcd', NOW + 10);
    expect(canceled?.state).toBe('canceled');
    expect(canceled?.failure).toBeUndefined();
    expect((await store.cancelJob('job-0003-abcd', NOW + 11))?.state).toBe('canceled');
    expect(await store.failJob('missing-job-2', 'CANCELED', NOW)).toBeNull();
  });

  it('commits blob and ready manifest together and rejects non-ready reads', async () => {
    const { store } = createStore();
    await seedJob(store, 'job-0004-abcd', NOW, 'composing');
    expect(await store.getReadyCapture('job-0004-abcd')).toBeNull();

    const blob = pngBlob('png-payload');
    const ready = await store.commitReadyJob('job-0004-abcd', {
      blob,
      blobKey: 'job-0004-abcd:0',
      now: NOW + 1_000,
    });
    expect(ready).toMatchObject({
      state: 'ready',
      parts: [
        {
          index: 0,
          bounds: { x: 0, y: 0, width: 800, height: 1200 },
          mimeType: 'image/png',
          byteSize: blob.size,
          blobKey: 'job-0004-abcd:0',
        },
      ],
      updatedAt: NOW + 1_000,
      heartbeatAt: NOW + 1_000,
      expiresAt: NOW + 1_000 + READY_JOB_TTL_MS,
    });
    const capture = await store.getReadyCapture('job-0004-abcd');
    expect(capture?.manifest).toEqual(ready);
    expect(await capture?.blob.text()).toBe('png-payload');
    expect(await store.getReadyCapture('job-0000-missing')).toBeNull();

    await seedJob(store, 'job-0005-abcd', NOW, 'preparing');
    await expect(
      store.commitReadyJob('job-0005-abcd', { blob, blobKey: 'job-0005-abcd:0', now: NOW }),
    ).rejects.toThrow(/must be composing/);

    await seedJob(store, 'job-0006-abcd', NOW, 'composing');
    await expect(
      store.commitReadyJob('job-0006-abcd', {
        blob: new Blob([], { type: 'image/png' }),
        blobKey: 'job-0006-abcd:0',
        now: NOW,
      }),
    ).rejects.toThrow(CaptureJobError);
  });

  it('maps quota failures to STORAGE_FULL and rolls back the ready commit atomically', async () => {
    const { store, factory } = createStore();
    await seedJob(store, 'job-0007-abcd', NOW, 'composing');
    const originalPut = FakeIDBObjectStore.prototype.put;
    let putCalls = 0;
    vi.spyOn(FakeIDBObjectStore.prototype, 'put').mockImplementation(function (
      this: IDBObjectStore,
      value: unknown,
      key?: IDBValidKey,
    ) {
      putCalls += 1;
      if (putCalls === 2) throw new DOMException('Quota exceeded', 'QuotaExceededError');
      return originalPut.call(this, value as never, key);
    });

    const error: unknown = await store
      .commitReadyJob('job-0007-abcd', {
        blob: pngBlob('will-roll-back'),
        blobKey: 'job-0007-abcd:0',
        now: NOW + 1,
      })
      .catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(CaptureJobError);
    expect((error as CaptureJobError).code).toBe('STORAGE_FULL');
    expect((error as CaptureJobError).recovery).toContain('old captures');

    vi.restoreAllMocks();
    expect((await store.getJob('job-0007-abcd'))?.state).toBe('composing');
    expect(await store.getReadyCapture('job-0007-abcd')).toBeNull();
    expect(await countBlobs(factory)).toBe(0);

    expect(isQuotaExceededError(new DOMException('full', 'QuotaExceededError'))).toBe(true);
    expect(isQuotaExceededError({ code: 22 })).toBe(true);
    expect(isQuotaExceededError(new Error('other'))).toBe(false);
    expect(isQuotaExceededError(null)).toBe(false);
  });

  it('deletes a manifest together with all of its blobs', async () => {
    const { store, factory } = createStore();
    await seedJob(store, 'job-0008-abcd', NOW, 'composing');
    await store.commitReadyJob('job-0008-abcd', {
      blob: pngBlob(),
      blobKey: 'job-0008-abcd:0',
      now: NOW,
    });
    expect(await countBlobs(factory)).toBe(1);
    await store.deleteJob('job-0008-abcd');
    expect(await store.getJob('job-0008-abcd')).toBeNull();
    expect(await store.getReadyCapture('job-0008-abcd')).toBeNull();
    expect(await countBlobs(factory)).toBe(0);
    expect(await store.listJobs()).toEqual([]);
  });
});

describe('temporary expiry and orphan cleanup', () => {
  it('expires ready and terminal jobs, deletes stale orphans, and reconciles interrupted jobs on startup', async () => {
    const { store, factory } = createStore();
    const readyExpired = 'job-1001-abcd';
    const readyFresh = 'job-1002-abcd';
    const failedFresh = 'job-1003-abcd';
    const failedExpired = 'job-1004-abcd';
    const interruptedFresh = 'job-1005-abcd';
    const interruptedStale = 'job-1006-abcd';
    const activeOld = 'job-1007-abcd';

    await seedJob(store, readyExpired, NOW - READY_JOB_TTL_MS - 5_000, 'composing');
    await store.commitReadyJob(readyExpired, {
      blob: pngBlob('expired'),
      blobKey: `${readyExpired}:0`,
      now: NOW - READY_JOB_TTL_MS - 1_000,
    });
    await seedJob(store, readyFresh, NOW - 5_000, 'composing');
    await store.commitReadyJob(readyFresh, {
      blob: pngBlob('fresh'),
      blobKey: `${readyFresh}:0`,
      now: NOW - 1_000,
    });
    await seedJob(store, failedFresh, NOW - 5_000, 'capturing');
    await store.failJob(failedFresh, 'TAB_CHANGED', NOW - 1_000);
    await seedJob(store, failedExpired, NOW - ORPHAN_JOB_TTL_MS - 5_000, 'capturing');
    await store.failJob(failedExpired, 'TAB_CHANGED', NOW - ORPHAN_JOB_TTL_MS - 1_000);
    await store.createJob({ jobId: interruptedFresh, source: SOURCE, now: NOW - 1_000 });
    await store.createJob({
      jobId: interruptedStale,
      source: SOURCE,
      now: NOW - ORPHAN_JOB_TTL_MS - 1_000,
    });
    await store.createJob({
      jobId: activeOld,
      source: SOURCE,
      now: NOW - 5 * ORPHAN_JOB_TTL_MS,
    });

    const summary = await cleanupOrphanedJobs(store, NOW, activeOld, { startup: true });
    expect(summary).toEqual({ expired: 2, orphansDeleted: 1, reconciled: 1, kept: 3 });
    expect(await store.getJob(readyExpired)).toBeNull();
    expect(await store.getJob(failedExpired)).toBeNull();
    expect(await store.getJob(interruptedStale)).toBeNull();
    expect(await store.getReadyCapture(readyExpired)).toBeNull();
    expect(await store.getJob(readyFresh)).not.toBeNull();
    expect((await store.getReadyCapture(readyFresh))?.blob.size).toBeGreaterThan(0);
    expect((await store.getJob(failedFresh))?.state).toBe('failed');

    const reconciled = await store.getJob(interruptedFresh);
    expect(reconciled).toMatchObject({
      state: 'failed',
      failure: { code: 'CANCELED' },
      heartbeatAt: NOW,
      expiresAt: NOW + ORPHAN_JOB_TTL_MS,
    });
    expect(reconciled?.failure?.recovery).toBe('Start a new capture when you are ready.');
    expect((await store.getJob(activeOld))?.state).toBe('preparing');
    expect((await store.listJobs()).map((job) => job.jobId).sort()).toEqual(
      [readyFresh, failedFresh, interruptedFresh, activeOld].sort(),
    );
    expect(await countBlobs(factory)).toBe(1);
  });

  it('keeps fresh active jobs on a periodic sweep and deletes stale non-ready orphans', async () => {
    const { store } = createStore();
    const fresh = 'job-2001-abcd';
    const stale = 'job-2002-abcd';
    const active = 'job-2003-abcd';
    await seedJob(store, fresh, NOW - 1_000, 'capturing');
    await seedJob(store, stale, NOW - ORPHAN_JOB_TTL_MS - 1_000, 'capturing');
    await store.createJob({ jobId: active, source: SOURCE, now: NOW - ORPHAN_JOB_TTL_MS - 1_000 });

    const summary = await cleanupOrphanedJobs(store, NOW, active);
    expect(summary).toEqual({ expired: 0, orphansDeleted: 1, reconciled: 0, kept: 2 });
    expect((await store.getJob(fresh))?.state).toBe('capturing');
    expect((await store.getJob(stale)) ?? null).toBeNull();
    expect((await store.getJob(active))?.state).toBe('preparing');
  });
});
