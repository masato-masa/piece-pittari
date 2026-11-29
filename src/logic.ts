// 盤・ピース・向きの計算。UI・ヒント・生成・監査が共有する。
export type Cell = readonly [number, number]; // [行, 列]

export const normalize = (cells: readonly Cell[]): Cell[] => {
  const r0 = Math.min(...cells.map((c) => c[0]));
  const c0 = Math.min(...cells.map((c) => c[1]));
  return cells
    .map((c) => [c[0] - r0, c[1] - c0] as Cell)
    .sort((a, b) => a[0] - b[0] || a[1] - b[1]);
};
export const cellsKey = (cells: readonly Cell[]): string => normalize(cells).map((c) => `${c[0]},${c[1]}`).join(';');
/** 時計まわりに 90° */
export const rotCw = (cells: readonly Cell[]): Cell[] => normalize(cells.map(([r, c]) => [c, -r] as Cell));
/** 左右に裏返す */
export const flipH = (cells: readonly Cell[]): Cell[] => normalize(cells.map(([r, c]) => [r, -c] as Cell));
/** t = 0..7（4 以上は先に裏返す） */
export const transform = (cells: readonly Cell[], t: number): Cell[] => {
  let s = t >= 4 ? flipH(cells) : normalize(cells);
  for (let i = 0; i < (t & 3); i++) s = rotCw(s);
  return s;
};
/** 回転・裏返しで同じになる形を同一視した名前 */
export const freeKey = (cells: readonly Cell[]): string => {
  let best = '';
  for (let t = 0; t < 8; t++) {
    const k = cellsKey(transform(cells, t));
    if (best === '' || k < best) best = k;
  }
  return best;
};
/** 初期の向きを 0 番にした、重ならない向きの一覧 */
export const orientsOf = (initial: readonly Cell[]): Cell[][] => {
  const out: Cell[][] = [normalize(initial)];
  const seen = new Set([cellsKey(out[0]!)]);
  for (let i = 0; i < out.length; i++) {
    for (const n of [rotCw(out[i]!), flipH(out[i]!)]) {
      const k = cellsKey(n);
      if (!seen.has(k)) {
        seen.add(k);
        out.push(n);
      }
    }
  }
  return out;
};
export const bbox = (cells: readonly Cell[]): { h: number; w: number } => ({
  h: Math.max(...cells.map((c) => c[0])) + 1,
  w: Math.max(...cells.map((c) => c[1])) + 1,
});
/** 左右に裏返すと別の形になる（回転では重ならない）か */
export const isChiral = (cells: readonly Cell[]): boolean => {
  const rots = new Set<string>();
  let s = normalize(cells);
  for (let i = 0; i < 4; i++) {
    rots.add(cellsKey(s));
    s = rotCw(s);
  }
  return !rots.has(cellsKey(flipH(cells)));
};
/** 回転だけで形が変わるか（正方形などは変わらない） */
export const rotChanges = (cells: readonly Cell[]): boolean => cellsKey(rotCw(cells)) !== cellsKey(cells);

// ---- 面 ----
export interface LevelDef {
  id: string;
  n: number;
  /** n×n 文字。'#' = 穴、'a'〜 = ピースの文字（解の盤面） */
  g: string;
  /** ピース（文字順）ごとの、トレイでの最初の向き 0〜7（解の向きからの変換） */
  t: string;
  seed: number;
  nodes: number;
  /** ランダムに置いたときの成功率（千分率の整数 ×1000 ではなく、成功回数 / 試行回数） */
  succ: number;
  trials: number;
  places: number;
  /** 最初の盤で、おおえる置き方がちょうど 1 つのマスの数（「ここしかない」の数） */
  forced: number;
  /** でたらめ置きが行き詰まったとき、置けていた枚数の割合（千分率） */
  dead: number;
  diff: number;
}
export interface PieceDef {
  index: number;
  letter: string;
  /** 解でのマス（盤の番号） */
  sol: number[];
  orients: Cell[][];
  type: string; // freeKey
  typeIndex: number; // 形の種類の通し番号（色に使う）
}
export interface Parsed {
  n: number;
  open: boolean[];
  pieces: PieceDef[];
  /** 解の置き方の集合（マス番号を昇順に連結した文字列）。同じ形のピースは入れ替え自由なのでマスで持つ */
  solSets: Set<string>;
}
export const setKey = (idx: readonly number[]): string => [...idx].sort((a, b) => a - b).join(',');

export function parseLevel(l: Pick<LevelDef, 'n' | 'g' | 't'>): Parsed {
  const n = l.n;
  const open = Array.from(l.g, (ch) => ch !== '#');
  const letters = [...new Set(Array.from(l.g).filter((ch) => ch !== '#'))].sort();
  const types: string[] = [];
  const pieces: PieceDef[] = letters.map((letter, index) => {
    const sol = [...l.g].flatMap((ch, i) => (ch === letter ? [i] : []));
    const base = normalize(sol.map((i) => [Math.floor(i / n), i % n] as Cell));
    const initial = transform(base, Number(l.t[index] ?? '0'));
    const type = freeKey(base);
    let typeIndex = types.indexOf(type);
    if (typeIndex < 0) typeIndex = types.push(type) - 1;
    return { index, letter, sol, orients: orientsOf(initial), type, typeIndex };
  });
  return { n, open, pieces, solSets: new Set(pieces.map((p) => setKey(p.sol))) };
}

/** 向き o・左上 (r, c) で置いたときのマス番号。盤の外・穴はそのまま返さず null */
export function cellsAt(shape: readonly Cell[], r: number, c: number, n: number): number[] | null {
  const out: number[] = [];
  for (const [dr, dc] of shape) {
    const rr = r + dr;
    const cc = c + dc;
    if (rr < 0 || cc < 0 || rr >= n || cc >= n) return null;
    out.push(rr * n + cc);
  }
  return out;
}

/** 形（向き違いを含む）を、空きマスにぴったり入る全部の置き方（マスの集合で重複なし）にする */
export function placementsOf(orients: readonly (readonly Cell[])[], open: readonly boolean[], n: number): number[][] {
  const seen = new Set<string>();
  const out: number[][] = [];
  for (const sh of orients) {
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        const cs = cellsAt(sh, r, c, n);
        if (!cs || !cs.every((i) => open[i])) continue;
        const k = setKey(cs);
        if (seen.has(k)) continue;
        seen.add(k);
        out.push(cs.sort((a, b) => a - b));
      }
    }
  }
  return out;
}

/** 同じ形（回転・裏返し込み）の種類ごとの全向き */
export function allOrients(base: readonly Cell[]): Cell[][] {
  return orientsOf(base);
}

export const starsOf = (hints: number): 1 | 2 | 3 => (hints === 0 ? 3 : hints <= 2 ? 2 : 1);
