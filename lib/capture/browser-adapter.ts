import { browser } from 'wxt/browser';

import { CaptureJobError } from './errors';
import type { ActiveTab, CaptureBrowserAdapter, TabSnapshot } from './coordinator';
import type { CaptureMessage } from './messages';
import type { JobId } from './types';
import type { CompositorBitmap } from '../imaging/compositor';

/** Decode a base64 or percent-encoded data URL into a Blob without network access. */
export function dataUrlToBlob(dataUrl: string): Blob {
  const match = /^data:([^,]*?),(.*)$/s.exec(dataUrl);
  if (match === null) throw new Error('Capture is not a data URL');
  const header = match[1] ?? '';
  const payload = match[2] ?? '';
  const isBase64 = header.endsWith(';base64');
  const mimeType = (isBase64 ? header.slice(0, -';base64'.length) : header) || 'text/plain';
  if (!isBase64) return new Blob([decodeURIComponent(payload)], { type: mimeType });
  const binary = atob(payload);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return new Blob([bytes], { type: mimeType });
}

/** Real Chrome MV3 adapter: actionTab/scripting/tabs APIs plus worker-first decoding. */
export function createChromeCaptureBrowserAdapter(): CaptureBrowserAdapter {
  return {
    async getActiveTab(): Promise<ActiveTab | null> {
      const tabs = await browser.tabs.query({ active: true, lastFocusedWindow: true });
      const tab = tabs[0];
      if (
        tab === undefined ||
        tab.id === undefined ||
        tab.windowId === undefined ||
        typeof tab.url !== 'string' ||
        tab.url.length === 0
      ) {
        return null;
      }
      return { windowId: tab.windowId, tabId: tab.id, url: tab.url };
    },

    async injectDriver(tabId: number): Promise<{ documentId: string } | null> {
      try {
        const results = await browser.scripting.executeScript({
          target: { tabId },
          files: ['/capture.js'],
        });
        const documentId = results[0]?.documentId;
        return typeof documentId === 'string' && documentId.length > 0 ? { documentId } : null;
      } catch {
        return null;
      }
    },

    async probeDocument(tabId: number, documentId: string): Promise<boolean> {
      try {
        const results = await browser.scripting.executeScript({
          target: { tabId, documentIds: [documentId] },
          func: () => true,
        });
        return results.some((entry) => entry.documentId === documentId);
      } catch {
        return false;
      }
    },

    async sendDriverMessage(
      tabId: number,
      documentId: string,
      message: CaptureMessage,
    ): Promise<unknown> {
      return browser.tabs.sendMessage(tabId, message, { documentId });
    },

    async captureVisibleTab(windowId: number): Promise<string> {
      return browser.tabs.captureVisibleTab(windowId, { format: 'png' });
    },

    async decodeCapture(dataUrl: string): Promise<CompositorBitmap> {
      let bitmap: ImageBitmap;
      try {
        bitmap = await createImageBitmap(dataUrlToBlob(dataUrl));
      } catch (error) {
        throw new CaptureJobError('ENCODE_FAILED', { cause: error });
      }
      return bitmap;
    },

    async getTabSnapshot(tabId: number, windowId: number): Promise<TabSnapshot | null> {
      let tab: Browser.tabs.Tab;
      try {
        tab = await browser.tabs.get(tabId);
      } catch {
        return null;
      }
      let activeTabId: number | null = null;
      try {
        const activeTabs = await browser.tabs.query({ active: true, windowId });
        activeTabId = activeTabs[0]?.id ?? null;
      } catch {
        // Active-tab lookup can fail if the window closed; identity checks then fail closed.
      }
      let windowWidth: number | null = null;
      let windowHeight: number | null = null;
      try {
        const win = await browser.windows.get(windowId);
        windowWidth = win.width ?? null;
        windowHeight = win.height ?? null;
      } catch {
        // The window may have closed; identity checks fail closed on missing tabs.
      }
      return {
        tabId,
        windowId: tab.windowId,
        url: tab.url,
        status: tab.status ?? 'unknown',
        activeTabId,
        windowWidth,
        windowHeight,
      };
    },

    async openPreview(jobId: JobId): Promise<void> {
      const url = new URL('/preview.html', browser.runtime.getURL(''));
      url.searchParams.set('job', jobId);
      await browser.tabs.create({ url: url.toString() });
    },
  };
}
