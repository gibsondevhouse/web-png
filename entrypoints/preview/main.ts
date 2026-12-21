import { getErrorDefinition } from '../../lib/capture/errors';
import { isJobId } from '../../lib/capture/types';
import { CaptureJobStore } from '../../lib/storage/jobs';

const statusPanel = document.getElementById('status-panel');
const statusTitle = document.getElementById('status-title');
const statusMessage = document.getElementById('status-message');
const statusRecovery = document.getElementById('status-recovery');
const previewFrame = document.getElementById('preview-frame');
const metaEl = document.getElementById('meta');
const saveButton = document.getElementById('save-png') as HTMLButtonElement | null;

let previewObjectUrl: string | null = null;

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function showError(title: string, message: string, recovery: string): void {
  if (statusPanel) {
    statusPanel.hidden = false;
    statusPanel.setAttribute('role', 'alert');
    statusPanel.classList.add('status-panel--error');
  }
  if (previewFrame) previewFrame.hidden = true;
  if (saveButton) saveButton.disabled = true;
  if (statusTitle) statusTitle.textContent = title;
  if (statusMessage) statusMessage.textContent = message;
  if (statusRecovery) statusRecovery.textContent = recovery;
}

function showReady(blob: Blob, width: number, height: number): void {
  if (previewObjectUrl !== null) URL.revokeObjectURL(previewObjectUrl);
  previewObjectUrl = URL.createObjectURL(blob);
  if (previewFrame) {
    let previewImage = document.getElementById('preview-image') as HTMLImageElement | null;
    if (previewImage === null) {
      previewImage = document.createElement('img');
      previewImage.id = 'preview-image';
      previewImage.className = 'preview-image';
      previewImage.alt = 'Full-page capture preview';
      previewFrame.replaceChildren(previewImage);
    }
    previewImage.src = previewObjectUrl;
    previewFrame.hidden = false;
  }
  if (statusPanel) statusPanel.hidden = true;
  if (metaEl) metaEl.textContent = `${width} × ${height} px • ${formatBytes(blob.size)}`;
  if (saveButton) saveButton.disabled = true;
}

async function initPreview(): Promise<void> {
  const store = new CaptureJobStore();
  window.addEventListener(
    'pagehide',
    () => {
      if (previewObjectUrl !== null) {
        URL.revokeObjectURL(previewObjectUrl);
        previewObjectUrl = null;
      }
      void store.close();
    },
    { once: true },
  );

  const jobId = new URLSearchParams(window.location.search).get('job');
  if (!isJobId(jobId)) {
    showError(
      'Capture unavailable',
      'This preview link does not contain a valid capture ID.',
      'Start a new capture from the toolbar or Alt+Shift+P.',
    );
    return;
  }

  try {
    const manifest = await store.getJob(jobId);
    if (manifest === null || manifest.expiresAt <= Date.now()) {
      showError(
        'Capture expired or missing',
        'This capture is no longer available in local storage.',
        'Return to the page and start a new capture.',
      );
      return;
    }

    if (manifest.state === 'failed') {
      const failure = manifest.failure ?? getErrorDefinition('ENCODE_FAILED');
      showError('Capture failed', failure.message, failure.recovery);
      return;
    }

    if (manifest.state === 'canceled') {
      const canceled = getErrorDefinition('CANCELED');
      showError('Capture canceled', canceled.message, canceled.recovery);
      return;
    }

    if (manifest.state !== 'ready') {
      showError(
        'Capture incomplete',
        'This capture did not finish before the preview opened.',
        'Return to the page and start a new capture.',
      );
      return;
    }

    const ready = await store.getReadyCapture(jobId);
    if (ready === null || ready.manifest.pixelDimensions === null) {
      showError(
        'Capture data missing',
        'The captured image could not be loaded from local storage.',
        'Start a new capture from the toolbar or Alt+Shift+P.',
      );
      return;
    }

    showReady(
      ready.blob,
      ready.manifest.pixelDimensions.width,
      ready.manifest.pixelDimensions.height,
    );
  } catch {
    const fallback = getErrorDefinition('STORAGE_FULL');
    showError('Could not load capture', fallback.message, fallback.recovery);
  }
}

void initPreview();
