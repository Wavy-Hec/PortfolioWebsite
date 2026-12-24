// What the sketch and its dial share: line drawings in one ink.
const DPR = Math.min(2, devicePixelRatio);
export const DOTTED = [1.5, 3.5];

// sizes a canvas in CSS pixels and puts its corner at left, top of the drawing
export function fit(ctx, ink, width, height, left = 0, top = 0) {
  ctx.canvas.width = Math.round(width * DPR);
  ctx.canvas.height = Math.round(height * DPR);
  ctx.setTransform(DPR, 0, 0, DPR, -left * DPR, -top * DPR);
  ctx.strokeStyle = ink;
  ctx.fillStyle = ink;
  ctx.lineCap = 'round';
}
