import { useEffect, useRef } from "react";
import type { SourceCategory } from "../types";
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
    if (ref.current)
      draw(
        ref.current,
        palette[category][0],
        hero,
        light,
        tint(category, light),
      );
  }, [category, hero, light]);
  return <canvas ref={ref} aria-hidden="true" />;
}
const { PI, cos, sin, sqrt, hypot } = Math,
  T = PI * 2;

function mesh(ctx: CanvasRenderingContext2D, hero: boolean, light: boolean) {
  // Sample a continuous tube with a rotating cross-section. Draw the surface from back to front.
  const n = hero ? 520 : 240,
    m = hero ? 140 : 76,
    cloud = [],
    r = hero ? 49 : 21;
  const point = (t: number) => [
    sin(t) + 2 * sin(2 * t),
    cos(t) - 2 * cos(2 * t),
    -sin(3 * t),
  ];
  for (let i = 0; i < n; i++) {
    const u = (T * i) / n,
      p = point(u),
      v = point(u + 0.001).map((a, j) => a - p[j]),
      s = hypot(...v);
    const [dx, dy, dz] = v.map((a) => a / s),
      a = hypot(dx, dy),
      ex = -dy / a,
      ey = dx / a;
    for (let j = 0; j < m; j++) {
      const h = (T * j) / m + u * 2,
        w = 0.82 + 0.1 * cos(u * 3 + 0.5);
      let X = cos(h) * ex - dz * ey * sin(h),
        Y = cos(h) * ey + dz * ex * sin(h),
        Z = a * sin(h);
      let x = p[0] + X * w,
        y = p[1] + Y * w,
        z = p[2] + Z * w;
      const A = 0.38,
        B = -0.29;
      [y, z] = [cos(A) * y - sin(A) * z, sin(A) * y + cos(A) * z];
      [Y, Z] = [cos(A) * Y - sin(A) * Z, sin(A) * Y + cos(A) * Z];
      [x, y] = [cos(B) * x - sin(B) * y, sin(B) * x + cos(B) * y];
      [X, Y] = [cos(B) * X - sin(B) * Y, sin(B) * X + cos(B) * Y];
      const shine = Math.max(0, -0.38 * X - 0.73 * Y + 0.55 * Z),
        edge = 1 - Math.abs(Z);
      const intensity = Math.max(
        0.05,
        Math.min(
          1,
          0.25 +
            0.12 * z +
            0.63 * shine +
            0.4 * edge +
            0.11 * sin(h * 5 + u * 3),
        ),
      );
      cloud.push([x * r, y * r + r * 0.35, z, intensity, Z, j]);
    }
  }
  cloud.sort((a, b) => a[2] - b[2]);
  const colors = Array.from({ length: 32 }, (_, i) => {
    const k = i / 31;
    return light
      ? "rgb(" + [5, Math.round(68 + 110 * k), Math.round(75 + 100 * k)] + ")"
      : "rgb(" +
          [
            Math.round(9 + 180 * k ** 3),
            Math.round(65 + 190 * k),
            Math.round(100 + 122 * k),
          ] +
          ")";
  });
  for (const [x, y, z, k, f, j] of cloud) {
    const l = f < 0 ? 0.39 : 1;
    ctx.globalAlpha = light ? 0.48 : 0.3 + 0.55 * k;
    const d = (hero ? 1.25 : 1.01) * (1 + 0.13 * z) * (j % 10 === 0 ? 1.36 : 1);
    ctx.fillStyle = colors[Math.round(31 * l * k)];
    ctx.fillRect(x - d / 2, y - d / 2, d, d);
  }
  ctx.globalAlpha = 1;
}
function draw(
  c: HTMLCanvasElement,
  id: number,
  hero: boolean,
  light: boolean,
  tint: string,
) {
  const w = hero ? 660 : 200,
    h = hero ? 440 : 180;
  c.width = w * 2;
  c.height = h * 2;
  const g = c.getContext("2d")!;
  g.scale(2, 2);
  g.translate(w / 2, h / 2);
  function line(x: number, y: number, X: number, Y: number) {
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(X, Y);
    g.stroke();
  }
  function ring(x: number, y: number, r: number, ry = r, theta = 0) {
    g.beginPath();
    g.ellipse(x, y, r, ry, theta, 0, T);
    g.stroke();
  }
  if (hero) {
    let seed = 50;
    const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    g.fillStyle = tint;
    for (let i = 0; i < 630; i++) {
      const x = rand() * 620 - 310,
        y = rand() * 408 - 204,
        d = 0.45 + rand() ** 5 * 1.7;
      g.globalAlpha = (1 - Math.abs(x) / 320) * (0.18 + rand() * 0.8);
      g.fillRect(x, y, d, d);
    }
    g.strokeStyle = tint;
    g.lineWidth = 0.8;
    g.globalAlpha = 0.19;
    ring(0, 0, 187);
    g.setLineDash([1, 6]);
    ring(0, 0, 209);
    g.setLineDash([]);
    for (let i = 0; i < 120; i++) {
      g.rotate(T / 120);
      line(0, 197, 0, i % 10 === 0 ? 206 : 200);
    }
    g.globalAlpha = 0.36;
    g.lineWidth = 0.7;
    ring(0, 0, 284, 104, -0.41);
    g.globalAlpha = 0.6;
    for (const [x, y] of [
      [-242, -124],
      [246, -141],
      [-239, 145],
      [234, 76],
    ]) {
      line(x - 4, y, x + 4, y);
      line(x, y - 4, x, y + 4);
    }
    g.globalAlpha = 1;
    g.shadowColor = tint;
    g.shadowBlur = 12;
    for (const a of [2.72, 5.94, 0.48]) {
      g.save();
      g.rotate(-0.41);
      g.beginPath();
      g.arc(284 * cos(a), 104 * sin(a), 2.5, 0, T);
      g.fill();
      g.restore();
    }
    g.shadowBlur = 0;
  }
  if (id === 0) {
    mesh(g, hero, light);
  } else {
    if (hero) g.scale(2.27, 2.27);
    g.lineWidth = 0.85;
    g.strokeStyle = tint;
    g.fillStyle = tint;
    if (id === 1) {
      g.transform(1, 0.04, 0, 1, 0, 0);
      for (let j = 0; j < 5; j++) {
        const y = 35 - j * 18;
        g.beginPath();
        g.moveTo(-64, y - 2);
        g.lineTo(-3, y - 34);
        g.lineTo(64, y - 6);
        g.lineTo(2, y + 30);
        g.closePath();
        const gr = g.createLinearGradient(-64, 0, 60, 0);
        gr.addColorStop(0, tint + "aa");
        gr.addColorStop(0.42, tint + "1a");
        gr.addColorStop(0.83, tint + "35");
        gr.addColorStop(1, tint + "bb");
        g.fillStyle = gr;
        g.globalAlpha = 0.82;
        g.fill();
        g.stroke();
        g.globalAlpha = 0.28;
        for (let k = 0; k < 20; k++) {
          let x = k / 20;
          line(-64 + 61 * x, y - 2 - 32 * x, 2 + 62 * x, y + 30 - 36 * x);
        }
        g.globalAlpha = 0.64;
        line(-64, y, 2, y + 32);
        line(2, y + 32, 64, y - 4);
      }
    } else if (id === 2) {
      g.rotate(-0.72);
      for (let j = 0; j < 100; j++) {
        let a = (j * T) / 100;
        g.globalAlpha = 0.4 + 0.34 * cos(a);
        ring(46 * cos(a), 29 * sin(a), 24 + 5 * sin(2 * a), 34, a);
      }
    } else if (id === 3) {
      g.rotate(0.45);
      for (let j = 0; j < 13; j++) {
        const x = 9.6 * (j - 6),
          r = sqrt(65 * 65 - x * x);
        g.globalAlpha = 0.55;
        ring(x, 0, r * 0.33, r);
        g.globalAlpha = 0.16;
        g.fill();
        g.globalAlpha = 0.25;
        ring(x + 2, 0, r * 0.33, r);
      }
    } else if (id === 4) {
      for (let i = 0; i < 48; i++) {
        g.globalAlpha = 0.67;
        g.beginPath();
        g.moveTo(-71, 38 - i * 1.6);
        g.bezierCurveTo(-32, -145 + i * 4, 30, 147 - i * 4, 71, -38 + i * 1.6);
        g.stroke();
      }
    } else if (id === 5) {
      for (let i = 0; i < 58; i++) {
        g.rotate(0.032);
        g.globalAlpha = 0.55;
        g.strokeRect(
          -51 + i * 0.62,
          -51 + i * 0.62,
          102 - i * 1.24,
          102 - i * 1.24,
        );
      }
    } else {
      for (let i = 0; i < 65; i++) {
        g.globalAlpha = 0.55;
        ring(0, 0, 68, 19 + 9 * sin(i * 0.2), (i * PI) / 65);
      }
    }
  }
}
