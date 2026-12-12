// Normalize the strength of horizontal and vertical edges in each 8×8 cell.
// Nearby letters contribute to the same cell even when the copy changes.
const size = 64;
export function layoutFeatures(pixels: Uint8ClampedArray) {
  const edges = new Float32Array(8 * 8 * 2);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      const cell = (Math.floor(y / 8) * 8 + Math.floor(x / 8)) * 2;
      for (let c = i; c < i + 3; c++) {
        if (x) edges[cell] += Math.abs(pixels[c] - pixels[c - 4]);
        if (y) edges[cell + 1] += Math.abs(pixels[c] - pixels[c - 4 * size]);
      }
    }
  }
  const length = Math.hypot(...edges);
  return length ? edges.map(value => value / length) : edges;
}

export async function readLayout(blob: Blob) {
  const bitmap = await createImageBitmap(blob, { resizeWidth: size, resizeHeight: size });
  try {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas unavailable');
    ctx.fillStyle = 'white';
    ctx.fillRect(0, 0, size, size);
    ctx.drawImage(bitmap, 0, 0, size, size);
    return layoutFeatures(ctx.getImageData(0, 0, size, size).data);
  } finally {
    bitmap.close();
  }
}

export function similarity(a: Float32Array, b: Float32Array) {
  return a.reduce((sum, value, i) => sum + value * b[i], 0);
}
