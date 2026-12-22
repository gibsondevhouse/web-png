import { CaptureJobError, getErrorDefinition } from '../capture/errors';
import { isJobId, type JobManifest } from '../capture/types';

export const DEFAULT_REVOKE_DELAY_MS = 60_000;

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] as const;

export type PreviewState =
  | {
      kind: 'ready';
      manifest: JobManifest;
      blob: Blob;
      filename: string;
      dimensionsLabel: string;
      sizeLabel: string;
    }
  | {
      kind: 'error';
      title: string;
      message: string;
      recovery: string;
    };

export interface BlobDownloadEnv {
  createObjectURL(blob: Blob): string;
  revokeObjectURL(url: string): void;
  triggerAnchorDownload(url: string, filename: string): void;
  scheduleRevoke(callback: () => void, delayMs: number): () => void;
  onPageUnload(callback: () => void): () => void;
}

export interface BlobDownloadHandle {
  filename: string;
  url: string;
  revoke: () => void;
}

export function formatByteSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function buildPngFilename(manifest: JobManifest): string {
  let host = 'capture';
  try {
    const parsed = new URL(manifest.source.url);
    const cleaned = parsed.hostname
      .toLowerCase()
      .replace(/[^a-z0-9.-]+/g, '-')
      .replace(/^-+|-+$/g, '');
    if (cleaned.length > 0) host = cleaned.slice(0, 48);
  } catch {
    // Fallback to generic filename when URL cannot be parsed.
  }

  const date = new Date(manifest.createdAt);
  const pad = (value: number): string => String(value).padStart(2, '0');
  const stamp = [
    date.getUTCFullYear(),
    pad(date.getUTCMonth() + 1),
    pad(date.getUTCDate()),
    '-',
    pad(date.getUTCHours()),
    pad(date.getUTCMinutes()),
    pad(date.getUTCSeconds()),
  ].join('');
  return `web-png-${host}-${stamp}.png`;
}

export function resolvePreviewState(input: {
  jobId: string | null;
  manifest: JobManifest | null;
  blob: Blob | null;
  now?: number;
}): PreviewState {
  if (!isJobId(input.jobId)) {
    return {
      kind: 'error',
      title: 'Capture unavailable',
      message: 'This preview link does not contain a valid capture ID.',
      recovery: 'Start a new capture from the toolbar or Alt+Shift+P.',
    };
  }

  const now = input.now ?? Date.now();
  const manifest = input.manifest;
  if (manifest === null || manifest.expiresAt <= now) {
    return {
      kind: 'error',
      title: 'Capture expired or missing',
      message: 'This capture is no longer available in local storage.',
      recovery: 'Return to the page and start a new capture.',
    };
  }

  if (manifest.state === 'failed') {
    const failure = manifest.failure ?? getErrorDefinition('ENCODE_FAILED');
    return {
      kind: 'error',
      title: 'Capture failed',
      message: failure.message,
      recovery: failure.recovery,
    };
  }

  if (manifest.state === 'canceled') {
    const canceled = getErrorDefinition('CANCELED');
    return {
      kind: 'error',
      title: 'Capture canceled',
      message: canceled.message,
      recovery: canceled.recovery,
    };
  }

  if (manifest.state !== 'ready') {
    return {
      kind: 'error',
      title: 'Capture incomplete',
      message: 'This capture did not finish before the preview opened.',
      recovery: 'Return to the page and start a new capture.',
    };
  }

  const part = manifest.parts[0];
  if (
    manifest.pixelDimensions === null ||
    part === undefined ||
    input.blob === null ||
    input.blob.size <= 0 ||
    input.blob.size !== part.byteSize
  ) {
    return {
      kind: 'error',
      title: 'Capture data missing',
      message: 'The captured image could not be loaded from local storage.',
      recovery: 'Start a new capture from the toolbar or Alt+Shift+P.',
    };
  }

  return {
    kind: 'ready',
    manifest,
    blob: input.blob,
    filename: buildPngFilename(manifest),
    dimensionsLabel: `${manifest.pixelDimensions.width} × ${manifest.pixelDimensions.height} px`,
    sizeLabel: formatByteSize(input.blob.size),
  };
}

function defaultBrowserEnv(): BlobDownloadEnv {
  return {
    createObjectURL: (blob) => URL.createObjectURL(blob),
    revokeObjectURL: (url) => URL.revokeObjectURL(url),
    triggerAnchorDownload: (url, filename) => {
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = filename;
      anchor.rel = 'noopener';
      anchor.style.display = 'none';
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
    },
    scheduleRevoke: (callback, delayMs) => {
      const timer = setTimeout(callback, delayMs);
      return () => clearTimeout(timer);
    },
    onPageUnload: (callback) => {
      window.addEventListener('pagehide', callback, { once: true });
      return () => window.removeEventListener('pagehide', callback);
    },
  };
}

async function hasValidPngSignature(blob: Blob): Promise<boolean> {
  if (blob.size < PNG_SIGNATURE.length) return false;
  const header = new Uint8Array(await blob.slice(0, PNG_SIGNATURE.length).arrayBuffer());
  return PNG_SIGNATURE.every((byte, index) => header[index] === byte);
}

export async function downloadPngBlob(
  manifest: JobManifest,
  blob: Blob | null | undefined,
  overrides: Partial<BlobDownloadEnv> = {},
): Promise<BlobDownloadHandle> {
  const part = manifest.parts[0];
  if (
    manifest.state !== 'ready' ||
    part === undefined ||
    !blob ||
    blob.size <= 0 ||
    blob.size !== part.byteSize ||
    !(await hasValidPngSignature(blob))
  ) {
    throw new CaptureJobError('SAVE_FAILED');
  }

  const env: BlobDownloadEnv = { ...defaultBrowserEnv(), ...overrides };
  const filename = buildPngFilename(manifest);
  const url = env.createObjectURL(blob);

  let revoked = false;
  let cancelSchedule: () => void = () => {};
  let cancelUnload: () => void = () => {};

  const revoke = (): void => {
    if (revoked) return;
    revoked = true;
    cancelSchedule();
    cancelUnload();
    env.revokeObjectURL(url);
  };

  try {
    env.triggerAnchorDownload(url, filename);
  } catch (error) {
    revoke();
    throw new CaptureJobError('SAVE_FAILED', { cause: error });
  }

  cancelSchedule = env.scheduleRevoke(revoke, DEFAULT_REVOKE_DELAY_MS);
  cancelUnload = env.onPageUnload(revoke);
  return { filename, url, revoke };
}
