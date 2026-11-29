// 丸ボタンの線画。にゃんどくと同じ形にそろえてある。
//
// ツール行（もどす・やり直す・ヒント）は 4 つのゲームで完全に同じ形を使うので、
// 共通のものをそのまま再輸出する。出どころは shared-ui/tool-icons.mjs。
export { iconHint, iconReset, iconUndo } from './shared/tool-icons.ts';

/* ---- ヘッダーの丸アイコン ----
   地はアクセント色の円、線は白。4 つのゲームで同じ描き方にしてある。 */
const ROUND = (body: string): string =>
  `<svg viewBox="0 0 24 24" aria-hidden="true">` +
  `<circle cx="12" cy="12" r="9.4" fill="var(--accent)" />${body}</svg>`;

/** もどる */
export const iconBack = (): string =>
  ROUND(
    '<path d="M13.6 7.8 L9.4 12 l4.2 4.2" fill="none" stroke="#fff" stroke-width="2.1" ' +
      'stroke-linecap="round" stroke-linejoin="round" />',
  );

/** 遊びかた */
export const iconHelp = (): string =>
  ROUND(
    '<path d="M9.5 9.3 a2.6 2.6 0 1 1 3.2 2.9 v1.5" fill="none" stroke="#fff" ' +
      'stroke-width="2.1" stroke-linecap="round" />' +
      '<circle cx="12.6" cy="16.6" r="1.25" fill="#fff" />',
  );

/** 設定。歯は「胴から生えた台形」として 1 本のパスで描く。放射状の細い線で
 *  歯を表すと、22px では太陽のマークに見えてしまう。 */
export const iconGear = (): string =>
  ROUND(
    '<path fill="#fff" d="M10.65 7.29 L10.86 5.19 A6.9 6.9 0 0 1 13.14 5.19 L13.35 7.29 ' +
      'A4.9 4.9 0 0 1 14.38 7.71 L16.01 6.38 A6.9 6.9 0 0 1 17.62 7.99 L16.29 9.62 ' +
      'A4.9 4.9 0 0 1 16.71 10.65 L18.81 10.86 A6.9 6.9 0 0 1 18.81 13.14 L16.71 13.35 ' +
      'A4.9 4.9 0 0 1 16.29 14.38 L17.62 16.01 A6.9 6.9 0 0 1 16.01 17.62 L14.38 16.29 ' +
      'A4.9 4.9 0 0 1 13.35 16.71 L13.14 18.81 A6.9 6.9 0 0 1 10.86 18.81 L10.65 16.71 ' +
      'A4.9 4.9 0 0 1 9.62 16.29 L7.99 17.62 A6.9 6.9 0 0 1 6.38 16.01 L7.71 14.38 ' +
      'A4.9 4.9 0 0 1 7.29 13.35 L5.19 13.14 A6.9 6.9 0 0 1 5.19 10.86 L7.29 10.65 ' +
      'A4.9 4.9 0 0 1 7.71 9.62 L6.38 7.99 A6.9 6.9 0 0 1 7.99 6.38 L9.62 7.71 ' +
      'A4.9 4.9 0 0 1 10.65 7.29 Z" />' +
      '<circle cx="12" cy="12" r="2.1" fill="var(--accent)" />',
  );

/* ---- ナンプレ用のツールアイコン（共通のツール行と同じ線の太さ・丸み）---- */
const TOOL = (body: string): string =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;

/** うらがえす（左右の矢印） */
export const iconFlip = (): string =>
  TOOL('<path d="M4 8 H19" /><path d="M15.5 4.5 L19 8 L15.5 11.5" /><path d="M20 16 H5" /><path d="M8.5 12.5 L5 16 L8.5 19.5" />');

/** えんぴつ（メモ） */
export const iconPencil = (): string =>
  TOOL('<path d="M4.5 19.5 L5.6 15 L16.2 4.4 a1.9 1.9 0 0 1 2.7 0 l.7.7 a1.9 1.9 0 0 1 0 2.7 L9 18.4 Z" /><path d="M14.2 6.4 l3.4 3.4" />');

/** けしごむ */
export const iconEraser = (): string =>
  TOOL('<path d="M4 15.5 L13 6.5 a1.7 1.7 0 0 1 2.4 0 l3.6 3.6 a1.7 1.7 0 0 1 0 2.4 L11.6 20 H7.6 Z" /><path d="M11.6 20 H20.5" /><path d="M9.4 10.2 l5.6 5.6" />');

/** まちがいを見る（まるにチェック） */
export const iconCheck = (): string => TOOL('<circle cx="12" cy="12" r="8.6" /><path d="M8 12.4 l2.9 2.9 L16.2 9.6" />');
