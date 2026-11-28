import { iconGear } from '../icons.ts';
import { colorOf, pieceSvg } from '../art.ts';
import { openDevSheet, openSettingsSheet } from '../sheets.ts';
import type { Deps } from '../types.ts';
import type { Cell } from '../../logic.ts';

/** ホームの絵: 4×4 の盤に、ピースが順に落ちてはまる（コード製）。 */
const HERO: { cells: Cell[]; at: [number, number]; type: number }[] = [
  { cells: [[0, 0], [0, 1], [1, 0]], at: [0, 0], type: 0 },
  { cells: [[0, 0], [0, 1], [1, 0], [1, 1]], at: [0, 2], type: 3 },
  { cells: [[0, 0], [1, 0], [2, 0]], at: [1, 1], type: 1 },
  { cells: [[0, 0], [1, 0]], at: [2, 0], type: 2 },
  { cells: [[0, 0], [1, 0]], at: [2, 2], type: 2 },
];
const HOLES = [[2, 3], [3, 3]];

const heroHtml = (): string => {
  const cell = (r: number, c: number, fill: string): string => `<rect x="${c + 0.04}" y="${r + 0.04}" width="0.92" height="0.92" rx="0.16" fill="${fill}"/>`;
  let bg = '';
  for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) bg += cell(r, c, HOLES.some(([a, b]) => a === r && b === c) ? '#8d7b72' : (r + c) & 1 ? '#f6efe7' : '#fffdf9');
  const ps = HERO.map(
    (h, i) =>
      `<g transform="translate(${h.at[1]} ${h.at[0]})"><g class="hero-piece" style="--k:${i}">${pieceSvg(h.cells, colorOf(h.type)).replace(/^<svg[^>]*>/, '<g>').replace(/<\/svg>$/, '</g>')}</g></g>`,
  ).join('');
  return `<svg class="hero-board" viewBox="-0.2 -0.2 4.4 4.4"><rect x="-0.2" y="-0.2" width="4.4" height="4.4" rx="0.34" fill="#b9a79b"/>${bg}${ps}</svg>`;
};

export function renderHome(root: HTMLElement, deps: Deps): () => void {
  const { store } = deps;
  const draw = (): void => {
    const total = store.total();
    root.innerHTML = `
      <div class="app app-home home-screen">
        <div class="home-top">
          <button class="icon-btn settings-btn" type="button" aria-label="設定">${iconGear()}</button>
        </div>
        <div class="home">
          <div class="home-hero" aria-hidden="true">${heroHtml()}</div>
          <h1 class="home-title">ピースぴったり</h1>
          <div class="home-buttons">
            <button class="home-btn primary resume-btn" type="button">${total > 0 ? 'つづきから' : 'はじめる'}</button>
            <button class="home-btn select-btn" type="button">ステージをえらぶ</button>
          </div>
        </div>
        <button class="dev-pill" type="button">テスト用</button>
      </div>`;
  };
  draw();
  const onClick = (ev: Event): void => {
    const t = ev.target as HTMLElement;
    if (t.closest('.resume-btn')) deps.go({ screen: 'play', levelId: store.firstUncleared() });
    else if (t.closest('.select-btn')) deps.go({ screen: 'select' });
    else if (t.closest('.settings-btn')) openSettingsSheet();
    else if (t.closest('.dev-pill')) openDevSheet(store, draw);
  };
  root.addEventListener('click', onClick);
  return () => root.removeEventListener('click', onClick);
}
