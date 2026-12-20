/** Split grams over runs by pieces; the last run takes the rounding. */
export function splitByPieces(total: number, pcs: number[]) {
  const all = pcs.reduce((a, x) => a + x, 0) || 1; let left = total;
  return pcs.map((p, j) => { const g = j === pcs.length - 1 ? left : Math.round((total * p) / all); left -= g; return g; });
}
