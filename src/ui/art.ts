// ピースの絵（コード製の SVG）。木のブロック風: 下に濃い色の厚み、上に明るい面。
import type { Cell } from '../logic.ts';

export const PALETTE = ['#f0a35e', '#6fb5a3', '#e97f9a', '#7f9fe0', '#efc650', '#a98ae0', '#86c46b', '#d98a6a', '#5fb7d6', '#c9a06a'];
export const colorOf = (typeIndex: number): string => PALETTE[typeIndex % PALETTE.length]!;

const mix = (hex: string, k: number): string => {
  const n = parseInt(hex.slice(1), 16);
  const ch = (s: number): number => Math.round(((n >> s) & 255) * k);
  return `rgb(${ch(16)},${ch(8)},${ch(0)})`;
};

/** viewBox は「マス」単位（0 0 w h） */
export function pieceSvg(cells: readonly Cell[], color: string): string {
  const set = new Set(cells.map(([r, c]) => `${r},${c}`));
  const has = (r: number, c: number): boolean => set.has(`${r},${c}`);
  const w = Math.max(...cells.map((c) => c[1])) + 1;
  const h = Math.max(...cells.map((c) => c[0])) + 1;
  const layer = (dy: number, fill: string): string => {
    let s = '';
    for (const [r, c] of cells) {
      s += `<rect x="${c + 0.05}" y="${r + 0.05 + dy}" width="0.9" height="0.9" rx="0.17" fill="${fill}"/>`;
      if (has(r, c + 1)) s += `<rect x="${c + 0.5}" y="${r + 0.05 + dy}" width="1" height="0.9" fill="${fill}"/>`;
      if (has(r + 1, c)) s += `<rect x="${c + 0.05}" y="${r + 0.5 + dy}" width="0.9" height="1" fill="${fill}"/>`;
    }
    return s;
  };
  let shine = '';
  for (const [r, c] of cells) {
    if (!has(r - 1, c)) shine += `<rect x="${c + 0.16}" y="${r + 0.1}" width="0.68" height="0.07" rx="0.035" fill="#fff" opacity="0.5"/>`;
  }
  return (
    `<svg viewBox="0 0 ${w} ${h}" width="100%" height="100%" overflow="visible" aria-hidden="true">` +
    layer(0.08, mix(color, 0.72)) +
    layer(0, color) +
    shine +
    `</svg>`
  );
}
