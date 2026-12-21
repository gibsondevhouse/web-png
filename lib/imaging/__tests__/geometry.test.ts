import { describe, expect, it } from 'vitest';

import { toJobFailure } from '../../capture/errors';
import {
  M1_CAPTURE_LIMITS,
  checkCaptureBudget,
  estimateCaptureBudget,
  verifyVerticalCoverage,
} from '../budget';
import {
  DEFAULT_OVERLAP_CSS_PX,
  cropVerticalSlice,
  derivePixelScale,
  placeVerticalSlices,
  planScrollStops,
  planVerticalStitch,
  roundPixelEdge,
  type SlicePlacement,
  type StitchMetrics,
  type VerticalStitchPlan,
} from '../geometry';

function metrics(overrides: Partial<StitchMetrics> = {}): StitchMetrics {
  return {
    viewportWidthCss: 800,
    viewportHeightCss: 600,
    bitmapWidthPx: 800,
    bitmapHeightPx: 600,
    contentHeightCss: 600,
    ...overrides,
  };
}

function slicesAt(plan: VerticalStitchPlan) {
  return plan.stops.map((actualScrollY, index) => ({ index, actualScrollY }));
}

describe('pixel scale and edge rounding', () => {
  it('derives scale from the actual bitmap and captured viewport dimensions', () => {
    expect(
      derivePixelScale({
        viewportWidthCss: 800,
        viewportHeightCss: 600,
        bitmapWidthPx: 1600,
        bitmapHeightPx: 1200,
      }),
    ).toEqual({ x: 2, y: 2 });
    expect(
      derivePixelScale({
        viewportWidthCss: 800,
        viewportHeightCss: 600,
        bitmapWidthPx: 1000,
        bitmapHeightPx: 750,
      }),
    ).toEqual({ x: 1.25, y: 1.25 });
    expect(
      derivePixelScale({
        viewportWidthCss: 800,
        viewportHeightCss: 600,
        bitmapWidthPx: 1001,
        bitmapHeightPx: 750,
      }),
    ).toEqual({ x: 1001 / 800, y: 1.25 });
  });

  it('rounds every CSS edge to an integer with the same rule', () => {
    expect(roundPixelEdge(0, 2)).toBe(0);
    expect(roundPixelEdge(583.5, 1.25)).toBe(Math.round(729.375));
    expect(roundPixelEdge(600, 1.25)).toBe(750);
    expect(Number.isInteger(roundPixelEdge(3333, 1.25))).toBe(true);
    expect(roundPixelEdge(0.5, 1)).toBe(1);
    expect(roundPixelEdge(1.5, 1)).toBe(2);
    expect(roundPixelEdge(2.5, 1)).toBe(3);
  });

  it('rejects non-positive, non-finite, and non-integer inputs', () => {
    expect(() => derivePixelScale({ ...metrics(), viewportWidthCss: 0 })).toThrow(RangeError);
    expect(() => derivePixelScale({ ...metrics(), bitmapWidthPx: 800.5 })).toThrow(RangeError);
    expect(() => derivePixelScale({ ...metrics(), bitmapHeightPx: -1 })).toThrow(RangeError);
    expect(() => roundPixelEdge(-1, 1)).toThrow(RangeError);
    expect(() => roundPixelEdge(1, 0)).toThrow(RangeError);
  });
});

describe('scroll stop planning', () => {
  it('plans one stop for a single viewport and for content shorter than the viewport', () => {
    expect(planScrollStops(600, 600).stops).toEqual([0]);
    expect(planScrollStops(400, 600).stops).toEqual([0]);
    expect(planScrollStops(400, 600).totalHeightCss).toBe(600);
    const shortPlan = planVerticalStitch(
      metrics({ contentHeightCss: 400, bitmapWidthPx: 1600, bitmapHeightPx: 1200 }),
    );
    expect(shortPlan.stops).toEqual([0]);
    expect(shortPlan.pixelWidth).toBe(1600);
    expect(shortPlan.pixelHeight).toBe(1200);
  });

  it('uses a bounded default overlap and a requested overlap when given', () => {
    expect(planScrollStops(5000, 600).overlapCss).toBe(DEFAULT_OVERLAP_CSS_PX);
    expect(planScrollStops(5000, 600).strideCss).toBe(584);
    expect(planScrollStops(5000, 600, 100).strideCss).toBe(500);
    expect(planScrollStops(5000, 10).overlapCss).toBe(5);
    expect(planScrollStops(5000, 10).strideCss).toBe(5);
  });

  it('plans long vertical pages with an exact final stop at max scroll', () => {
    const plan = planScrollStops(5000, 600);
    expect(plan.maxScrollCss).toBe(4400);
    expect(plan.stops).toEqual([0, 584, 1168, 1752, 2336, 2920, 3504, 4088, 4400]);
    expect(plan.stops.at(-1)).toBe(4400);
    expect(
      plan.stops.every(
        (stop, index) => index === 0 || (stop > (plan.stops[index - 1] ?? -1) && stop <= 4400),
      ),
    ).toBe(true);
  });

  it('does not add a tiny extra stop when max scroll is a multiple of stride', () => {
    const plan = planScrollStops(1000, 600, 100);
    expect(plan.strideCss).toBe(500);
    expect(plan.maxScrollCss).toBe(400);
    expect(plan.stops).toEqual([0, 400]);
    expect(planScrollStops(1800, 600, 200).stops).toEqual([0, 400, 800, 1200]);
  });

  it('rejects invalid content, viewport, and overlap values', () => {
    expect(() => planScrollStops(0, 600)).toThrow(RangeError);
    expect(() => planScrollStops(Number.NaN, 600)).toThrow(RangeError);
    expect(() => planScrollStops(5000, 0)).toThrow(RangeError);
    expect(() => planScrollStops(5000, 600, -1)).toThrow(RangeError);
    expect(() => planScrollStops(5000, 600, 600)).toThrow(RangeError);
    expect(() => planScrollStops(5000, 600, 700)).toThrow(RangeError);
  });
});

describe('vertical stitch planning', () => {
  it('plans a single viewport and covers it with one full slice', () => {
    const plan = planVerticalStitch(metrics({ bitmapWidthPx: 1600, bitmapHeightPx: 1200 }));
    expect(plan.pixelWidth).toBe(1600);
    expect(plan.pixelHeight).toBe(1200);
    expect(plan.stops).toEqual([0]);
    const placed = placeVerticalSlices(plan, slicesAt(plan));
    expect(placed.placements).toEqual([
      { index: 0, actualScrollY: 0, sourceTop: 0, destinationTop: 0, width: 1600, height: 1200 },
    ]);
    expect(placed.gaps).toEqual([]);
    expect(verifyVerticalCoverage(plan, placed.placements)).toMatchObject({
      ok: true,
      coveredHeight: 1200,
      gaps: [],
      overlaps: [],
      outOfBounds: false,
    });
  });

  it('plans a long vertical page at DPR 2 with overlap cropping and full coverage', () => {
    const plan = planVerticalStitch(
      metrics({ bitmapWidthPx: 1600, bitmapHeightPx: 1200, contentHeightCss: 5000 }),
    );
    expect(plan.scale).toEqual({ x: 2, y: 2 });
    expect(plan.pixelWidth).toBe(1600);
    expect(plan.pixelHeight).toBe(10000);
    expect(plan.stops).toHaveLength(9);
    const placed = placeVerticalSlices(plan, slicesAt(plan));
    expect(placed.gaps).toEqual([]);
    expect(placed.coveredUntil).toBe(10000);
    expect(placed.placements[0]).toEqual({
      index: 0,
      actualScrollY: 0,
      sourceTop: 0,
      destinationTop: 0,
      width: 1600,
      height: 1200,
    });
    expect(placed.placements[1]).toEqual({
      index: 1,
      actualScrollY: 584,
      sourceTop: 32,
      destinationTop: 1200,
      width: 1600,
      height: 1168,
    });
    const last = placed.placements.at(-1);
    expect(last).toMatchObject({ destinationTop: 9376, sourceTop: 576, height: 624 });
    expect((last?.destinationTop ?? 0) + (last?.height ?? 0)).toBe(10000);
    for (let i = 1; i < placed.placements.length; i += 1) {
      const previous = placed.placements[i - 1];
      const current = placed.placements[i];
      expect(current?.destinationTop).toBe(
        (previous?.destinationTop ?? 0) + (previous?.height ?? 0),
      );
    }
    const coverage = verifyVerticalCoverage(plan, placed.placements);
    expect(coverage.ok).toBe(true);
    expect(coverage.coveredHeight).toBe(10000);
  });

  it('handles an uneven final stride at fractional scale', () => {
    const plan = planVerticalStitch(
      metrics({
        bitmapWidthPx: 1000,
        bitmapHeightPx: 750,
        contentHeightCss: 3333,
      }),
    );
    expect(plan.scale).toEqual({ x: 1.25, y: 1.25 });
    expect(plan.stops).toEqual([0, 584, 1168, 1752, 2336, 2733]);
    expect(plan.pixelHeight).toBe(4166);
    const placed = placeVerticalSlices(plan, slicesAt(plan));
    expect(placed.gaps).toEqual([]);
    expect(placed.coveredUntil).toBe(4166);
    for (const placement of placed.placements) {
      expect(Number.isInteger(placement.sourceTop)).toBe(true);
      expect(Number.isInteger(placement.destinationTop)).toBe(true);
      expect(Number.isInteger(placement.height)).toBe(true);
      expect(placement.height).toBeGreaterThan(0);
    }
    const last = placed.placements.at(-1);
    expect((last?.destinationTop ?? 0) + (last?.height ?? 0)).toBe(4166);
    expect(verifyVerticalCoverage(plan, placed.placements).ok).toBe(true);
  });

  it('places slices from actual observed offsets instead of requested stops', () => {
    const plan = planVerticalStitch(
      metrics({
        bitmapWidthPx: 1000,
        bitmapHeightPx: 750,
        contentHeightCss: 3333,
      }),
    );
    const clamped = plan.stops.map((stop, index) => ({
      index,
      actualScrollY: index === 0 ? 0 : stop - 0.4,
    }));
    const placed = placeVerticalSlices(plan, clamped);
    expect(placed.gaps).toEqual([]);
    expect(placed.placements[1]?.actualScrollY).toBe(583.6);
    expect(placed.placements[1]?.sourceTop).toBe(20);
    expect(verifyVerticalCoverage(plan, placed.placements).ok).toBe(true);
    expect(placed.coveredUntil).toBe(4166);
  });

  it('crops overlaps, skips redundant slices, and keeps full coverage', () => {
    const plan = planVerticalStitch(
      metrics({
        viewportWidthCss: 100,
        viewportHeightCss: 100,
        bitmapWidthPx: 100,
        bitmapHeightPx: 100,
        contentHeightCss: 250,
        overlapCssPx: 20,
      }),
    );
    expect(plan.stops).toEqual([0, 80, 150]);
    expect(plan.pixelHeight).toBe(250);
    const placed = placeVerticalSlices(plan, [
      { index: 0, actualScrollY: 0 },
      { index: 1, actualScrollY: 80 },
      { index: 2, actualScrollY: 150 },
    ]);
    expect(placed.placements).toEqual<SlicePlacement[]>([
      { index: 0, actualScrollY: 0, sourceTop: 0, destinationTop: 0, width: 100, height: 100 },
      { index: 1, actualScrollY: 80, sourceTop: 20, destinationTop: 100, width: 100, height: 80 },
      { index: 2, actualScrollY: 150, sourceTop: 30, destinationTop: 180, width: 100, height: 70 },
    ]);
    expect(verifyVerticalCoverage(plan, placed.placements).ok).toBe(true);

    const withRedundant = placeVerticalSlices(plan, [
      { index: 0, actualScrollY: 0 },
      { index: 1, actualScrollY: 50 },
      { index: 2, actualScrollY: 0 },
      { index: 3, actualScrollY: 150 },
    ]);
    expect(withRedundant.placements.map((placement) => placement.index)).toEqual([0, 1, 3]);
    expect(withRedundant.placements[1]).toMatchObject({
      sourceTop: 50,
      destinationTop: 100,
      height: 50,
    });
    expect(withRedundant.gaps).toEqual([]);
    expect(verifyVerticalCoverage(plan, withRedundant.placements).ok).toBe(true);
  });

  it('clips the final slice to the output height when the viewport extends past the page', () => {
    const plan = planVerticalStitch(
      metrics({
        viewportWidthCss: 100,
        viewportHeightCss: 100,
        bitmapWidthPx: 100,
        bitmapHeightPx: 100,
        contentHeightCss: 250,
        overlapCssPx: 20,
      }),
    );
    const state = cropVerticalSlice(plan, { index: 2, actualScrollY: 180 }, 180);
    expect(state.placement).toMatchObject({ destinationTop: 180, sourceTop: 0, height: 70 });
    expect(state.coveredUntil).toBe(250);
    expect(state.gap).toBeNull();
  });

  it('reports a gap when slices skip rows and a missing bottom strip when coverage stops early', () => {
    const plan = planVerticalStitch(
      metrics({
        viewportWidthCss: 100,
        viewportHeightCss: 100,
        bitmapWidthPx: 100,
        bitmapHeightPx: 100,
        contentHeightCss: 250,
        overlapCssPx: 20,
      }),
    );
    const jumped = placeVerticalSlices(plan, [
      { index: 0, actualScrollY: 0 },
      { index: 1, actualScrollY: 200 },
    ]);
    expect(jumped.gaps).toEqual([{ start: 100, end: 200 }]);
    const jumpReport = verifyVerticalCoverage(plan, jumped.placements);
    expect(jumpReport.ok).toBe(false);
    expect(jumpReport.gaps).toEqual([{ start: 100, end: 200 }]);
    expect(jumpReport.coveredHeight).toBe(150);

    const short = placeVerticalSlices(plan, [
      { index: 0, actualScrollY: 0 },
      { index: 1, actualScrollY: 80 },
    ]);
    expect(short.gaps).toEqual([]);
    expect(short.coveredUntil).toBe(180);
    const shortReport = verifyVerticalCoverage(plan, short.placements);
    expect(shortReport.ok).toBe(false);
    expect(shortReport.gaps).toEqual([{ start: 180, end: 250 }]);
    expect(shortReport.coveredHeight).toBe(180);
  });

  it('detects a one-pixel bottom gap from a clamped final observed offset', () => {
    const plan = planVerticalStitch(
      metrics({ bitmapWidthPx: 1000, bitmapHeightPx: 750, contentHeightCss: 3333 }),
    );
    const slices = slicesAt(plan).map((slice, index, all) =>
      index === all.length - 1 ? { ...slice, actualScrollY: 2732 } : slice,
    );
    const placed = placeVerticalSlices(plan, slices);
    const report = verifyVerticalCoverage(plan, placed.placements);
    expect(report.ok).toBe(false);
    expect(report.gaps).toEqual([{ start: 4165, end: 4166 }]);
  });

  it('fails closed on overlapping, out-of-bounds, or wrong-width placements', () => {
    const plan = { pixelWidth: 100, pixelHeight: 250 };
    const base: SlicePlacement = {
      index: 0,
      actualScrollY: 0,
      sourceTop: 0,
      destinationTop: 0,
      width: 100,
      height: 100,
    };
    const duplicate = verifyVerticalCoverage(plan, [base, { ...base, index: 1 }]);
    expect(duplicate.ok).toBe(false);
    expect(duplicate.overlaps).toEqual([{ start: 0, end: 100 }]);
    expect(duplicate.gaps).toEqual([{ start: 100, end: 250 }]);

    const overflow = verifyVerticalCoverage(plan, [{ ...base, destinationTop: 240, height: 20 }]);
    expect(overflow.ok).toBe(false);
    expect(overflow.outOfBounds).toBe(true);

    const wrongWidth = verifyVerticalCoverage(plan, [{ ...base, width: 99, height: 250 }]);
    expect(wrongWidth.ok).toBe(false);
    expect(wrongWidth.outOfBounds).toBe(true);
  });

  it('accepts complete placements in any order and rejects an empty placement list', () => {
    const plan = planVerticalStitch(
      metrics({
        viewportWidthCss: 100,
        viewportHeightCss: 100,
        bitmapWidthPx: 100,
        bitmapHeightPx: 100,
        contentHeightCss: 250,
        overlapCssPx: 20,
      }),
    );
    const placed = placeVerticalSlices(plan, slicesAt(plan));
    expect(verifyVerticalCoverage(plan, [...placed.placements].reverse()).ok).toBe(true);
    const empty = verifyVerticalCoverage(plan, []);
    expect(empty.ok).toBe(false);
    expect(empty.gaps).toEqual([{ start: 0, end: 250 }]);
  });

  it('rejects invalid slice and coverage inputs', () => {
    const plan = planVerticalStitch(metrics());
    expect(() => cropVerticalSlice(plan, { index: -1, actualScrollY: 0 }, 0)).toThrow(RangeError);
    expect(() => cropVerticalSlice(plan, { index: 0, actualScrollY: -1 }, 0)).toThrow(RangeError);
    expect(() => cropVerticalSlice(plan, { index: 0, actualScrollY: 0 }, -1)).toThrow(RangeError);
    expect(() => cropVerticalSlice(plan, { index: 0, actualScrollY: 0 }, 601)).toThrow(RangeError);
    expect(() => cropVerticalSlice(plan, { index: 0, actualScrollY: 0 }, 1.5)).toThrow(RangeError);
  });
});

describe('capture budget guard', () => {
  it('pins the provisional M1 limits', () => {
    expect(M1_CAPTURE_LIMITS).toEqual({
      maxDimensionPx: 16_384,
      maxTotalPixels: 64_000_000,
      maxRgbaBytes: 256_000_000,
    });
  });

  it('accepts tall pages inside all limits and reports the peak-memory estimate', () => {
    const result = checkCaptureBudget({
      pixelWidth: 1280,
      pixelHeight: 10000,
      slicePixelWidth: 1280,
      slicePixelHeight: 600,
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.estimate).toEqual({
        pixelWidth: 1280,
        pixelHeight: 10000,
        totalPixels: 12_800_000,
        slicePixels: 768_000,
        outputRgbaBytes: 51_200_000,
        sliceRgbaBytes: 3_072_000,
        estimatedPeakRgbaBytes: 108_544_000,
        limits: M1_CAPTURE_LIMITS,
      });
    }
    expect(
      checkCaptureBudget({
        pixelWidth: 1280,
        pixelHeight: 16_384,
        slicePixelWidth: 1280,
        slicePixelHeight: 600,
      }).ok,
    ).toBe(true);
  });

  it('rejects oversized dimensions with PAGE_TOO_LARGE', () => {
    const result = checkCaptureBudget({
      pixelWidth: 16_385,
      pixelHeight: 1,
      slicePixelWidth: 1,
      slicePixelHeight: 1,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.code).toBe('PAGE_TOO_LARGE');
      expect(result.violations).toEqual(['DIMENSION_LIMIT']);
      expect(result.failure).toEqual(toJobFailure('PAGE_TOO_LARGE'));
      expect(result.failure.recovery).toBe(
        'Capture a shorter page, or split it into smaller pages.',
      );
    }
  });

  it('reports pixel-count and peak-memory violations together for large square pages', () => {
    const result = checkCaptureBudget({
      pixelWidth: 8192,
      pixelHeight: 8192,
      slicePixelWidth: 8192,
      slicePixelHeight: 600,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.violations).toEqual(['PIXEL_COUNT_LIMIT', 'PEAK_MEMORY_LIMIT']);
      expect(result.estimate.totalPixels).toBe(67_108_864);
      expect(result.estimate.estimatedPeakRgbaBytes).toBeGreaterThan(256_000_000);
    }
  });

  it('rejects pages that pass pixel-count limits but exceed the conservative peak-memory budget', () => {
    const result = checkCaptureBudget({
      pixelWidth: 4000,
      pixelHeight: 8000,
      slicePixelWidth: 4000,
      slicePixelHeight: 500,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.violations).toEqual(['PEAK_MEMORY_LIMIT']);
      expect(result.estimate.totalPixels).toBe(32_000_000);
      expect(result.estimate.estimatedPeakRgbaBytes).toBe(272_000_000);
    }
  });

  it('applies the peak-memory limit as an inclusive boundary', () => {
    const exact = checkCaptureBudget({
      pixelWidth: 4000,
      pixelHeight: 7000,
      slicePixelWidth: 4000,
      slicePixelHeight: 1000,
    });
    expect(exact.ok).toBe(true);
    if (exact.ok) expect(exact.estimate.estimatedPeakRgbaBytes).toBe(256_000_000);

    const onePixelOver = checkCaptureBudget({
      pixelWidth: 4000,
      pixelHeight: 7000,
      slicePixelWidth: 4000,
      slicePixelHeight: 1001,
    });
    expect(onePixelOver.ok).toBe(false);
    if (!onePixelOver.ok) {
      expect(onePixelOver.violations).toEqual(['PEAK_MEMORY_LIMIT']);
      expect(onePixelOver.estimate.estimatedPeakRgbaBytes).toBe(256_032_000);
    }
  });

  it('estimates budgets and rejects invalid dimensions', () => {
    expect(
      estimateCaptureBudget({
        pixelWidth: 1,
        pixelHeight: 1,
        slicePixelWidth: 1,
        slicePixelHeight: 1,
      }),
    ).toMatchObject({ totalPixels: 1, outputRgbaBytes: 4, estimatedPeakRgbaBytes: 16 });
    expect(() =>
      checkCaptureBudget({
        pixelWidth: 0,
        pixelHeight: 1,
        slicePixelWidth: 1,
        slicePixelHeight: 1,
      }),
    ).toThrow(RangeError);
    expect(() =>
      checkCaptureBudget({
        pixelWidth: 1,
        pixelHeight: 1.5,
        slicePixelWidth: 1,
        slicePixelHeight: 1,
      }),
    ).toThrow(RangeError);
    expect(() =>
      checkCaptureBudget({
        pixelWidth: 1,
        pixelHeight: 1,
        slicePixelWidth: -1,
        slicePixelHeight: 1,
      }),
    ).toThrow(RangeError);
  });

  it('covers the tall-page fixture dimensions end to end within budget', () => {
    const plan = planVerticalStitch(metrics({ bitmapWidthPx: 1280, contentHeightCss: 10769 }));
    expect(plan.stops).toHaveLength(19);
    expect(plan.pixelHeight).toBe(10769);
    const placed = placeVerticalSlices(plan, slicesAt(plan));
    expect(verifyVerticalCoverage(plan, placed.placements).ok).toBe(true);
    const budget = checkCaptureBudget({
      pixelWidth: plan.pixelWidth,
      pixelHeight: plan.pixelHeight,
      slicePixelWidth: 1280,
      slicePixelHeight: 600,
    });
    expect(budget.ok).toBe(true);
    if (budget.ok) expect(budget.estimate.estimatedPeakRgbaBytes).toBe(116_418_560);
  });
});
