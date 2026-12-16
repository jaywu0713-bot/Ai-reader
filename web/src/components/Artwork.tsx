import { draw } from "./paint";
import { useEffect, useRef } from "react";
import type { SourceCategory } from "../types";
const covers = new Map<boolean, ImageBitmap>();
const palette = {
  community: [0, "#6ae9bd", "#007056"],
  opensource: [1, "#5ce5bd", "#007253"],
  research: [2, "#ba9bff", "#6743bb"],
  jobs: [3, "#ffaf7d", "#ab4d16"],
  learning: [4, "#7cbbff", "#215faf"],
  company: [5, "#ff96aa", "#b93656"],
  media: [6, "#e4ce78", "#86650c"],
} as const;
export function tint(category: SourceCategory, light: boolean) {
  return palette[category][light ? 2 : 1];
}
export function Artwork({
  category,
  hero = false,
  light,
}: {
  category: SourceCategory;
  hero?: boolean;
  light: boolean;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current!;
    const color = tint(category, light);
    const paint = () => draw(canvas, palette[category][0], hero, light, color);
    if (
      !hero ||
      category !== "community" ||
      typeof OffscreenCanvas === "undefined"
    ) {
      paint();
      return;
    }
    function display(frame: ImageBitmap) {
      canvas.width = frame.width;
      canvas.height = frame.height;
      canvas.getContext("2d")?.drawImage(frame, 0, 0);
    }
    const cached = covers.get(light);
    if (cached) {
      display(cached);
      return;
    }
    try {
      const worker = new Worker(new URL("./cover.worker.ts", import.meta.url), {
        type: "module",
      });
      worker.onmessage = ({ data }) => {
        covers.set(light, data);
        display(data);
        worker.terminate();
      };
      worker.onerror = () => {
        worker.terminate();
        paint();
      };
      worker.postMessage({ light, color });
      return () => worker.terminate();
    } catch {
      paint();
    }
  }, [category, light, hero]);
  return <canvas ref={ref} aria-hidden="true" />;
}
