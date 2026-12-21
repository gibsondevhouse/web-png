export const ERROR_CODES = [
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
] as const;

export type ErrorCode = (typeof ERROR_CODES)[number];

export interface FailureDefinition {
  readonly code: ErrorCode;
  readonly message: string;
  readonly recovery: string;
}

export const ERROR_DEFINITIONS: Readonly<Record<ErrorCode, FailureDefinition>> = {
  UNSUPPORTED_PAGE: {
    code: 'UNSUPPORTED_PAGE',
    message: 'Web PNG cannot capture this page.',
    recovery: 'Open a regular web page and try the capture again.',
  },
  TAB_CHANGED: {
    code: 'TAB_CHANGED',
    message: 'The active tab changed during capture.',
    recovery: 'Return to the original tab and start a new capture.',
  },
  PAGE_CHANGED: {
    code: 'PAGE_CHANGED',
    message: 'The page changed during capture.',
    recovery: 'Keep the page open and unchanged, then start a new capture.',
  },
  CAPTURE_RATE_LIMIT: {
    code: 'CAPTURE_RATE_LIMIT',
    message: 'The browser limited the capture rate.',
    recovery: 'Wait a few seconds, then start the capture again.',
  },
  PAGE_TOO_LARGE: {
    code: 'PAGE_TOO_LARGE',
    message: 'This page is too large to capture as one image.',
    recovery: 'Capture a shorter page, or split it into smaller pages.',
  },
  UNSTABLE_LAYOUT: {
    code: 'UNSTABLE_LAYOUT',
    message: 'The page layout did not settle during capture.',
    recovery: 'Stop page animations or loading, then start the capture again.',
  },
  STORAGE_FULL: {
    code: 'STORAGE_FULL',
    message: 'There is not enough storage for this capture.',
    recovery: 'Delete old captures to free storage, then try again.',
  },
  ENCODE_FAILED: {
    code: 'ENCODE_FAILED',
    message: 'Web PNG could not create the PNG image.',
    recovery: 'Try a shorter page, then start the capture again.',
  },
  SAVE_FAILED: {
    code: 'SAVE_FAILED',
    message: 'Web PNG could not save the PNG image.',
    recovery: 'Check the download settings, then use Save PNG again.',
  },
  CANCELED: {
    code: 'CANCELED',
    message: 'The capture was canceled.',
    recovery: 'Start a new capture when you are ready.',
  },
};

export function isErrorCode(value: unknown): value is ErrorCode {
  return typeof value === 'string' && (ERROR_CODES as readonly string[]).includes(value);
}

export function getErrorDefinition(code: ErrorCode): FailureDefinition {
  return ERROR_DEFINITIONS[code];
}

export interface JobFailure {
  code: ErrorCode;
  message: string;
  recovery: string;
}

export function toJobFailure(code: ErrorCode): JobFailure {
  const definition = getErrorDefinition(code);
  return { code: definition.code, message: definition.message, recovery: definition.recovery };
}

export function isJobFailure(value: unknown): value is JobFailure {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  const record = value as Record<string, unknown>;
  if (!isErrorCode(record.code)) return false;
  const definition = ERROR_DEFINITIONS[record.code];
  return record.message === definition.message && record.recovery === definition.recovery;
}

export class CaptureJobError extends Error {
  readonly code: ErrorCode;
  readonly recovery: string;

  constructor(code: ErrorCode, options?: { cause?: unknown }) {
    const definition = getErrorDefinition(code);
    super(definition.message, options);
    this.name = 'CaptureJobError';
    this.code = code;
    this.recovery = definition.recovery;
  }

  toFailure(): JobFailure {
    return toJobFailure(this.code);
  }
}
