import sharp from 'sharp';

/**
 * Converts the portrait image into a 40x40 grid of shade indices:
 * -1 = plain light background (drawn as empty square)
 * 0..6 = 7 shades of the accent (in light mode 0=lightest..6=darkest; in dark mode 0=darkest..6=brightest)
 */
export async function buildAvatarGrid(imagePath, crop) {
  const meta = await sharp(imagePath).metadata();
  const pipeline = sharp(imagePath);

  if (crop && crop.width && crop.height) {
    const left = Math.max(0, Math.min(crop.left ?? 0, (meta.width || crop.width) - crop.width));
    const top = Math.max(0, Math.min(crop.top ?? 0, (meta.height || crop.height) - crop.height));
    pipeline.extract({
      left: Math.round(left),
      top: Math.round(top),
      width: Math.round(crop.width),
      height: Math.round(crop.height),
    });
  }

  const { data, info } = await pipeline
    .resize(40, 40, {
      fit: 'contain',
      background: { r: 255, g: 255, b: 255, alpha: 1 },
      kernel: 'lanczos3',
    })
    .raw()
    .toBuffer({ resolveWithObject: true });

  const luminances = [];
  const isBg = new Array(40 * 40).fill(false);

  for (let i = 0; i < 40 * 40; i++) {
    const off = i * info.channels;
    const r = data[off];
    const g = data[off + 1];
    const b = data[off + 2];
    const maxC = Math.max(r, g, b);
    const minC = Math.min(r, g, b);
    // Plain light/white background detection (plus pale neutral anti-aliased edge)
    if (minC > 218 && maxC - minC < 26) {
      isBg[i] = true;
    }
  }

  // Remove pale grey anti-aliased halo pixels directly bordering the background
  const rawBg = [...isBg];
  for (let y = 0; y < 40; y++) {
    for (let x = 0; x < 40; x++) {
      const idx = y * 40 + x;
      if (rawBg[idx]) continue;
      const hasBgNeighbor =
        (x > 0 && rawBg[idx - 1]) ||
        (x < 39 && rawBg[idx + 1]) ||
        (y > 0 && rawBg[idx - 40]) ||
        (y < 39 && rawBg[idx + 40]);
      const off = idx * info.channels;
      const r = data[off];
      const g = data[off + 1];
      const b = data[off + 2];
      const maxC = Math.max(r, g, b);
      const minC = Math.min(r, g, b);
      const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      if (hasBgNeighbor && lum > 130 && maxC - minC < 28) {
        isBg[idx] = true;
      } else {
        luminances.push(lum);
      }
    }
  }

  // Compute percentile bounds on foreground pixels for strong contrast
  const sorted = [...luminances].sort((a, b) => a - b);
  const lowLum = sorted.length ? sorted[Math.floor(sorted.length * 0.05)] : 20;
  const highLum = sorted.length ? sorted[Math.floor(sorted.length * 0.96)] : 220;
  const span = Math.max(20, highLum - lowLum);

  const grid = [];
  for (let y = 0; y < 40; y++) {
    const row = [];
    for (let x = 0; x < 40; x++) {
      const idx = y * 40 + x;
      if (isBg[idx]) {
        row.push({ isBg: true, lightShade: -1, darkShade: -1 });
        continue;
      }
      const off = idx * info.channels;
      const lum = 0.2126 * data[off] + 0.7152 * data[off + 1] + 0.0722 * data[off + 2];
      const norm = Math.max(0, Math.min(1, (lum - lowLum) / span));
      // Light mode: darker pixel -> higher index (darker red); lighter pixel -> lower index (pale red)
      const lightShade = Math.min(6, Math.max(0, Math.round((1 - norm) * 6)));
      // Dark mode: flipped shade index so bright skin reads bright & hair/eyes stay deep dark red
      const darkShade = Math.min(6, Math.max(0, Math.round(norm * 6)));
      row.push({ isBg: false, lightShade, darkShade });
    }
    grid.push(row);
  }

  return grid;
}
