import { createCanvas } from "@napi-rs/canvas";
import { writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const publicDir = join(dirname(fileURLToPath(import.meta.url)), "..", "public");
const GREEN = "#006837";
const PAPER = "#f5f5f4";
const INK = "#1c1917";

function roundRect(ctx, x, y, width, height, radius) {
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + width, y, x + width, y + height, radius);
  ctx.arcTo(x + width, y + height, x, y + height, radius);
  ctx.arcTo(x, y + height, x, y, radius);
  ctx.arcTo(x, y, x + width, y, radius);
  ctx.closePath();
}

function drawPin(ctx, x, y, scale) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  ctx.fillStyle = "#ffffff";
  ctx.beginPath();
  ctx.moveTo(0, -18);
  ctx.bezierCurveTo(-12, -18, -18, -10, -18, -2);
  ctx.bezierCurveTo(-18, 10, 0, 22, 0, 22);
  ctx.bezierCurveTo(0, 22, 18, 10, 18, -2);
  ctx.bezierCurveTo(18, -10, 12, -18, 0, -18);
  ctx.fill();
  ctx.fillStyle = "#dc2626";
  ctx.beginPath();
  ctx.arc(0, -4, 5.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawContours(ctx, width, height) {
  ctx.save();
  ctx.strokeStyle = "rgba(28, 25, 23, 0.07)";
  ctx.lineWidth = 2;
  for (let index = 0; index < 9; index += 1) {
    const y = 36 + index * 68;
    ctx.beginPath();
    ctx.moveTo(-20, y);
    ctx.bezierCurveTo(width * 0.22, y - 46, width * 0.48, y + 40, width * 0.72, y - 8);
    ctx.bezierCurveTo(width * 0.86, y - 28, width * 0.94, y + 18, width + 20, y - 12);
    ctx.stroke();
  }
  ctx.strokeStyle = "rgba(28, 25, 23, 0.045)";
  ctx.lineWidth = 1;
  for (let x = 0; x <= width; x += 80) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, height);
    ctx.stroke();
  }
  for (let y = 0; y <= height; y += 80) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(width, y);
    ctx.stroke();
  }
  ctx.restore();
}

function drawAppIcon(size, { inset = 0 } = {}) {
  const canvas = createCanvas(size, size);
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = GREEN;
  ctx.fillRect(0, 0, size, size);
  const pad = size * inset;
  const side = size - pad * 2;
  ctx.fillStyle = GREEN;
  roundRect(ctx, pad + side * 0.08, pad + side * 0.28, side * 0.84, side * 0.5, side * 0.08);
  ctx.fill();
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = Math.max(4, size * 0.035);
  ctx.stroke();
  drawPin(ctx, size / 2, pad + side * 0.4, size / 150);
  return canvas;
}

async function writePng(name, canvas) {
  await writeFile(join(publicDir, name), await canvas.encode("png"));
}

const og = createCanvas(1200, 630);
const ogCtx = og.getContext("2d");
ogCtx.fillStyle = PAPER;
ogCtx.fillRect(0, 0, 1200, 630);
drawContours(ogCtx, 1200, 630);
drawPin(ogCtx, 600, 168, 3.1);
roundRect(ogCtx, 90, 210, 1020, 300, 22);
ogCtx.fillStyle = GREEN;
ogCtx.fill();
ogCtx.lineWidth = 8;
ogCtx.strokeStyle = "#ffffff";
ogCtx.stroke();
ogCtx.fillStyle = "#ffffff";
ogCtx.textAlign = "center";
ogCtx.textBaseline = "middle";
ogCtx.font = "700 92px Segoe UI";
ogCtx.fillText("Gminozgadka", 600, 318);
ogCtx.font = "500 28px Segoe UI";
ogCtx.fillText("Codzienna gra geograficzna o polskich województwach, powiatach i gminach", 600, 400);

await writePng("og-image.png", og);
await writePng("icon-192.png", drawAppIcon(192));
await writePng("icon-512.png", drawAppIcon(512, { inset: 0.1 }));
await writePng("apple-touch-icon.png", drawAppIcon(180));

console.log("Zapisano og-image.png, icon-192.png, icon-512.png, apple-touch-icon.png");
