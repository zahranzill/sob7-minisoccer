/**
 * Menghasilkan matriks QR deterministik berukuran `size x size`
 * berdasarkan string seed (dipakai ulang oleh visual QRIS & E-Ticket check-in).
 */
export function buildDeterministicQrMatrix(seed: string, size = 21): boolean[][] {
  const matrix: boolean[][] = Array.from({ length: size }, () => Array(size).fill(false));

  const placeFinder = (top: number, left: number) => {
    for (let r = 0; r < 7; r += 1) {
      for (let c = 0; c < 7; c += 1) {
        const isBorder = r === 0 || r === 6 || c === 0 || c === 6;
        const isInner = r >= 2 && r <= 4 && c >= 2 && c <= 4;
        matrix[top + r]![left + c] = isBorder || isInner;
      }
    }
  };

  placeFinder(0, 0);
  placeFinder(0, size - 7);
  placeFinder(size - 7, 0);

  let hash = 2166136261;
  for (let i = 0; i < seed.length; i += 1) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }

  for (let r = 0; r < size; r += 1) {
    for (let c = 0; c < size; c += 1) {
      const inTopLeft = r < 8 && c < 8;
      const inTopRight = r < 8 && c >= size - 8;
      const inBottomLeft = r >= size - 8 && c < 8;
      if (inTopLeft || inTopRight || inBottomLeft) {
        continue;
      }
      if (r === 6 || c === 6) {
        matrix[r]![c] = (r + c) % 2 === 0;
        continue;
      }
      // Sisakan ruang tengah kecil untuk emblem SOB.7
      if (r >= 8 && r <= 12 && c >= 8 && c <= 12) {
        continue;
      }
      hash ^= (r * 31 + c * 17) & 0xff;
      hash = Math.imul(hash, 16777619);
      matrix[r]![c] = (hash >>> 0) % 10 < 5;
    }
  }

  return matrix;
}
