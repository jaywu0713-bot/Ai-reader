import { draw } from "./paint";

self.onmessage = ({ data: { light, color } }) => {
  const canvas = new OffscreenCanvas(1, 1);
  draw(canvas, 0, true, light, color);
  const frame = canvas.transferToImageBitmap();
  self.postMessage(frame, { transfer: [frame] });
};
