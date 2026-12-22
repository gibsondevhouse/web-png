import { toJobFailure, type JobFailure } from '../capture/errors';
import type { PixelRange, SlicePlacement, VerticalStitchPlan } from './geometry';

/** Provisional M1 application safety limits. Never raised automatically per machine. */
export const M1_CAPTURE_LIMITS = {
  maxDimensionPx: 16_384,
  maxTotalPixels: 64_000_000,
  maxRgbaBytes: 256_000_000,
} as const;

/** Final composite surface plus a full-size PNG encoder working copy. */
export const PEAK_OUTPUT_SURFACES = 2;
/** Current decoded slice bitmap plus one buffered slice. */
export const PEAK_DECODED_SLICES = 2;

export interface CaptureBudgetInput {
  pixelWidth: number;
  pixelHeight: number;
  slicePixelWidth: number;
  slicePixelHeight: number;
}

export interface CaptureBudgetEstimate {
  pixelWidth: number;
  pixelHeight: number;
  totalPixels: number;
  slicePixels: number;
  outputRgbaBytes: number;
  sliceRgbaBytes: number;
  /** Conservative peak: output surface, encoder copy, and two decoded slices. */
  estimatedPeakRgbaBytes: number;
  limits: typeof M1_CAPTURE_LIMITS;
}

export type BudgetViolation = 'DIMENSION_LIMIT' | 'PIXEL_COUNT_LIMIT' | 'PEAK_MEMORY_LIMIT';

export type CaptureBudgetResult =
  | { ok: true; estimate: CaptureBudgetEstimate }
  | {
      ok: false;
      code: 'PAGE_TOO_LARGE';
      failure: JobFailure;
      violations: BudgetViolation[];
      estimate: CaptureBudgetEstimate;
    };

function assertPositiveInteger(value: number, name: string): void {
  if (!Number.isInteger(value) || value <= 0) {
    throw new RangeError(`${name} must be a positive integer`);
  }
}

export function estimateCaptureBudget(input: CaptureBudgetInput): CaptureBudgetEstimate {
  assertPositiveInteger(input.pixelWidth, 'pixelWidth');
  assertPositiveInteger(input.pixelHeight, 'pixelHeight');
  assertPositiveInteger(input.slicePixelWidth, 'slicePixelWidth');
  assertPositiveInteger(input.slicePixelHeight, 'slicePixelHeight');

  const totalPixels = input.pixelWidth * input.pixelHeight;
  const slicePixels = input.slicePixelWidth * input.slicePixelHeight;
  const outputRgbaBytes = totalPixels * 4;
  const sliceRgbaBytes = slicePixels * 4;
  const estimatedPeakRgbaBytes =
    outputRgbaBytes * PEAK_OUTPUT_SURFACES + sliceRgbaBytes * PEAK_DECODED_SLICES;
  return {
    pixelWidth: input.pixelWidth,
    pixelHeight: input.pixelHeight,
    totalPixels,
    slicePixels,
    outputRgbaBytes,
    sliceRgbaBytes,
    estimatedPeakRgbaBytes,
    limits: M1_CAPTURE_LIMITS,
  };
}

/** Check every limit before any output surface is allocated. */
export function checkCaptureBudget(input: CaptureBudgetInput): CaptureBudgetResult {
  const estimate = estimateCaptureBudget(input);
  const { limits } = estimate;
  const violations: BudgetViolation[] = [];
  if (estimate.pixelWidth > limits.maxDimensionPx || estimate.pixelHeight > limits.maxDimensionPx) {
    violations.push('DIMENSION_LIMIT');
  }
  if (estimate.totalPixels > limits.maxTotalPixels) violations.push('PIXEL_COUNT_LIMIT');
  if (estimate.estimatedPeakRgbaBytes > limits.maxRgbaBytes) violations.push('PEAK_MEMORY_LIMIT');
  if (violations.length === 0) return { ok: true, estimate };
  return {
    ok: false,
    code: 'PAGE_TOO_LARGE',
    failure: toJobFailure('PAGE_TOO_LARGE'),
    violations,
    estimate,
  };
}

export interface CoverageReport {
  ok: boolean;
  pixelHeight: number;
  coveredHeight: number;
  gaps: PixelRange[];
  overlaps: PixelRange[];
  outOfBounds: boolean;
}

/**
 * Fail-closed coverage check for [0, pixelHeight): every row must be written
 * once, inside the output bounds, across the full output width.
 */
export function verifyVerticalCoverage(
  plan: Pick<VerticalStitchPlan, 'pixelWidth' | 'pixelHeight'>,
  placements: readonly SlicePlacement[],
): CoverageReport {
  const gaps: PixelRange[] = [];
  const overlaps: PixelRange[] = [];
  let outOfBounds = false;
  const sorted = [...placements].sort((a, b) => a.destinationTop - b.destinationTop);
  let cursor = 0;
  let coveredHeight = 0;

  for (const placement of sorted) {
    const start = placement.destinationTop;
    const end = start + placement.height;
    const valid =
      placement.width === plan.pixelWidth &&
      Number.isInteger(start) &&
      Number.isInteger(placement.height) &&
      placement.height > 0 &&
      Number.isInteger(placement.sourceTop) &&
      placement.sourceTop >= 0 &&
      start >= 0 &&
      end <= plan.pixelHeight;
    if (!valid) {
      outOfBounds = true;
      continue;
    }
    if (start > cursor) gaps.push({ start: cursor, end: start });
    if (start < cursor) overlaps.push({ start, end: Math.min(cursor, end) });
    if (end > cursor) {
      coveredHeight += end - Math.max(cursor, start);
      cursor = end;
    }
  }

  if (cursor < plan.pixelHeight) gaps.push({ start: cursor, end: plan.pixelHeight });
  const ok =
    !outOfBounds &&
    gaps.length === 0 &&
    overlaps.length === 0 &&
    placements.length > 0 &&
    coveredHeight === plan.pixelHeight;
  return { ok, pixelHeight: plan.pixelHeight, coveredHeight, gaps, overlaps, outOfBounds };
}
