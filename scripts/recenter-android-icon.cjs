const fs = require("fs");
const path = require("path");
const { PNG } = require("pngjs");

const DENSITIES = [
  ["mipmap-mdpi", 108],
  ["mipmap-hdpi", 162],
  ["mipmap-xhdpi", 216],
  ["mipmap-xxhdpi", 324],
  ["mipmap-xxxhdpi", 432],
];

function readPng(file) {
  return PNG.sync.read(fs.readFileSync(file));
}

function writePng(file, png) {
  fs.writeFileSync(file, PNG.sync.write(png));
}

function alphaBounds(png) {
  let minX = png.width;
  let minY = png.height;
  let maxX = -1;
  let maxY = -1;

  for (let y = 0; y < png.height; y += 1) {
    for (let x = 0; x < png.width; x += 1) {
      if (png.data[(y * png.width + x) * 4 + 3] > 8) {
        minX = Math.min(minX, x);
        minY = Math.min(minY, y);
        maxX = Math.max(maxX, x);
        maxY = Math.max(maxY, y);
      }
    }
  }

  return maxX === -1 ? undefined : { minX, minY, maxX, maxY };
}

function recenter(png) {
  const bounds = alphaBounds(png);
  if (!bounds) {
    return png;
  }

  const centerX = (bounds.minX + bounds.maxX) / 2;
  const centerY = (bounds.minY + bounds.maxY) / 2;
  const targetX = (png.width - 1) / 2;
  const targetY = (png.height - 1) / 2;
  const dx = Math.round(targetX - centerX);
  const dy = Math.round(targetY - centerY);
  const out = new PNG({ width: png.width, height: png.height });

  for (let y = 0; y < png.height; y += 1) {
    for (let x = 0; x < png.width; x += 1) {
      const nextX = x + dx;
      const nextY = y + dy;
      if (nextX < 0 || nextX >= png.width || nextY < 0 || nextY >= png.height) {
        continue;
      }
      const src = (y * png.width + x) * 4;
      const dst = (nextY * png.width + nextX) * 4;
      out.data[dst] = png.data[src];
      out.data[dst + 1] = png.data[src + 1];
      out.data[dst + 2] = png.data[src + 2];
      out.data[dst + 3] = png.data[src + 3];
    }
  }

  return out;
}

function resize(source, width, height) {
  const out = new PNG({ width, height });
  const xRatio = source.width / width;
  const yRatio = source.height / height;

  for (let y = 0; y < height; y += 1) {
    const sy = (y + 0.5) * yRatio - 0.5;
    const y0 = Math.max(0, Math.floor(sy));
    const y1 = Math.min(source.height - 1, y0 + 1);
    const wy = sy - y0;

    for (let x = 0; x < width; x += 1) {
      const sx = (x + 0.5) * xRatio - 0.5;
      const x0 = Math.max(0, Math.floor(sx));
      const x1 = Math.min(source.width - 1, x0 + 1);
      const wx = sx - x0;
      const samples = [
        [x0, y0, (1 - wx) * (1 - wy)],
        [x1, y0, wx * (1 - wy)],
        [x0, y1, (1 - wx) * wy],
        [x1, y1, wx * wy],
      ];
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;

      for (const [sampleX, sampleY, weight] of samples) {
        const index = (sampleY * source.width + sampleX) * 4;
        const alpha = source.data[index + 3] / 255;
        r += source.data[index] * alpha * weight;
        g += source.data[index + 1] * alpha * weight;
        b += source.data[index + 2] * alpha * weight;
        a += alpha * weight;
      }

      const dst = (y * width + x) * 4;
      out.data[dst] = a > 0 ? Math.round(r / a) : 0;
      out.data[dst + 1] = a > 0 ? Math.round(g / a) : 0;
      out.data[dst + 2] = a > 0 ? Math.round(b / a) : 0;
      out.data[dst + 3] = Math.round(a * 255);
    }
  }

  return out;
}

for (const name of ["foreground", "monochrome"]) {
  const assetFile = path.join("assets", `android-icon-${name}.png`);
  const centered = recenter(readPng(assetFile));
  writePng(assetFile, centered);

  for (const [density, size] of DENSITIES) {
    const nativeFile = path.join("android", "app", "src", "main", "res", density, `ic_launcher_${name}.png`);
    writePng(nativeFile, resize(centered, size, size));
  }
}
