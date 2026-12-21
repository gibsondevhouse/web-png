import { isErrorCode, type ErrorCode } from './errors';
import { isJobId, type JobId } from './types';

export const MESSAGE_TYPES = [
  'CAPTURE_START',
  'MEASURE',
  'SCROLL_AND_SETTLE',
  'TILE_READY',
  'CANCEL',
  'CLEANUP',
  'JOB_READY',
  'JOB_FAILED',
] as const;

export type MessageType = (typeof MESSAGE_TYPES)[number];

export const MESSAGE_TIMEOUT_MS = { min: 100, max: 30_000, default: 5_000 } as const;

interface MessageBase {
  jobId: JobId;
}

export interface CaptureStartMessage extends MessageBase {
  type: 'CAPTURE_START';
}

/** Request messages carry an explicit timeout so every wait is bounded. */
export interface MeasureMessage extends MessageBase {
  type: 'MEASURE';
  timeoutMs: number;
}

export interface ScrollAndSettleMessage extends MessageBase {
  type: 'SCROLL_AND_SETTLE';
  targetY: number;
  timeoutMs: number;
}

/** Metadata only: pixel bytes stay in IndexedDB or in-memory blobs, never in messages. */
export interface TileReadyMessage extends MessageBase {
  type: 'TILE_READY';
  sequence: number;
  actualScrollY: number;
  pixelWidth: number;
  pixelHeight: number;
}

export interface CancelMessage extends MessageBase {
  type: 'CANCEL';
}

/** Repeated CLEANUP messages are valid and handled idempotently. */
export interface CleanupMessage extends MessageBase {
  type: 'CLEANUP';
  timeoutMs: number;
}

export interface JobReadyMessage extends MessageBase {
  type: 'JOB_READY';
}

export interface JobFailedMessage extends MessageBase {
  type: 'JOB_FAILED';
  code: ErrorCode;
  detail?: string;
}

export type CaptureMessage =
  | CaptureStartMessage
  | MeasureMessage
  | ScrollAndSettleMessage
  | TileReadyMessage
  | CancelMessage
  | CleanupMessage
  | JobReadyMessage
  | JobFailedMessage;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isTimeoutMs(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= MESSAGE_TIMEOUT_MS.min &&
    value <= MESSAGE_TIMEOUT_MS.max
  );
}

function isNonNegativeFinite(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

function isNonNegativeInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0;
}

function isPositiveInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value > 0;
}

function isBoundedString(value: unknown, maxLength: number): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= maxLength;
}

export function isMessageType(value: unknown): value is MessageType {
  return typeof value === 'string' && (MESSAGE_TYPES as readonly string[]).includes(value);
}

export interface MessageParseSuccess {
  ok: true;
  message: CaptureMessage;
}

export interface MessageParseFailure {
  ok: false;
  reason: 'INVALID_MESSAGE';
  issues: string[];
}

export type MessageParseResult = MessageParseSuccess | MessageParseFailure;

function parseFailure(issues: string[]): MessageParseFailure {
  return { ok: false, reason: 'INVALID_MESSAGE', issues };
}

export function parseCaptureMessage(input: unknown): MessageParseResult {
  if (!isRecord(input)) return parseFailure(['message must be an object']);
  const issues: string[] = [];
  const jobId = input.jobId;
  const knownType = isMessageType(input.type) ? input.type : null;

  if (knownType === null) issues.push(`type must be one of ${MESSAGE_TYPES.join(', ')}`);
  if (!isJobId(jobId)) issues.push('jobId must be 8 to 128 characters from [A-Za-z0-9_-]');

  switch (knownType) {
    case 'MEASURE':
    case 'CLEANUP':
      if (!isTimeoutMs(input.timeoutMs)) {
        issues.push(
          `timeoutMs must be an integer from ${MESSAGE_TIMEOUT_MS.min} to ${MESSAGE_TIMEOUT_MS.max}`,
        );
      }
      break;
    case 'SCROLL_AND_SETTLE':
      if (!isTimeoutMs(input.timeoutMs)) {
        issues.push(
          `timeoutMs must be an integer from ${MESSAGE_TIMEOUT_MS.min} to ${MESSAGE_TIMEOUT_MS.max}`,
        );
      }
      if (!isNonNegativeFinite(input.targetY)) {
        issues.push('targetY must be a non-negative finite number');
      }
      break;
    case 'TILE_READY':
      if (!isNonNegativeInteger(input.sequence)) {
        issues.push('sequence must be a non-negative integer');
      }
      if (!isNonNegativeFinite(input.actualScrollY)) {
        issues.push('actualScrollY must be a non-negative finite number');
      }
      if (!isPositiveInteger(input.pixelWidth)) {
        issues.push('pixelWidth must be a positive integer');
      }
      if (!isPositiveInteger(input.pixelHeight)) {
        issues.push('pixelHeight must be a positive integer');
      }
      break;
    case 'JOB_FAILED':
      if (!isErrorCode(input.code)) issues.push('code must be a known user-facing error code');
      if (input.detail !== undefined && !isBoundedString(input.detail, 500)) {
        issues.push('detail must be a non-empty string of at most 500 characters');
      }
      break;
    case 'CAPTURE_START':
    case 'CANCEL':
    case 'JOB_READY':
    case null:
      break;
  }

  if (issues.length > 0 || knownType === null || !isJobId(jobId)) return parseFailure(issues);

  switch (knownType) {
    case 'CAPTURE_START':
      return { ok: true, message: { type: knownType, jobId } };
    case 'MEASURE':
      return {
        ok: true,
        message: { type: knownType, jobId, timeoutMs: input.timeoutMs as number },
      };
    case 'SCROLL_AND_SETTLE':
      return {
        ok: true,
        message: {
          type: knownType,
          jobId,
          targetY: input.targetY as number,
          timeoutMs: input.timeoutMs as number,
        },
      };
    case 'TILE_READY':
      return {
        ok: true,
        message: {
          type: knownType,
          jobId,
          sequence: input.sequence as number,
          actualScrollY: input.actualScrollY as number,
          pixelWidth: input.pixelWidth as number,
          pixelHeight: input.pixelHeight as number,
        },
      };
    case 'CANCEL':
      return { ok: true, message: { type: knownType, jobId } };
    case 'CLEANUP':
      return {
        ok: true,
        message: { type: knownType, jobId, timeoutMs: input.timeoutMs as number },
      };
    case 'JOB_READY':
      return { ok: true, message: { type: knownType, jobId } };
    case 'JOB_FAILED': {
      const message: JobFailedMessage = { type: knownType, jobId, code: input.code as ErrorCode };
      if (input.detail !== undefined) message.detail = input.detail as string;
      return { ok: true, message };
    }
  }
}

export function isCaptureMessage(input: unknown): input is CaptureMessage {
  return parseCaptureMessage(input).ok;
}

export type MessageBindingError = 'INVALID_MESSAGE' | 'UNKNOWN_OR_STALE_JOB';

export type MessageBindingResult =
  | { ok: true; message: CaptureMessage }
  | { ok: false; reason: 'INVALID_MESSAGE'; issues: string[] }
  | { ok: false; reason: 'UNKNOWN_OR_STALE_JOB' };

export function bindCaptureMessage(input: unknown, expectedJobId: JobId): MessageBindingResult {
  const parsed = parseCaptureMessage(input);
  if (!parsed.ok) return { ok: false, reason: 'INVALID_MESSAGE', issues: parsed.issues };
  if (parsed.message.jobId !== expectedJobId) return { ok: false, reason: 'UNKNOWN_OR_STALE_JOB' };
  return { ok: true, message: parsed.message };
}

export type MessageRejectionReason =
  'INVALID_MESSAGE' | 'UNKNOWN_OR_STALE_JOB' | 'DUPLICATE_TILE' | 'OUT_OF_SEQUENCE_TILE';

export type MessageValidationResult =
  | { ok: true; message: CaptureMessage; nextTileSequence: number; cleanupCount: number }
  | { ok: false; reason: MessageRejectionReason; issues?: string[] };

/**
 * Runtime guard for one job. It rejects messages for other jobs, duplicate tile
 * sequences, and out-of-order tile sequences. CLEANUP is accepted every time so
 * cleanup handlers can be idempotent.
 */
export class CaptureMessageGuard {
  readonly #jobId: JobId;
  readonly #seenTileSequences = new Set<number>();
  #nextTileSequence: number;
  #cleanupCount = 0;

  constructor(jobId: JobId, startSequence = 0) {
    if (!isJobId(jobId))
      throw new RangeError('jobId must be 8 to 128 characters from [A-Za-z0-9_-]');
    if (!Number.isInteger(startSequence) || startSequence < 0) {
      throw new RangeError('startSequence must be a non-negative integer');
    }
    this.#jobId = jobId;
    this.#nextTileSequence = startSequence;
  }

  get jobId(): JobId {
    return this.#jobId;
  }

  get nextTileSequence(): number {
    return this.#nextTileSequence;
  }

  get cleanupCount(): number {
    return this.#cleanupCount;
  }

  accept(input: unknown): MessageValidationResult {
    const bound = bindCaptureMessage(input, this.#jobId);
    if (!bound.ok) {
      return bound.reason === 'INVALID_MESSAGE'
        ? { ok: false, reason: bound.reason, issues: bound.issues }
        : { ok: false, reason: bound.reason };
    }
    const { message } = bound;
    if (message.type === 'TILE_READY') {
      if (this.#seenTileSequences.has(message.sequence)) {
        return { ok: false, reason: 'DUPLICATE_TILE' };
      }
      if (message.sequence !== this.#nextTileSequence) {
        return { ok: false, reason: 'OUT_OF_SEQUENCE_TILE' };
      }
      this.#seenTileSequences.add(message.sequence);
      this.#nextTileSequence += 1;
    }
    if (message.type === 'CLEANUP') this.#cleanupCount += 1;
    return {
      ok: true,
      message,
      nextTileSequence: this.#nextTileSequence,
      cleanupCount: this.#cleanupCount,
    };
  }
}
