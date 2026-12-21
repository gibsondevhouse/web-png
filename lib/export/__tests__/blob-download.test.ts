import { describe, expect, it, vi } from 'vitest';

import { CaptureJobError, ERROR_DEFINITIONS } from '../../capture/errors';
import { JOB_SCHEMA_VERSION, MIME_PNG, type JobManifest } from '../../capture/types';
import {
  DEFAULT_REVOKE_DELAY_MS,
  downloadPngBlob,
  resolvePreviewState,
  type BlobDownloadEnv,
} from '../blob-download';

const PNG_BYTES = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);

function makePngBlob(bytes: Uint8Array = PNG_BYTES): Blob {
  return new Blob([new Uint8Array(bytes)], { type: MIME_PNG });
}

function makeManifest(overrides: Partial<JobManifest> = {}): JobManifest {
  const createdAt = Date.UTC(2026, 11, 21, 13, 30, 0);
  return {
    schemaVersion: JOB_SCHEMA_VERSION,
    jobId: 'job_12345678',
    source: {
      windowId: 1,
      tabId: 10,
      documentId: 'doc-1',
      url: 'https://Example.com/long/page?token=secret-token',
    },
    createdAt,
    updatedAt: createdAt,
    heartbeatAt: createdAt,
    expiresAt: createdAt + 60_000,
    state: 'ready',
    extent: {
      scrollX: 0,
      scrollY: 0,
      width: 800,
      height: 3000,
      viewportWidth: 800,
      viewportHeight: 600,
      devicePixelRatio: 1,
    },
    pixelDimensions: { width: 800, height: 3000 },
    warnings: [],
    parts: [
      {
        index: 0,
        bounds: { x: 0, y: 0, width: 800, height: 3000 },
        mimeType: MIME_PNG,
        byteSize: PNG_BYTES.byteLength,
        blobKey: 'job_12345678:part:0',
      },
    ],
    ...overrides,
  };
}

function makeMockEnv() {
  let scheduledCallback: (() => void) | null = null;
  let unloadCallback: (() => void) | null = null;
  const cancelSchedule = vi.fn();
  const cancelUnload = vi.fn();

  const env: BlobDownloadEnv = {
    createObjectURL: vi.fn(() => 'blob:chrome-extension://test/capture-1'),
    revokeObjectURL: vi.fn(),
    triggerAnchorDownload: vi.fn(),
    scheduleRevoke: vi.fn((callback) => {
      scheduledCallback = callback;
      return cancelSchedule;
    }),
    onPageUnload: vi.fn((callback) => {
      unloadCallback = callback;
      return cancelUnload;
    }),
  };

  return {
    env,
    cancelSchedule,
    cancelUnload,
    runScheduled: () => scheduledCallback?.(),
    runUnload: () => unloadCallback?.(),
  };
}

describe('resolvePreviewState', () => {
  it('resolves ready captures with sanitized hostname filename and no query string', () => {
    const manifest = makeManifest();
    const state = resolvePreviewState({
      jobId: manifest.jobId,
      manifest,
      blob: makePngBlob(),
      now: manifest.createdAt + 1_000,
    });

    expect(state.kind).toBe('ready');
    if (state.kind !== 'ready') throw new Error('expected ready');
    expect(state.dimensionsLabel).toBe('800 × 3000 px');
    expect(state.sizeLabel).toBe(`${PNG_BYTES.byteLength} B`);
    expect(state.filename).toBe('web-png-example.com-20261221-133000.png');
    expect(state.filename).not.toContain('secret-token');
  });

  it('fails closed for invalid jobId, missing, expired, incomplete, or blob-mismatched jobs', () => {
    const manifest = makeManifest();
    const badId = resolvePreviewState({ jobId: 'bad', manifest, blob: makePngBlob() });
    const missing = resolvePreviewState({ jobId: manifest.jobId, manifest: null, blob: null });
    const expired = resolvePreviewState({
      jobId: manifest.jobId,
      manifest,
      blob: makePngBlob(),
      now: manifest.expiresAt,
    });
    const incomplete = resolvePreviewState({
      jobId: manifest.jobId,
      manifest: makeManifest({ state: 'capturing', parts: [] }),
      blob: null,
      now: manifest.createdAt + 1_000,
    });
    const missingBlob = resolvePreviewState({
      jobId: manifest.jobId,
      manifest,
      blob: null,
      now: manifest.createdAt + 1_000,
    });
    const wrongSize = resolvePreviewState({
      jobId: manifest.jobId,
      manifest,
      blob: makePngBlob(new Uint8Array([0x89, 0x50])),
      now: manifest.createdAt + 1_000,
    });

    for (const state of [badId, missing, expired, incomplete, missingBlob, wrongSize]) {
      expect(state.kind).toBe('error');
      if (state.kind === 'error') expect(state.recovery.length).toBeGreaterThan(0);
    }
  });

  it('surfaces canonical failure and canceled messages with recovery suggestions', () => {
    const failed = resolvePreviewState({
      jobId: 'job_12345678',
      manifest: makeManifest({
        state: 'failed',
        parts: [],
        failure: ERROR_DEFINITIONS.PAGE_TOO_LARGE,
      }),
      blob: null,
      now: Date.UTC(2026, 11, 21, 13, 30, 1),
    });
    expect(failed).toMatchObject({
      kind: 'error',
      message: ERROR_DEFINITIONS.PAGE_TOO_LARGE.message,
      recovery: ERROR_DEFINITIONS.PAGE_TOO_LARGE.recovery,
    });

    const canceled = resolvePreviewState({
      jobId: 'job_12345678',
      manifest: makeManifest({ state: 'canceled', parts: [] }),
      blob: null,
      now: Date.UTC(2026, 11, 21, 13, 30, 1),
    });
    expect(canceled).toMatchObject({
      kind: 'error',
      message: ERROR_DEFINITIONS.CANCELED.message,
      recovery: ERROR_DEFINITIONS.CANCELED.recovery,
    });
  });
});

describe('downloadPngBlob', () => {
  it('triggers anchor download and defers idempotent revocation', async () => {
    const manifest = makeManifest();
    const mock = makeMockEnv();

    const handle = await downloadPngBlob(manifest, makePngBlob(), mock.env);
    expect(handle.filename).toBe('web-png-example.com-20261221-133000.png');
    expect(mock.env.triggerAnchorDownload).toHaveBeenCalledWith(
      'blob:chrome-extension://test/capture-1',
      handle.filename,
    );
    expect(mock.env.revokeObjectURL).not.toHaveBeenCalled();
    expect(mock.env.scheduleRevoke).toHaveBeenCalledWith(
      expect.any(Function),
      DEFAULT_REVOKE_DELAY_MS,
    );

    mock.runScheduled();
    mock.runUnload();
    expect(mock.env.revokeObjectURL).toHaveBeenCalledTimes(1);
    expect(mock.cancelUnload).toHaveBeenCalledTimes(1);
  });

  it('revokes once on page unload before timer and cancels scheduled timer', async () => {
    const manifest = makeManifest();
    const mock = makeMockEnv();

    await downloadPngBlob(manifest, makePngBlob(), mock.env);
    mock.runUnload();
    expect(mock.env.revokeObjectURL).toHaveBeenCalledTimes(1);
    expect(mock.cancelSchedule).toHaveBeenCalledTimes(1);
  });

  it('fails closed with SAVE_FAILED on invalid inputs or click failure', async () => {
    const manifest = makeManifest();
    const mock = makeMockEnv();

    await expect(
      downloadPngBlob(makeManifest({ state: 'failed', parts: [] }), makePngBlob(), mock.env),
    ).rejects.toThrow(CaptureJobError);
    await expect(downloadPngBlob(manifest, null, mock.env)).rejects.toMatchObject({
      code: 'SAVE_FAILED',
    });
    await expect(
      downloadPngBlob(manifest, makePngBlob(new Uint8Array(PNG_BYTES.byteLength)), mock.env),
    ).rejects.toMatchObject({ code: 'SAVE_FAILED' });

    mock.env.triggerAnchorDownload = vi.fn(() => {
      throw new Error('click blocked');
    });
    await expect(downloadPngBlob(manifest, makePngBlob(), mock.env)).rejects.toMatchObject({
      code: 'SAVE_FAILED',
    });
    expect(mock.env.revokeObjectURL).toHaveBeenCalledTimes(1);
  });
});
