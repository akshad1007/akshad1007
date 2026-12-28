import sharp from 'sharp';

const ASCII_RAMP = ['.', ':', '-', '=', '+', '*', '#', '%', '@'];

/**
 * Converts the portrait image into a cols x rows ASCII grid (default 56x36 to match monospace aspect ratio):
 * - isBg: true for plain studio backdrop pixels
 * - char: ASCII density character ('.'..'@@')
 * - lightShade / darkShade: 0..6 index into theme.avatarShades
 */
export async function buildAvatarGrid(imagePath, crop, cols = 56, rows = 36) {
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

  // Compensate for monospace character aspect (~0.6w : 1h) by resizing to cols x rows with stretch fill
  const { data, info } = await pipeline
    .resize(cols, rows, {
      fit: 'fill',
      kernel: 'lanczos3',
    })
    .raw()
    .toBuffer({ resolveWithObject: true });

  const rgbAt = (idx) => {
    const off = idx * info.channels;
    return [data[off], data[off + 1], data[off + 2]];
  };

  // Sample top-left and top-right corners to detect studio backdrop color
  const sampleCoords = [
    [0, 0], [1, 0], [2, 0], [0, 1], [1, 1], [2, 1],
    [cols - 3, 0], [cols - 2, 0], [cols - 1, 0],
    [cols - 3, 1], [cols - 2, 1], [cols - 1, 1],
  ];
  let sumR = 0;
  let sumG = 0;
  let sumB = 0;
  for (const [x, y] of sampleCoords) {
    const [r, g, b] = rgbAt(y * cols + x);
    sumR += r;
    sumG += g;
    sumB += b;
  }
  const bgR = sumR / sampleCoords.length;
  const bgG = sumG / sampleCoords.length;
  const bgB = sumB / sampleCoords.length;
  const isWhiteBackdrop =
    Math.min(bgR, bgG, bgB) > 218 && Math.max(bgR, bgG, bgB) - Math.min(bgR, bgG, bgB) < 26;

  const matchesBg = (idx) => {
    const [r, g, b] = rgbAt(idx);
    const maxC = Math.max(r, g, b);
    const minC = Math.min(r, g, b);
    if (isWhiteBackdrop) {
      return minC > 218 && maxC - minC < 26;
    }
    const dist = Math.hypot(r - bgR, g - bgG, b - bgB);
    return dist < 42 && r - g < 14;
  };

  const total = cols * rows;
  const isBg = new Array(total).fill(false);
  const queue = [];

  for (let x = 0; x < cols; x++) {
    if (matchesBg(x)) {
      isBg[x] = true;
      queue.push(x);
    }
  }
  const sideMaxY = Math.round(rows * 0.74);
  for (let y = 1; y < sideMaxY; y++) {
    for (const x of [0, cols - 1]) {
      const idx = y * cols + x;
      if (!isBg[idx] && matchesBg(idx)) {
        isBg[idx] = true;
        queue.push(idx);
      }
    }
  }

  let head = 0;
  while (head < queue.length) {
    const cur = queue[head++];
    const cx = cur % cols;
    const cy = Math.floor(cur / cols);
    const neighbors = [];
    if (cx > 0) neighbors.push(cur - 1);
    if (cx < cols - 1) neighbors.push(cur + 1);
    if (cy > 0) neighbors.push(cur - cols);
    if (cy < sideMaxY - 1 || isWhiteBackdrop) {
      if (cy < rows - 1) neighbors.push(cur + cols);
    }
    for (const nIdx of neighbors) {
      if (!isBg[nIdx] && matchesBg(nIdx)) {
        isBg[nIdx] = true;
        queue.push(nIdx);
      }
    }
  }

  if (isWhiteBackdrop) {
    const rawBg = [...isBg];
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        const idx = y * cols + x;
        if (rawBg[idx]) continue;
        const hasBgNeighbor =
          (x > 0 && rawBg[idx - 1]) ||
          (x < cols - 1 && rawBg[idx + 1]) ||
          (y > 0 && rawBg[idx - cols]) ||
          (y < rows - 1 && rawBg[idx + cols]);
        const [r, g, b] = rgbAt(idx);
        const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
        if (hasBgNeighbor && lum > 130 && Math.max(r, g, b) - Math.min(r, g, b) < 28) {
          isBg[idx] = true;
        }
      }
    }
  }

  const luminances = [];
  for (let i = 0; i < total; i++) {
    if (isBg[i]) continue;
    const [r, g, b] = rgbAt(i);
    luminances.push(0.2126 * r + 0.7152 * g + 0.0722 * b);
  }

  const sorted = [...luminances].sort((a, b) => a - b);
  const lowLum = sorted.length ? sorted[Math.floor(sorted.length * 0.04)] : 20;
  const highLum = sorted.length ? sorted[Math.floor(sorted.length * 0.96)] : 220;
  const span = Math.max(20, highLum - lowLum);

  const grid = [];
  for (let y = 0; y < rows; y++) {
    const row = [];
    for (let x = 0; x < cols; x++) {
      const idx = y * cols + x;
      if (isBg[idx]) {
        row.push({ isBg: true, char: '.', lightShade: -1, darkShade: -1 });
        continue;
      }
      const [r, g, b] = rgbAt(idx);
      const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      const norm = Math.max(0, Math.min(1, (lum - lowLum) / span));
      const lightShade = Math.min(6, Math.max(0, Math.round((1 - norm) * 6)));
      const darkShade = Math.min(6, Math.max(0, Math.round(norm * 6)));
      // Light mode: darker feature = denser glyph ('@','#'); dark mode: brighter highlight = denser glyph ('@','#')
      const lightCharIdx = Math.min(ASCII_RAMP.length - 1, Math.max(1, Math.round((1 - norm) * (ASCII_RAMP.length - 1))));
      const darkCharIdx = Math.min(ASCII_RAMP.length - 1, Math.max(1, Math.round(norm * (ASCII_RAMP.length - 1))));
      row.push({
        isBg: false,
        lightChar: ASCII_RAMP[lightCharIdx],
        darkChar: ASCII_RAMP[darkCharIdx],
        lightShade,
        darkShade,
      });
    }
    grid.push(row);
  }

  return grid;
}
