/** How a flat canvas is made. */
export interface FlatOptions {
  /**
   * What is drawn goes to the screen without waiting for the rest of the page, where the browser can do that. Others take no
   * notice. The picture may tear, and each one must cover the whole canvas in one go. Try it on the devices you care about.
   */
  lowDelay?: boolean;
  /** What is under the canvas shows where nothing is drawn. It usually does, but not with `lowDelay`, as nothing of the page may then lie over such a canvas. */
  seeThrough?: boolean;
}

/** The pen for a flat canvas. Call it before anything else draws there: how a canvas is made can not be changed later. */
export function flat(canvas: HTMLCanvasElement, { lowDelay = false, seeThrough = !lowDelay }: FlatOptions = {}): CanvasRenderingContext2D {
  const g = canvas.getContext('2d', { alpha: seeThrough, desynchronized: lowDelay });
  if (!g) throw new Error('this canvas can not be drawn on in 2D');
  return g;
}
