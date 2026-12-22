import { isErrorCode, isJobFailure, type JobFailure } from './errors';

export const JOB_SCHEMA_VERSION = 1 as const;

export const JOB_STATES = [
  'preparing',
  'capturing',
  'composing',
  'ready',
  'failed',
  'canceled',
] as const;

export type JobState = (typeof JOB_STATES)[number];

export const JOB_ID_PATTERN = /^[A-Za-z0-9_-]{8,128}$/;

export type JobId = string;

export const MIME_PNG = 'image/png' as const;

export interface PixelDimensions {
  width: number;
  height: number;
}

export interface PixelRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface SourceBinding {
  windowId: number;
  tabId: number;
  documentId: string;
  url: string;
}

export interface CaptureExtent {
  scrollX: number;
  scrollY: number;
  width: number;
  height: number;
  viewportWidth: number;
  viewportHeight: number;
  devicePixelRatio: number;
}

export interface PartDescriptor {
  index: number;
  bounds: PixelRect;
  mimeType: typeof MIME_PNG;
  byteSize: number;
  blobKey: string;
}

export interface JobManifest {
  schemaVersion: typeof JOB_SCHEMA_VERSION;
  jobId: JobId;
  source: SourceBinding;
  createdAt: number;
  updatedAt: number;
  heartbeatAt: number;
  expiresAt: number;
  state: JobState;
  extent: CaptureExtent | null;
  pixelDimensions: PixelDimensions | null;
  warnings: string[];
  parts: PartDescriptor[];
  failure?: JobFailure;
}

export interface ValidationResult {
  ok: boolean;
  issues: string[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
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

export function isJobState(value: unknown): value is JobState {
  return typeof value === 'string' && (JOB_STATES as readonly string[]).includes(value);
}

export function isJobId(value: unknown): value is JobId {
  return typeof value === 'string' && JOB_ID_PATTERN.test(value);
}

function checkSourceBinding(value: unknown, path: string, issues: string[]): void {
  if (!isRecord(value)) {
    issues.push(`${path} must be an object`);
    return;
  }
  if (!isNonNegativeInteger(value.windowId)) {
    issues.push(`${path}.windowId must be a non-negative integer`);
  }
  if (!isNonNegativeInteger(value.tabId)) {
    issues.push(`${path}.tabId must be a non-negative integer`);
  }
  if (!isBoundedString(value.documentId, 256)) {
    issues.push(`${path}.documentId must be a non-empty string of at most 256 characters`);
  }
  if (!isBoundedString(value.url, 8192)) {
    issues.push(`${path}.url must be a non-empty string of at most 8192 characters`);
  }
}

export function isSourceBinding(value: unknown): value is SourceBinding {
  const issues: string[] = [];
  checkSourceBinding(value, 'source', issues);
  return issues.length === 0;
}

function checkCaptureExtent(value: unknown, path: string, issues: string[]): void {
  if (!isRecord(value)) {
    issues.push(`${path} must be an object`);
    return;
  }
  for (const field of ['scrollX', 'scrollY'] as const) {
    const fieldValue = value[field];
    if (!isFiniteNumber(fieldValue) || fieldValue < 0) {
      issues.push(`${path}.${field} must be a non-negative finite number`);
    }
  }
  for (const field of [
    'width',
    'height',
    'viewportWidth',
    'viewportHeight',
    'devicePixelRatio',
  ] as const) {
    const fieldValue = value[field];
    if (!isFiniteNumber(fieldValue) || fieldValue <= 0) {
      issues.push(`${path}.${field} must be a positive finite number`);
    }
  }
}

export function isCaptureExtent(value: unknown): value is CaptureExtent {
  const issues: string[] = [];
  checkCaptureExtent(value, 'extent', issues);
  return issues.length === 0;
}

function checkPixelDimensions(value: unknown, path: string, issues: string[]): void {
  if (!isRecord(value)) {
    issues.push(`${path} must be an object`);
    return;
  }
  if (!isPositiveInteger(value.width)) issues.push(`${path}.width must be a positive integer`);
  if (!isPositiveInteger(value.height)) issues.push(`${path}.height must be a positive integer`);
}

export function isPixelDimensions(value: unknown): value is PixelDimensions {
  const issues: string[] = [];
  checkPixelDimensions(value, 'pixelDimensions', issues);
  return issues.length === 0;
}

function checkPartDescriptor(value: unknown, path: string, issues: string[]): void {
  if (!isRecord(value)) {
    issues.push(`${path} must be an object`);
    return;
  }
  if (!isNonNegativeInteger(value.index)) {
    issues.push(`${path}.index must be a non-negative integer`);
  }
  if (!isRecord(value.bounds)) {
    issues.push(`${path}.bounds must be an object`);
  } else {
    const bounds = value.bounds;
    for (const field of ['x', 'y'] as const) {
      if (!isNonNegativeInteger(bounds[field])) {
        issues.push(`${path}.bounds.${field} must be a non-negative integer`);
      }
    }
    for (const field of ['width', 'height'] as const) {
      if (!isPositiveInteger(bounds[field])) {
        issues.push(`${path}.bounds.${field} must be a positive integer`);
      }
    }
  }
  if (value.mimeType !== MIME_PNG) issues.push(`${path}.mimeType must be ${MIME_PNG}`);
  if (!isPositiveInteger(value.byteSize)) {
    issues.push(`${path}.byteSize must be a positive integer`);
  }
  if (!isBoundedString(value.blobKey, 256)) {
    issues.push(`${path}.blobKey must be a non-empty string of at most 256 characters`);
  }
}

export function isPartDescriptor(value: unknown): value is PartDescriptor {
  const issues: string[] = [];
  checkPartDescriptor(value, 'part', issues);
  return issues.length === 0;
}

export function validateJobManifest(value: unknown): ValidationResult {
  if (!isRecord(value)) return { ok: false, issues: ['manifest must be an object'] };
  const issues: string[] = [];

  if (value.schemaVersion !== JOB_SCHEMA_VERSION) {
    issues.push(`schemaVersion must be ${JOB_SCHEMA_VERSION}`);
  }
  if (!isJobId(value.jobId)) {
    issues.push('jobId must be 8 to 128 characters from [A-Za-z0-9_-]');
  }
  checkSourceBinding(value.source, 'source', issues);

  for (const field of ['createdAt', 'updatedAt', 'heartbeatAt', 'expiresAt'] as const) {
    if (!isNonNegativeInteger(value[field])) {
      issues.push(`${field} must be a non-negative integer`);
    }
  }
  if (
    isNonNegativeInteger(value.createdAt) &&
    isNonNegativeInteger(value.updatedAt) &&
    value.updatedAt < value.createdAt
  ) {
    issues.push('updatedAt must be greater than or equal to createdAt');
  }
  if (
    isNonNegativeInteger(value.createdAt) &&
    isNonNegativeInteger(value.expiresAt) &&
    value.expiresAt < value.createdAt
  ) {
    issues.push('expiresAt must be greater than or equal to createdAt');
  }

  const state = value.state;
  if (!isJobState(state)) {
    issues.push(`state must be one of ${JOB_STATES.join(', ')}`);
  }

  if (value.extent !== null) checkCaptureExtent(value.extent, 'extent', issues);
  if (value.pixelDimensions !== null) {
    checkPixelDimensions(value.pixelDimensions, 'pixelDimensions', issues);
  }

  if (!Array.isArray(value.warnings)) {
    issues.push('warnings must be an array');
  } else {
    value.warnings.forEach((warning, index) => {
      if (!isBoundedString(warning, 500)) {
        issues.push(`warnings[${index}] must be a non-empty string of at most 500 characters`);
      }
    });
  }

  if (!Array.isArray(value.parts)) {
    issues.push('parts must be an array');
  } else {
    value.parts.forEach((part, index) => {
      checkPartDescriptor(part, `parts[${index}]`, issues);
      if (isRecord(part) && part.index !== index) {
        issues.push(`parts[${index}].index must equal ${index}`);
      }
    });
  }

  if (value.failure !== undefined) {
    if (!isJobFailure(value.failure)) {
      issues.push('failure must be a valid JobFailure with a canonical message and recovery');
    } else if (isJobState(state) && state !== 'failed') {
      issues.push('failure is only allowed when state is failed');
    }
  }
  if (isJobState(state) && state === 'failed' && value.failure === undefined) {
    issues.push('failed manifests must include failure');
  }
  if (isJobState(state) && state === 'ready') {
    if (value.extent === null) issues.push('ready manifests must include extent');
    if (value.pixelDimensions === null) issues.push('ready manifests must include pixelDimensions');
    if (Array.isArray(value.parts) && value.parts.length === 0) {
      issues.push('ready manifests must include at least one part');
    }
  }

  return { ok: issues.length === 0, issues };
}

export function isJobManifest(value: unknown): value is JobManifest {
  return validateJobManifest(value).ok;
}

export function isErrorCodeValue(value: unknown): value is JobFailure['code'] {
  return isErrorCode(value);
}
