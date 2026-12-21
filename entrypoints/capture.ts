import { defineUnlistedScript } from 'wxt/utils/define-unlisted-script';
import { browser } from 'wxt/browser';

import { CaptureJobError } from '../lib/capture/errors';
import { CaptureMessageGuard, parseCaptureMessage } from '../lib/capture/messages';
import {
  PageDriver,
  createDomPageDriverHost,
  type PageDriverResponse,
} from '../lib/capture/page-driver';

const INSTALL_KEY = '__webPngCaptureDriverV1';

interface InstalledDriver {
  reclaim(): void;
}

/**
 * Programmatically injected page driver. It measures the page, scrolls and
 * reports actual observed offsets, and restores the page on CLEANUP, cancel,
 * errors, or a bounded worker-disconnect fail-safe. A fresh injection reclaims
 * a stale driver left behind by a worker restart before installing itself.
 */
export default defineUnlistedScript(() => {
  const scope = globalThis as unknown as Record<string, unknown>;
  const existing = scope[INSTALL_KEY];
  if (typeof existing === 'object' && existing !== null && 'reclaim' in existing) {
    try {
      (existing as InstalledDriver).reclaim();
    } catch {
      // The stale driver may already be detached.
    }
  }

  let guard: CaptureMessageGuard | null = null;
  let installed: InstalledDriver | null = null;

  const listener = (
    raw: unknown,
    _sender: unknown,
    sendResponse: (response: PageDriverResponse) => void,
  ): boolean => {
    if (typeof raw !== 'object' || raw === null) return false;
    const type = (raw as { type?: unknown }).type;
    if (type !== 'MEASURE' && type !== 'SCROLL_AND_SETTLE' && type !== 'CLEANUP') return false;
    void handle(raw).then(sendResponse);
    return true;
  };

  function detach(): void {
    try {
      browser.runtime.onMessage.removeListener(listener as never);
    } catch {
      // The extension context may already be gone.
    }
    if (installed !== null && scope[INSTALL_KEY] === installed) delete scope[INSTALL_KEY];
  }

  const driver = new PageDriver(createDomPageDriverHost(), { onFailSafeCleanup: detach });
  installed = {
    reclaim(): void {
      driver.cleanup();
      detach();
    },
  };
  scope[INSTALL_KEY] = installed;

  async function handle(raw: unknown): Promise<PageDriverResponse> {
    if (guard === null) {
      const parsed = parseCaptureMessage(raw);
      if (!parsed.ok || parsed.message.type !== 'MEASURE') {
        return { ok: false, code: 'CANCELED' };
      }
      guard = new CaptureMessageGuard(parsed.message.jobId);
    }
    const accepted = guard.accept(raw);
    if (!accepted.ok) return { ok: false, code: 'CANCELED' };
    const message = accepted.message;
    try {
      switch (message.type) {
        case 'MEASURE':
          return { ok: true, measurements: driver.begin(message.jobId) };
        case 'SCROLL_AND_SETTLE':
          return {
            ok: true,
            scroll: await driver.scrollAndSettle(message.targetY, message.timeoutMs),
          };
        case 'CLEANUP':
          driver.cleanup();
          detach();
          return { ok: true, cleaned: true };
        default:
          return { ok: false, code: 'CANCELED' };
      }
    } catch (error) {
      if (error instanceof CaptureJobError) return { ok: false, code: error.code };
      return {
        ok: false,
        code: message.type === 'SCROLL_AND_SETTLE' ? 'UNSTABLE_LAYOUT' : 'UNSUPPORTED_PAGE',
      };
    }
  }

  browser.runtime.onMessage.addListener(listener as never);
});
