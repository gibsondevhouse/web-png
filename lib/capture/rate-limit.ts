/** Chrome allows at most 2 captureVisibleTab calls per second. */
export const CAPTURE_CALLS_PER_SECOND = 2;
export const CAPTURE_MIN_INTERVAL_MS = Math.ceil(1000 / CAPTURE_CALLS_PER_SECOND);
/** Extra margin so the browser quota window never sees two calls closer than 500 ms. */
export const CAPTURE_SAFETY_MARGIN_MS = 50;
export const CAPTURE_SPACING_MS = CAPTURE_MIN_INTERVAL_MS + CAPTURE_SAFETY_MARGIN_MS;

export interface Clock {
  now(): number;
  sleep(ms: number): Promise<void>;
}

export const systemClock: Clock = {
  now: () => Date.now(),
  sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
};

/** Extension-wide spacing gate shared by every capture job in the service worker. */
export class CaptureThrottle {
  readonly #clock: Clock;
  readonly #spacingMs: number;
  #nextAllowedAt = 0;

  constructor(clock: Clock = systemClock, spacingMs: number = CAPTURE_SPACING_MS) {
    if (!Number.isFinite(spacingMs) || spacingMs < CAPTURE_MIN_INTERVAL_MS) {
      throw new RangeError(`spacingMs must be at least ${CAPTURE_MIN_INTERVAL_MS}`);
    }
    this.#clock = clock;
    this.#spacingMs = spacingMs;
  }

  /** Wait until the next capture call is allowed, then reserve that slot. */
  async waitForTurn(): Promise<void> {
    const waitMs = this.#nextAllowedAt - this.#clock.now();
    if (waitMs > 0) await this.#clock.sleep(waitMs);
    this.#nextAllowedAt = this.#clock.now() + this.#spacingMs;
  }

  /** Extend spacing from the actual capture call so settle time cannot shrink it. */
  markCaptured(): void {
    this.#nextAllowedAt = Math.max(this.#nextAllowedAt, this.#clock.now() + this.#spacingMs);
  }
}
