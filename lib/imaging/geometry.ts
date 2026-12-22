export const DEFAULT_OVERLAP_CSS_PX = 16;

export interface PixelScale {
  x: number;
  y: number;
}

export interface ScaleMetrics {
  viewportWidthCss: number;
  viewportHeightCss: number;
  bitmapWidthPx: number;
  bitmapHeightPx: number;
}

export interface StitchMetrics extends ScaleMetrics {
  contentHeightCss: number;
  overlapCssPx?: number;
}

export interface CapturedSlice {
  index: number;
  /** Actual scroll offset reported by the browser, in CSS pixels. */
  actualScrollY: number;
}

/** Half-open pixel row range [start, end). */
export interface PixelRange {
  start: number;
  end: number;
}

export interface SlicePlacement {
  index: number;
  actualScrollY: number;
  /** First source row copied from the slice bitmap. */
  sourceTop: number;
  /** First destination row in the output image. */
  destinationTop: number;
  width: number;
  height: number;
}

export interface SliceCropState {
  coveredUntil: number;
  placement: SlicePlacement | null;
  gap: PixelRange | null;
}

export interface SliceCropPlan {
  placements: SlicePlacement[];
  gaps: PixelRange[];
  coveredUntil: number;
}

export interface ScrollStopPlan {
  totalHeightCss: number;
  maxScrollCss: number;
  strideCss: number;
  overlapCss: number;
  stops: number[];
}

export interface VerticalStitchPlan {
  scale: PixelScale;
  pixelWidth: number;
  pixelHeight: number;
  /** Actual captured slice bitmap size used for scale and budget checks. */
  sliceWidthPx: number;
  sliceHeightPx: number;
  viewportHeightCss: number;
  totalHeightCss: number;
  strideCss: number;
  overlapCss: number;
  /** Requested scroll positions in CSS pixels. Always starts at 0. */
  stops: number[];
}

function assertPositiveFinite(value: number, name: string): void {
  if (!Number.isFinite(value) || value <= 0) {
    throw new RangeError(`${name} must be a positive finite number`);
  }
}

function assertNonNegativeFinite(value: number, name: string): void {
  if (!Number.isFinite(value) || value < 0) {
    throw new RangeError(`${name} must be a non-negative finite number`);
  }
}

function assertPositiveInteger(value: number, name: string): void {
  if (!Number.isInteger(value) || value <= 0) {
    throw new RangeError(`${name} must be a positive integer`);
  }
}

function assertNonNegativeInteger(value: number, name: string): void {
  if (!Number.isInteger(value) || value < 0) {
    throw new RangeError(`${name} must be a non-negative integer`);
  }
}

/** Derive pixel scale from the actual bitmap size, not from the reported DPR. */
export function derivePixelScale(metrics: ScaleMetrics): PixelScale {
  assertPositiveFinite(metrics.viewportWidthCss, 'viewportWidthCss');
  assertPositiveFinite(metrics.viewportHeightCss, 'viewportHeightCss');
  assertPositiveInteger(metrics.bitmapWidthPx, 'bitmapWidthPx');
  assertPositiveInteger(metrics.bitmapHeightPx, 'bitmapHeightPx');
  return {
    x: metrics.bitmapWidthPx / metrics.viewportWidthCss,
    y: metrics.bitmapHeightPx / metrics.viewportHeightCss,
  };
}

/** Map a CSS edge to an integer pixel edge. Top and bottom edges use the same rule. */
export function roundPixelEdge(cssPx: number, scale: number): number {
  assertNonNegativeFinite(cssPx, 'cssPx');
  assertPositiveFinite(scale, 'scale');
  const pixels = Math.round(cssPx * scale);
  return pixels === 0 ? 0 : pixels;
}

export function planScrollStops(
  contentHeightCss: number,
  viewportHeightCss: number,
  overlapCssPx?: number,
): ScrollStopPlan {
  assertPositiveFinite(contentHeightCss, 'contentHeightCss');
  assertPositiveFinite(viewportHeightCss, 'viewportHeightCss');
  const overlapCss = overlapCssPx ?? Math.min(DEFAULT_OVERLAP_CSS_PX, viewportHeightCss / 2);
  assertNonNegativeFinite(overlapCss, 'overlapCssPx');
  if (overlapCss >= viewportHeightCss) {
    throw new RangeError('overlapCssPx must be less than viewportHeightCss');
  }
  const strideCss = viewportHeightCss - overlapCss;
  const totalHeightCss = Math.max(contentHeightCss, viewportHeightCss);
  const maxScrollCss = totalHeightCss - viewportHeightCss;
  const stops: number[] = [];
  if (maxScrollCss === 0) {
    stops.push(0);
  } else {
    const stepCount = Math.ceil(maxScrollCss / strideCss - 1e-9);
    for (let step = 0; step < stepCount; step += 1) {
      stops.push(Math.min(step * strideCss, maxScrollCss));
    }
    stops.push(maxScrollCss);
  }
  return { totalHeightCss, maxScrollCss, strideCss, overlapCss, stops };
}

export function planVerticalStitch(metrics: StitchMetrics): VerticalStitchPlan {
  const scale = derivePixelScale(metrics);
  const stopPlan = planScrollStops(
    metrics.contentHeightCss,
    metrics.viewportHeightCss,
    metrics.overlapCssPx,
  );
  const pixelWidth = metrics.bitmapWidthPx;
  const pixelHeight = roundPixelEdge(stopPlan.totalHeightCss, scale.y);
  if (pixelHeight < 1) throw new RangeError('pixelHeight must be at least 1');
  return {
    scale,
    pixelWidth,
    pixelHeight,
    sliceWidthPx: metrics.bitmapWidthPx,
    sliceHeightPx: metrics.bitmapHeightPx,
    viewportHeightCss: metrics.viewportHeightCss,
    totalHeightCss: stopPlan.totalHeightCss,
    strideCss: stopPlan.strideCss,
    overlapCss: stopPlan.overlapCss,
    stops: stopPlan.stops,
  };
}

/**
 * Crop one captured slice against the rows already written. Rows that overlap
 * the previous coverage are skipped from the top of the slice. A slice that
 * starts beyond `coveredUntilPx` leaves an explicit gap for the coverage check.
 */
export function cropVerticalSlice(
  plan: VerticalStitchPlan,
  slice: CapturedSlice,
  coveredUntilPx: number,
): SliceCropState {
  assertNonNegativeInteger(slice.index, 'slice.index');
  assertNonNegativeFinite(slice.actualScrollY, 'slice.actualScrollY');
  if (
    !Number.isInteger(coveredUntilPx) ||
    coveredUntilPx < 0 ||
    coveredUntilPx > plan.pixelHeight
  ) {
    throw new RangeError('coveredUntilPx must be an integer from 0 to plan.pixelHeight');
  }
  const scaleY = plan.scale.y;
  const tileTop = roundPixelEdge(slice.actualScrollY, scaleY);
  const tileBottom = Math.min(
    roundPixelEdge(slice.actualScrollY + plan.viewportHeightCss, scaleY),
    plan.pixelHeight,
  );
  const clampedTop = Math.min(tileTop, plan.pixelHeight);
  const gap = clampedTop > coveredUntilPx ? { start: coveredUntilPx, end: clampedTop } : null;
  const destinationTop = Math.max(clampedTop, coveredUntilPx);
  if (tileBottom <= destinationTop) return { coveredUntil: coveredUntilPx, placement: null, gap };
  const placement: SlicePlacement = {
    index: slice.index,
    actualScrollY: slice.actualScrollY,
    sourceTop: destinationTop - tileTop,
    destinationTop,
    width: plan.pixelWidth,
    height: tileBottom - destinationTop,
  };
  return { coveredUntil: tileBottom, placement, gap };
}

/** Crop slices in capture order and report placements plus any gaps between them. */
export function placeVerticalSlices(
  plan: VerticalStitchPlan,
  slices: readonly CapturedSlice[],
): SliceCropPlan {
  let coveredUntil = 0;
  const placements: SlicePlacement[] = [];
  const gaps: PixelRange[] = [];
  for (const slice of slices) {
    const state = cropVerticalSlice(plan, slice, coveredUntil);
    if (state.gap !== null) gaps.push(state.gap);
    if (state.placement !== null) placements.push(state.placement);
    coveredUntil = state.coveredUntil;
  }
  return { placements, gaps, coveredUntil };
}
