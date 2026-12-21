import { describe, expect, it } from 'vitest';

import {
  CaptureJobError,
  ERROR_CODES,
  ERROR_DEFINITIONS,
  getErrorDefinition,
  isErrorCode,
  isJobFailure,
  toJobFailure,
  type ErrorCode,
} from '../errors';
import {
  CaptureMessageGuard,
  MESSAGE_TIMEOUT_MS,
  MESSAGE_TYPES,
  bindCaptureMessage,
  isCaptureMessage,
  parseCaptureMessage,
} from '../messages';
import {
  JOB_STATE_TRANSITIONS,
  JobStateMachine,
  canTransitionJobState,
  isTerminalJobState,
  transitionJobState,
} from '../state-machine';
import {
  JOB_SCHEMA_VERSION,
  JOB_STATES,
  isCaptureExtent,
  isJobId,
  isJobManifest,
  isJobState,
  isPartDescriptor,
  validateJobManifest,
  type JobManifest,
  type JobState,
} from '../types';

const JOB_ID = 'job-0001-abcd';
const NOW = 1_700_000_000_000;

function validManifest(overrides: Partial<JobManifest> = {}): JobManifest {
  return {
    schemaVersion: JOB_SCHEMA_VERSION,
    jobId: JOB_ID,
    source: {
      windowId: 1,
      tabId: 7,
      documentId: 'document-1',
      url: 'https://example.test/page',
    },
    createdAt: NOW,
    updatedAt: NOW,
    heartbeatAt: NOW,
    expiresAt: NOW + 600_000,
    state: 'preparing',
    extent: null,
    pixelDimensions: null,
    warnings: [],
    parts: [],
    ...overrides,
  };
}

const SIGNALS = Object.keys(ERROR_DEFINITIONS) as ErrorCode[];

describe('error contracts', () => {
  it('defines exactly the ten user-facing error codes with one recovery suggestion each', () => {
    expect([...ERROR_CODES]).toEqual([
      'UNSUPPORTED_PAGE',
      'TAB_CHANGED',
      'PAGE_CHANGED',
      'CAPTURE_RATE_LIMIT',
      'PAGE_TOO_LARGE',
      'UNSTABLE_LAYOUT',
      'STORAGE_FULL',
      'ENCODE_FAILED',
      'SAVE_FAILED',
      'CANCELED',
    ]);
    expect(SIGNALS).toEqual([...ERROR_CODES]);
    for (const code of ERROR_CODES) {
      const definition = ERROR_DEFINITIONS[code];
      expect(definition.code).toBe(code);
      expect(definition.message.trim().length).toBeGreaterThan(0);
      expect(definition.recovery.trim().length).toBeGreaterThan(0);
      expect(definition.recovery.endsWith('.')).toBe(true);
      expect(toJobFailure(code)).toEqual({
        code,
        message: definition.message,
        recovery: definition.recovery,
      });
    }
  });

  it('validates error codes and failure payloads', () => {
    expect(isErrorCode('STORAGE_FULL')).toBe(true);
    expect(isErrorCode('TIMEOUT')).toBe(false);
    expect(isErrorCode(42)).toBe(false);
    expect(isJobFailure(toJobFailure('SAVE_FAILED'))).toBe(true);
    expect(isJobFailure({ ...toJobFailure('SAVE_FAILED'), recovery: 'Something else.' })).toBe(
      false,
    );
    expect(isJobFailure({ code: 'NOPE', message: 'x', recovery: 'y.' })).toBe(false);
  });

  it('wraps failures as errors with code, message, recovery, and failure payload', () => {
    const cause = new Error('decode failed');
    const error = new CaptureJobError('ENCODE_FAILED', { cause });
    expect(error).toBeInstanceOf(Error);
    expect(error.name).toBe('CaptureJobError');
    expect(error.code).toBe('ENCODE_FAILED');
    expect(error.message).toBe(getErrorDefinition('ENCODE_FAILED').message);
    expect(error.recovery).toBe(getErrorDefinition('ENCODE_FAILED').recovery);
    expect(error.cause).toBe(cause);
    expect(error.toFailure()).toEqual(toJobFailure('ENCODE_FAILED'));
  });
});

describe('job states', () => {
  const ALLOWED: ReadonlyArray<readonly [JobState, JobState]> = [
    ['preparing', 'capturing'],
    ['capturing', 'composing'],
    ['composing', 'ready'],
  ];

  it('exposes exactly the six job states', () => {
    expect([...JOB_STATES]).toEqual([
      'preparing',
      'capturing',
      'composing',
      'ready',
      'failed',
      'canceled',
    ]);
    expect(isJobState('capturing')).toBe(true);
    expect(isJobState('done')).toBe(false);
    expect(isTerminalJobState('ready')).toBe(true);
    expect(isTerminalJobState('failed')).toBe(true);
    expect(isTerminalJobState('canceled')).toBe(true);
    expect(isTerminalJobState('composing')).toBe(false);
  });

  it('allows only forward progress and terminal failure or cancel from active states', () => {
    for (const from of JOB_STATES) {
      const active = from === 'preparing' || from === 'capturing' || from === 'composing';
      for (const to of JOB_STATES) {
        const expected =
          ALLOWED.some(([a, b]) => a === from && b === to) ||
          (active && (to === 'failed' || to === 'canceled'));
        expect(canTransitionJobState(from, to), `${from} -> ${to}`).toBe(expected);
        expect(JOB_STATE_TRANSITIONS[from].includes(to)).toBe(expected);
        const result = transitionJobState(from, to);
        if (expected) {
          expect(result).toEqual({ ok: true, from, state: to });
        } else {
          expect(result.ok).toBe(false);
          if (!result.ok) {
            expect(result.reason).toBe(
              isTerminalJobState(from) ? 'terminal_state' : 'illegal_transition',
            );
          }
        }
      }
    }
  });

  it('tracks state through JobStateMachine and refuses illegal moves', () => {
    const machine = new JobStateMachine();
    expect(machine.state).toBe('preparing');
    expect(machine.transitionTo('composing').ok).toBe(false);
    expect(machine.state).toBe('preparing');
    expect(machine.transitionTo('capturing').ok).toBe(true);
    expect(machine.transitionTo('composing').ok).toBe(true);
    expect(machine.transitionTo('ready').ok).toBe(true);
    expect(machine.state).toBe('ready');
    expect(machine.canTransitionTo('failed')).toBe(false);
    const terminal = machine.transitionTo('canceled');
    expect(terminal.ok).toBe(false);
    if (!terminal.ok) expect(terminal.reason).toBe('terminal_state');
  });
});

describe('message validation', () => {
  const validMessages = [
    { type: 'CAPTURE_START', jobId: JOB_ID },
    { type: 'MEASURE', jobId: JOB_ID, timeoutMs: MESSAGE_TIMEOUT_MS.default },
    { type: 'SCROLL_AND_SETTLE', jobId: JOB_ID, targetY: 1024.5, timeoutMs: 8_000 },
    {
      type: 'TILE_READY',
      jobId: JOB_ID,
      sequence: 0,
      actualScrollY: 0,
      pixelWidth: 1280,
      pixelHeight: 600,
    },
    { type: 'CANCEL', jobId: JOB_ID },
    { type: 'CLEANUP', jobId: JOB_ID, timeoutMs: 2_000 },
    { type: 'JOB_READY', jobId: JOB_ID },
    { type: 'JOB_FAILED', jobId: JOB_ID, code: 'TAB_CHANGED' },
    { type: 'JOB_FAILED', jobId: JOB_ID, code: 'PAGE_CHANGED', detail: 'size changed' },
  ];

  it('covers all eight message types', () => {
    expect([...MESSAGE_TYPES]).toEqual([
      'CAPTURE_START',
      'MEASURE',
      'SCROLL_AND_SETTLE',
      'TILE_READY',
      'CANCEL',
      'CLEANUP',
      'JOB_READY',
      'JOB_FAILED',
    ]);
    expect(new Set(validMessages.map((message) => message.type))).toEqual(new Set(MESSAGE_TYPES));
    for (const candidate of validMessages) {
      expect(isCaptureMessage(candidate)).toBe(true);
      expect(parseCaptureMessage(candidate)).toEqual({ ok: true, message: candidate });
    }
  });

  it('rejects malformed messages and missing job IDs', () => {
    const invalid: unknown[] = [
      null,
      'CAPTURE_START',
      [],
      { type: 'CAPTURE_START' },
      { type: 'CAPTURE_START', jobId: 'short' },
      { type: 'CAPTURE_START', jobId: 'bad id with spaces' },
      { type: 'UNKNOWN', jobId: JOB_ID },
      { type: 'MEASURE', jobId: JOB_ID },
      { type: 'MEASURE', jobId: JOB_ID, timeoutMs: MESSAGE_TIMEOUT_MS.min - 1 },
      { type: 'MEASURE', jobId: JOB_ID, timeoutMs: MESSAGE_TIMEOUT_MS.max + 1 },
      { type: 'SCROLL_AND_SETTLE', jobId: JOB_ID, targetY: -1, timeoutMs: 5_000 },
      { type: 'SCROLL_AND_SETTLE', jobId: JOB_ID, targetY: Number.NaN, timeoutMs: 5_000 },
      {
        type: 'TILE_READY',
        jobId: JOB_ID,
        sequence: -1,
        actualScrollY: 0,
        pixelWidth: 1,
        pixelHeight: 1,
      },
      {
        type: 'TILE_READY',
        jobId: JOB_ID,
        sequence: 0,
        actualScrollY: -0.1,
        pixelWidth: 1,
        pixelHeight: 1,
      },
      {
        type: 'TILE_READY',
        jobId: JOB_ID,
        sequence: 0,
        actualScrollY: 0,
        pixelWidth: 0,
        pixelHeight: 1,
      },
      {
        type: 'TILE_READY',
        jobId: JOB_ID,
        sequence: 0,
        actualScrollY: 0,
        pixelWidth: 1.5,
        pixelHeight: 1,
      },
      { type: 'JOB_FAILED', jobId: JOB_ID, code: 'UNKNOWN_CODE' },
      { type: 'JOB_FAILED', jobId: JOB_ID, code: 'CANCELED', detail: '' },
      { type: 'CLEANUP', jobId: JOB_ID, timeoutMs: 99 },
    ];
    for (const candidate of invalid) {
      const parsed = parseCaptureMessage(candidate);
      expect(parsed.ok, JSON.stringify(candidate)).toBe(false);
      if (!parsed.ok) {
        expect(parsed.reason).toBe('INVALID_MESSAGE');
        expect(parsed.issues.length).toBeGreaterThan(0);
      }
      expect(isCaptureMessage(candidate)).toBe(false);
    }
    // Unknown extra fields are ignored once the message shape is valid.
    expect(parseCaptureMessage({ type: 'CANCEL', jobId: JOB_ID, extra: true }).ok).toBe(true);
  });

  it('rejects messages for unknown or stale jobs', () => {
    const bound = bindCaptureMessage({ type: 'CANCEL', jobId: 'other-job-1234' }, JOB_ID);
    expect(bound).toEqual({ ok: false, reason: 'UNKNOWN_OR_STALE_JOB' });
    expect(bindCaptureMessage({ type: 'CANCEL', jobId: JOB_ID }, JOB_ID).ok).toBe(true);
    expect(bindCaptureMessage('nope', JOB_ID).ok).toBe(false);
  });

  it('accepts ordered tiles and rejects duplicate, out-of-sequence, and stale-job tiles', () => {
    const guard = new CaptureMessageGuard(JOB_ID);
    const tile = (sequence: number, jobId = JOB_ID) => ({
      type: 'TILE_READY',
      jobId,
      sequence,
      actualScrollY: sequence * 500,
      pixelWidth: 1280,
      pixelHeight: 600,
    });

    const first = guard.accept(tile(0));
    expect(first.ok).toBe(true);
    expect(guard.nextTileSequence).toBe(1);

    expect(guard.accept(tile(0))).toEqual({ ok: false, reason: 'DUPLICATE_TILE' });
    expect(guard.accept(tile(2))).toEqual({ ok: false, reason: 'OUT_OF_SEQUENCE_TILE' });
    expect(guard.accept(tile(1, 'stale-job-9999'))).toEqual({
      ok: false,
      reason: 'UNKNOWN_OR_STALE_JOB',
    });
    expect(guard.nextTileSequence).toBe(1);

    const second = guard.accept(tile(1));
    expect(second.ok).toBe(true);
    expect(guard.nextTileSequence).toBe(2);
    expect(guard.accept('garbage')).toMatchObject({ ok: false, reason: 'INVALID_MESSAGE' });
    expect(guard.accept(tile(1))).toEqual({ ok: false, reason: 'DUPLICATE_TILE' });
  });

  it('treats repeated CLEANUP as idempotent and does not advance tile sequences for other messages', () => {
    const guard = new CaptureMessageGuard(JOB_ID);
    const cleanup = { type: 'CLEANUP', jobId: JOB_ID, timeoutMs: 5_000 };
    expect(guard.accept({ type: 'MEASURE', jobId: JOB_ID, timeoutMs: 5_000 }).ok).toBe(true);
    expect(guard.accept({ type: 'CANCEL', jobId: JOB_ID }).ok).toBe(true);
    const first = guard.accept(cleanup);
    const second = guard.accept(cleanup);
    expect(first.ok).toBe(true);
    expect(second.ok).toBe(true);
    expect(guard.cleanupCount).toBe(2);
    expect(guard.nextTileSequence).toBe(0);
    expect(guard.accept({ type: 'JOB_READY', jobId: JOB_ID }).ok).toBe(true);
    expect(guard.nextTileSequence).toBe(0);
  });

  it('supports resuming tile tracking from a non-zero sequence and validates constructor input', () => {
    const guard = new CaptureMessageGuard(JOB_ID, 3);
    expect(
      guard.accept({
        type: 'TILE_READY',
        jobId: JOB_ID,
        sequence: 3,
        actualScrollY: 0,
        pixelWidth: 1,
        pixelHeight: 1,
      }).ok,
    ).toBe(true);
    expect(guard.nextTileSequence).toBe(4);
    expect(() => new CaptureMessageGuard('bad')).toThrow(RangeError);
    expect(() => new CaptureMessageGuard(JOB_ID, -1)).toThrow(RangeError);
  });
});

describe('job manifest validation', () => {
  const readyManifest = validManifest({
    state: 'ready',
    extent: {
      scrollX: 0,
      scrollY: 0,
      width: 1280,
      height: 5000,
      viewportWidth: 1280,
      viewportHeight: 600,
      devicePixelRatio: 1,
    },
    pixelDimensions: { width: 1280, height: 5000 },
    parts: [
      {
        index: 0,
        bounds: { x: 0, y: 0, width: 1280, height: 5000 },
        mimeType: 'image/png',
        byteSize: 51_200,
        blobKey: `${JOB_ID}:0`,
      },
    ],
  });

  it('accepts valid preparing, ready, and failed manifests', () => {
    expect(validateJobManifest(validManifest())).toEqual({ ok: true, issues: [] });
    expect(isJobManifest(readyManifest)).toBe(true);
    const failed = validManifest({ state: 'failed', failure: toJobFailure('TAB_CHANGED') });
    expect(isJobManifest(failed)).toBe(true);
    expect(isJobManifest(validManifest({ state: 'canceled' }))).toBe(true);
    expect(isJobId(JOB_ID)).toBe(true);
    expect(isJobId('short')).toBe(false);
    expect(isCaptureExtent(readyManifest.extent)).toBe(true);
    expect(isPartDescriptor(readyManifest.parts[0])).toBe(true);
  });

  it('rejects bad versions, bindings, timestamps, and invalid state values', () => {
    const cases: unknown[] = [
      null,
      [],
      { ...validManifest(), schemaVersion: 2 },
      { ...validManifest(), jobId: 'short' },
      { ...validManifest(), source: { ...validManifest().source, tabId: -1 } },
      { ...validManifest(), source: { ...validManifest().source, documentId: '' } },
      { ...validManifest(), createdAt: -1 },
      { ...validManifest(), updatedAt: NOW - 1 },
      { ...validManifest(), expiresAt: NOW - 1 },
      { ...validManifest(), state: 'paused' },
      { ...validManifest(), warnings: [''] },
      { ...validManifest(), warnings: 'none' },
      { ...validManifest(), parts: 'none' },
    ];
    for (const candidate of cases) {
      expect(isJobManifest(candidate), JSON.stringify(candidate)).toBe(false);
      expect(validateJobManifest(candidate).issues.length).toBeGreaterThan(0);
    }
  });

  it('enforces failure pairing and complete ready manifests', () => {
    expect(isJobManifest(validManifest({ state: 'failed' }))).toBe(false);
    expect(
      isJobManifest(validManifest({ state: 'preparing', failure: toJobFailure('CANCELED') })),
    ).toBe(false);
    expect(
      isJobManifest(
        validManifest({
          state: 'failed',
          failure: { code: 'CANCELED', message: 'custom', recovery: 'custom.' },
        }),
      ),
    ).toBe(false);
    expect(isJobManifest({ ...readyManifest, extent: null })).toBe(false);
    expect(isJobManifest({ ...readyManifest, pixelDimensions: null })).toBe(false);
    expect(isJobManifest({ ...readyManifest, parts: [] })).toBe(false);
  });

  it('enforces ordered part descriptors with valid pixel bounds', () => {
    const part = readyManifest.parts[0];
    if (!part) throw new Error('fixture part missing');
    expect(isJobManifest({ ...readyManifest, parts: [{ ...part, index: 1 }] })).toBe(false);
    expect(
      isJobManifest({
        ...readyManifest,
        parts: [{ ...part, bounds: { ...part.bounds, width: 0 } }],
      }),
    ).toBe(false);
    expect(isJobManifest({ ...readyManifest, parts: [{ ...part, mimeType: 'image/jpeg' }] })).toBe(
      false,
    );
    expect(isJobManifest({ ...readyManifest, parts: [{ ...part, byteSize: 0 }] })).toBe(false);
    expect(isJobManifest({ ...readyManifest, parts: [{ ...part, blobKey: '' }] })).toBe(false);
    const twoParts = [
      { ...part, index: 0, bounds: { ...part.bounds, height: 2500 } },
      {
        ...part,
        index: 1,
        bounds: { x: 0, y: 2500, width: 1280, height: 2500 },
        blobKey: `${JOB_ID}:1`,
      },
    ];
    expect(isJobManifest({ ...readyManifest, parts: twoParts })).toBe(true);
  });
});
