import { CaptureJobError } from '../capture/errors';
import { checkCaptureBudget, verifyVerticalCoverage } from './budget';
import { cropVerticalSlice, type SlicePlacement, type VerticalStitchPlan } from './geometry';

export interface CompositorBitmap {
  readonly width: number;
  readonly height: number;
  close(): void;
}

export interface CompositorContext {
  drawImage(
    image: CompositorBitmap,
    sx: number,
    sy: number,
    sw: number,
    sh: number,
    dx: number,
    dy: number,
    dw: number,
    dh: number,
  ): void;
}

export interface CompositorSurface {
  getContext(contextId: '2d', options?: { alpha?: boolean }): CompositorContext | null;
  convertToBlob(options: { type: string }): Promise<Blob>;
}

export type CompositorSurfaceFactory = (width: number, height: number) => CompositorSurface;

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] as const;

/** Worker-first surface: OffscreenCanvas inside the MV3 service worker. */
export const createOffscreenSurface: CompositorSurfaceFactory = (width, height) => {
  const canvas = new OffscreenCanvas(width, height);
  return {
    getContext(contextId, options) {
      return canvas.getContext(contextId, options) as unknown as CompositorContext | null;
    },
    convertToBlob(options) {
      return canvas.convertToBlob(options);
    },
  };
};

export async function hasPngSignature(blob: Blob): Promise<boolean> {
  try {
    const header = new Uint8Array(await blob.slice(0, PNG_SIGNATURE.length).arrayBuffer());
    return (
      header.length === PNG_SIGNATURE.length &&
      PNG_SIGNATURE.every((byte, index) => header[index] === byte)
    );
  } catch {
    return false;
  }
}

export interface PngCompositorOptions {
  surfaceFactory?: CompositorSurfaceFactory;
}

export interface CompositorResult {
  blob: Blob;
  placements: SlicePlacement[];
}

/**
 * Incremental vertical PNG compositor. The budget is checked before the output
 * surface is allocated, every bitmap is closed right after drawing, and the
 * final image is only encoded when coverage of [0, pixelHeight) is complete.
 */
export class PngCompositor {
  readonly #plan: VerticalStitchPlan;
  readonly #surface: CompositorSurface;
  readonly #context: CompositorContext;
  readonly #placements: SlicePlacement[] = [];
  #coveredUntil = 0;
  #sliceCount = 0;
  #finished = false;

  constructor(plan: VerticalStitchPlan, options: PngCompositorOptions = {}) {
    const budget = checkCaptureBudget({
      pixelWidth: plan.pixelWidth,
      pixelHeight: plan.pixelHeight,
      slicePixelWidth: plan.sliceWidthPx,
      slicePixelHeight: plan.sliceHeightPx,
    });
    if (!budget.ok) throw new CaptureJobError(budget.code);
    const factory = options.surfaceFactory ?? createOffscreenSurface;
    this.#plan = plan;
    let surface: CompositorSurface;
    let context: CompositorContext | null;
    try {
      surface = factory(plan.pixelWidth, plan.pixelHeight);
      context = surface.getContext('2d', { alpha: false });
    } catch (error) {
      throw new CaptureJobError('ENCODE_FAILED', { cause: error });
    }
    if (context === null) throw new CaptureJobError('ENCODE_FAILED');
    this.#surface = surface;
    this.#context = context;
  }

  get placements(): readonly SlicePlacement[] {
    return this.#placements;
  }

  /** Draw one slice using its actual observed scroll offset. The bitmap is always closed. */
  addSlice(bitmap: CompositorBitmap, actualScrollY: number): SlicePlacement | null {
    if (this.#finished) {
      bitmap.close();
      throw new Error('Compositor is already finished');
    }
    try {
      if (bitmap.width !== this.#plan.sliceWidthPx || bitmap.height !== this.#plan.sliceHeightPx) {
        throw new CaptureJobError('PAGE_CHANGED');
      }
      const crop = cropVerticalSlice(
        this.#plan,
        { index: this.#sliceCount, actualScrollY },
        this.#coveredUntil,
      );
      this.#sliceCount += 1;
      this.#coveredUntil = crop.coveredUntil;
      if (crop.placement === null) return null;
      const placement = crop.placement;
      this.#context.drawImage(
        bitmap,
        0,
        placement.sourceTop,
        placement.width,
        placement.height,
        0,
        placement.destinationTop,
        placement.width,
        placement.height,
      );
      this.#placements.push(placement);
      return placement;
    } catch (error) {
      if (error instanceof CaptureJobError) throw error;
      throw new CaptureJobError('ENCODE_FAILED', { cause: error });
    } finally {
      bitmap.close();
    }
  }

  /** Verify full coverage and encode the validated PNG. */
  async finish(): Promise<CompositorResult> {
    if (this.#finished) throw new Error('Compositor is already finished');
    this.#finished = true;
    if (!verifyVerticalCoverage(this.#plan, this.#placements).ok) {
      throw new CaptureJobError('PAGE_CHANGED');
    }
    let blob: Blob;
    try {
      blob = await this.#surface.convertToBlob({ type: 'image/png' });
    } catch (error) {
      throw new CaptureJobError('ENCODE_FAILED', { cause: error });
    }
    if (blob.size <= 0 || !(await hasPngSignature(blob))) {
      throw new CaptureJobError('ENCODE_FAILED');
    }
    return { blob, placements: [...this.#placements] };
  }
}
