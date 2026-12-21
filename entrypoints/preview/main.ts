import { getErrorDefinition } from '../../lib/capture/errors';
import { isJobId } from '../../lib/capture/types';
import { downloadPngBlob, resolvePreviewState } from '../../lib/export/blob-download';
import { CaptureJobStore } from '../../lib/storage/jobs';

const statusPanel = document.getElementById('status-panel');
const statusTitle = document.getElementById('status-title');
const statusMessage = document.getElementById('status-message');
const statusRecovery = document.getElementById('status-recovery');
const previewFrame = document.getElementById('preview-frame');
const metaEl = document.getElementById('meta');
const saveButton = document.getElementById('save-png') as HTMLButtonElement | null;

let previewObjectUrl: string | null = null;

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

function showReady(blob: Blob, summary: string): void {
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
  if (metaEl) metaEl.textContent = summary;
  if (saveButton) saveButton.disabled = false;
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
  try {
    const manifest = isJobId(jobId) ? await store.getJob(jobId) : null;
    const ready =
      isJobId(jobId) && manifest?.state === 'ready' ? await store.getReadyCapture(jobId) : null;

    const state = resolvePreviewState({
      jobId,
      manifest: ready?.manifest ?? manifest,
      blob: ready?.blob ?? null,
    });

    if (state.kind === 'error') {
      showError(state.title, state.message, state.recovery);
      return;
    }

    const baseSummary = `${state.dimensionsLabel} • ${state.sizeLabel}`;
    showReady(state.blob, baseSummary);

    saveButton?.addEventListener('click', () => {
      void (async () => {
        try {
          const handle = await downloadPngBlob(state.manifest, state.blob);
          if (metaEl) metaEl.textContent = `${baseSummary} • Saved ${handle.filename}`;
        } catch {
          const saveError = getErrorDefinition('SAVE_FAILED');
          showError('Could not save PNG', saveError.message, saveError.recovery);
        }
      })();
    });
  } catch {
    const fallback = getErrorDefinition('STORAGE_FULL');
    showError('Could not load capture', fallback.message, fallback.recovery);
  }
}

void initPreview();
