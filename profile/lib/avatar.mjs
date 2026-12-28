import sharp from 'sharp';

/**
 * Converts the portrait image into a 40x40 grid of shade indices:
 * -1 = plain background (drawn as empty square)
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

  const rgbAt = (idx) => {
    const off = idx * info.channels;
    return [data[off], data[off + 1], data[off + 2]];
  };

  // Estimate studio backdrop color from top corners (3x3 patches)
  const sampleIndices = [
    0, 1, 2, 40, 41, 42,
    37, 38, 39, 77, 78, 79,
  ];
  let sumR = 0;
  let sumG = 0;
  let sumB = 0;
  for (const idx of sampleIndices) {
    const [r, g, b] = rgbAt(idx);
    sumR += r;
    sumG += g;
    sumB += b;
  }
  const bgR = sumR / sampleIndices.length;
  const bgG = sumG / sampleIndices.length;
  const bgB = sumB / sampleIndices.length;
  const isWhiteBackdrop = Math.min(bgR, bgG, bgB) > 218 && Math.max(bgR, bgG, bgB) - Math.min(bgR, bgG, bgB) < 26;

  const matchesBg = (idx) => {
    const [r, g, b] = rgbAt(idx);
    const maxC = Math.max(r, g, b);
    const minC = Math.min(r, g, b);
    if (isWhiteBackdrop) {
      return minC > 218 && maxC - minC < 26;
    }
    const dist = Math.hypot(r - bgR, g - bgG, b - bgB);
    // Studio gradient backdrop: match green/neutral hue while protecting warm skin/shirt tones
    return dist < 42 && r - g < 14;
  };

  // Flood-fill from top & upper-side borders so plain studio backgrounds become empty squares
  const isBg = new Array(40 * 40).fill(false);
  const queue = [];
  for (let x = 0; x < 40; x++) {
    if (matchesBg(x)) {
      isBg[x] = true;
      queue.push(x);
    }
  }
  for (let y = 1; y < 30; y++) {
    for (const x of [0, 39]) {
      const idx = y * 40 + x;
      if (!isBg[idx] && matchesBg(idx)) {
        isBg[idx] = true;
        queue.push(idx);
      }
    }
  }

  let head = 0;
  while (head < queue.length) {
    const cur = queue[head++];
    const cx = cur % 40;
    const cy = Math.floor(cur / 40);
    const neighbors = [];
    if (cx > 0) neighbors.push(cur - 1);
    if (cx < 39) neighbors.push(cur + 1);
    if (cy > 0) neighbors.push(cur - 40);
    if (cy < 29 || isWhiteBackdrop) {
      if (cy < 39) neighbors.push(cur + 40);
    }
    for (const nIdx of neighbors) {
      if (!isBg[nIdx] && matchesBg(nIdx)) {
        isBg[nIdx] = true;
        queue.push(nIdx);
      }
    }
  }

  // Clean pale anti-aliased fringe when on a white backdrop
  if (isWhiteBackdrop) {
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
        const [r, g, b] = rgbAt(idx);
        const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
        if (hasBgNeighbor && lum > 130 && Math.max(r, g, b) - Math.min(r, g, b) < 28) {
          isBg[idx] = true;
        }
      }
    }
  }

  const luminances = [];
  for (let i = 0; i < 40 * 40; i++) {
    if (isBg[i]) continue;
    const [r, g, b] = rgbAt(i);
    luminances.push(0.2126 * r + 0.7152 * g + 0.0722 * b);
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
      const [r, g, b] = rgbAt(idx);
      const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      const norm = Math.max(0, Math.min(1, (lum - lowLum) / span));
      const lightShade = Math.min(6, Math.max(0, Math.round((1 - norm) * 6)));
      const darkShade = Math.min(6, Math.max(0, Math.round(norm * 6)));
      row.push({ isBg: false, lightShade, darkShade });
    }
    grid.push(row);
  }

  return grid;
}
