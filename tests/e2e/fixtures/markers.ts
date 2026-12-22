/** Deterministic geometry, marker colors, and expected sample rows shared by fixtures and specs. */

export const FIXTURE_VIEWPORT = { width: 800, height: 600 } as const;
export const FIXTURE_BACKGROUND_RGB: readonly [number, number, number] = [16, 24, 40];
export const FIXTURE_BACKGROUND_CSS = '#101828';
export const FIXTURE_SAMPLE_X = 400;

/** Every 1-px fixture row gets a distinct RGB value so any shifted row fails comparison. */
export function rowColor(y: number): readonly [number, number, number] {
  return [(y * 37 + 11) % 251, (y * 73 + 29) % 241, (y * 13 + 7) % 239];
}

export interface FixtureCase {
  readonly name: string;
  readonly path: string;
  readonly contentHeight: number;
  readonly pixelHeight: number;
  /** Scroll stops planned for the 800x600 viewport with a 16 px overlap. */
  readonly stops: readonly number[];
  /** Output rows where the next stitched slice begins writing (seams). */
  readonly seams: readonly number[];
}

export const ONE_VIEWPORT: FixtureCase = {
  name: 'one-viewport',
  path: '/fixtures/one-viewport',
  contentHeight: 420,
  pixelHeight: 600,
  stops: [0],
  seams: [],
};

export const LONG_VERTICAL: FixtureCase = {
  name: 'long-vertical',
  path: '/fixtures/long-vertical',
  contentHeight: 3000,
  pixelHeight: 3000,
  stops: [0, 584, 1168, 1752, 2336, 2400],
  seams: [600, 1184, 1768, 2352, 2936],
};

export const UNEVEN_FINAL_STRIDE: FixtureCase = {
  name: 'uneven-final-stride',
  path: '/fixtures/uneven-final-stride',
  contentHeight: 1800,
  pixelHeight: 1800,
  stops: [0, 584, 1168, 1200],
  seams: [600, 1184, 1768],
};

export const FIXTURE_CASES: readonly FixtureCase[] = [
  ONE_VIEWPORT,
  LONG_VERTICAL,
  UNEVEN_FINAL_STRIDE,
];

/** Path of the second page used for tab-switch and navigation tests (one 600 px viewport). */
export const OTHER_FIXTURE_PATH = '/fixtures/other';

export function expectedRowRgb(
  y: number,
  contentHeight: number,
): readonly [number, number, number] {
  return y >= 0 && y < contentHeight ? rowColor(y) : FIXTURE_BACKGROUND_RGB;
}

/** Top rows, seam neighbors, scroll stops, and bottom-stripe rows that every capture must match. */
export function sampleRows(testCase: FixtureCase): number[] {
  const rows = new Set<number>([0, 1, testCase.pixelHeight - 2, testCase.pixelHeight - 1]);
  if (testCase.contentHeight < testCase.pixelHeight) {
    rows.add(testCase.contentHeight - 1);
    rows.add(testCase.contentHeight);
  }
  for (const seam of testCase.seams) {
    rows.add(seam - 1);
    rows.add(seam);
    rows.add(seam + 1);
  }
  for (const stop of testCase.stops) rows.add(stop);
  return [...rows].filter((y) => y >= 0 && y < testCase.pixelHeight).sort((a, b) => a - b);
}
