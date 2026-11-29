// 方式 A: 「いちばん若い空きマスをおおうピース」を順に決める深さ優先。
// 同じ形のピースは入れ替え自由なので、形（回転・裏返し込み）ごとに残り枚数を持ち、
// 置き方はマスの集合で重複を消す。数えるのは「ちがう敷き詰め方」。
import { freeKey, placementsOf, orientsOf, type Cell } from '../src/logic.ts';

export interface Pl {
  lo: number;
  hi: number;
  cells: number[];
  min: number;
}
export interface TypeInfo {
  key: string;
  count: number;
  pls: Pl[];
  byMin: Pl[][];
}
export interface Problem {
  n: number;
  open: boolean[];
  types: TypeInfo[];
  /** ピース 1 枚ごとの型の番号 */
  pieceType: number[];
}

export const maskOf = (cells: number[]): { lo: number; hi: number } => {
  let lo = 0;
  let hi = 0;
  for (const i of cells) {
    if (i < 32) lo |= 1 << i;
    else hi |= 1 << (i - 32);
  }
  return { lo, hi };
};

export function buildProblem(n: number, open: boolean[], shapes: Cell[][]): Problem {
  const types: TypeInfo[] = [];
  const pieceType: number[] = [];
  for (const sh of shapes) {
    const key = freeKey(sh);
    let ti = types.findIndex((t) => t.key === key);
    if (ti < 0) {
      const pls = placementsOf(orientsOf(sh), open, n).map((cells) => ({ ...maskOf(cells), cells, min: cells[0]! }));
      const byMin: Pl[][] = Array.from({ length: n * n }, () => []);
      for (const p of pls) byMin[p.min]!.push(p);
      ti = types.push({ key, count: 0, pls, byMin }) - 1;
    }
    types[ti]!.count++;
    pieceType.push(ti);
  }
  return { n, open, types, pieceType };
}

/** 敷き詰め方の数（limit で打ち切り）と、探索で訪れた点の数 */
export function countA(p: Problem, limit: number): { count: number; nodes: number } {
  const N = p.n * p.n;
  let lo = 0;
  let hi = 0;
  p.open.forEach((o, i) => {
    if (!o) {
      if (i < 32) lo |= 1 << i;
      else hi |= 1 << (i - 32);
    }
  });
  const rem = p.types.map((t) => t.count);
  let count = 0;
  let nodes = 0;
  const left0 = rem.reduce((a, b) => a + b, 0);
  const rec = (clo: number, chi: number, from: number, left: number): void => {
    nodes++;
    if (count >= limit) return;
    let c = from;
    while (c < N && (c < 32 ? (clo >>> c) & 1 : (chi >>> (c - 32)) & 1)) c++;
    if (c >= N) {
      if (left === 0) count++;
      return;
    }
    if (left === 0) return;
    for (let t = 0; t < rem.length; t++) {
      if (rem[t]! === 0) continue;
      rem[t]!--;
      for (const pl of p.types[t]!.byMin[c]!) {
        if ((clo & pl.lo) !== 0 || (chi & pl.hi) !== 0) continue;
        rec(clo | pl.lo, chi | pl.hi, c + 1, left - 1);
        if (count >= limit) break;
      }
      rem[t]!++;
      if (count >= limit) return;
    }
  };
  rec(lo, hi, 0, left0);
  return { count, nodes };
}

/** 全部の置き方の数（1 型ぶんの合計。紛らわしさの指標） */
export const placeTotal = (p: Problem): number => p.types.reduce((s, t) => s + t.pls.length * t.count, 0);

export function mulberry32(a: number): () => number {
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** でたらめにピースを置いていったとき、最後までおさまった回数。
 *  ピースの順はでたらめ、置き方も「いま置ける所」から等確率。 */
export function randomSuccess(p: Problem, seed: number, trials: number): number {
  const rnd = mulberry32(seed);
  const inst: number[] = [];
  p.types.forEach((t, ti) => {
    for (let k = 0; k < t.count; k++) inst.push(ti);
  });
  let olo = 0;
  let ohi = 0;
  p.open.forEach((o, i) => {
    if (!o) {
      if (i < 32) olo |= 1 << i;
      else ohi |= 1 << (i - 32);
    }
  });
  let succ = 0;
  const cand: Pl[] = [];
  for (let tr = 0; tr < trials; tr++) {
    for (let i = inst.length - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      [inst[i], inst[j]] = [inst[j]!, inst[i]!];
    }
    let lo = olo;
    let hi = ohi;
    let okAll = true;
    for (const t of inst) {
      cand.length = 0;
      for (const pl of p.types[t]!.pls) if ((lo & pl.lo) === 0 && (hi & pl.hi) === 0) cand.push(pl);
      if (!cand.length) {
        okAll = false;
        break;
      }
      const pl = cand[Math.floor(rnd() * cand.length)]!;
      lo |= pl.lo;
      hi |= pl.hi;
    }
    if (okAll) succ++;
  }
  return succ;
}

/** 乱数で置いたときの成功回数と、行き詰まったときに置けていた枚数の割合（失敗した試行の平均、千分率）。
 *  randomSuccess と同じ乱数列なので、成功回数は一致する。 */
export function randomStats(p: Problem, seed: number, trials: number): { succ: number; dead: number } {
  const rnd = mulberry32(seed);
  const inst: number[] = [];
  p.types.forEach((t, ti) => {
    for (let k = 0; k < t.count; k++) inst.push(ti);
  });
  let olo = 0;
  let ohi = 0;
  p.open.forEach((o, i) => {
    if (!o) {
      if (i < 32) olo |= 1 << i;
      else ohi |= 1 << (i - 32);
    }
  });
  let succ = 0;
  let deadSum = 0;
  let fails = 0;
  const cand: Pl[] = [];
  for (let tr = 0; tr < trials; tr++) {
    for (let i = inst.length - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      [inst[i], inst[j]] = [inst[j]!, inst[i]!];
    }
    let lo = olo;
    let hi = ohi;
    let placed = 0;
    for (const t of inst) {
      cand.length = 0;
      for (const pl of p.types[t]!.pls) if ((lo & pl.lo) === 0 && (hi & pl.hi) === 0) cand.push(pl);
      if (!cand.length) break;
      const pl = cand[Math.floor(rnd() * cand.length)]!;
      lo |= pl.lo;
      hi |= pl.hi;
      placed++;
    }
    if (placed === inst.length) succ++;
    else {
      fails++;
      deadSum += placed / inst.length;
    }
  }
  return { succ, dead: fails ? Math.round((deadSum / fails) * 1000) : 0 };
}

/** 最初の盤で、ちょうど 1 通りの置き方でしかおおえないマスの数（人が最初に気づく「ここしかない」の数） */
export function forcedCells(p: Problem): number {
  const cover = new Array<number>(p.n * p.n).fill(0);
  for (const t of p.types) for (const pl of t.pls) for (const c of pl.cells) cover[c]!++;
  return p.open.reduce((s, o, i) => s + (o && cover[i] === 1 ? 1 : 0), 0);
}

/** 向きの制限つきで、ピースが全部おさまるか。pieces[i] = i 番のピースが取れる向きの一覧 */
export function solvableWith(n: number, open: boolean[], pieces: Cell[][][]): boolean {
  const N = n * n;
  const used = new Array<boolean>(pieces.length).fill(false);
  const occ = open.map((o) => !o);
  const rec = (left: number): boolean => {
    let c = 0;
    while (c < N && occ[c]) c++;
    if (c >= N) return left === 0;
    if (left === 0) return false;
    for (let i = 0; i < pieces.length; i++) {
      if (used[i]) continue;
      for (const sh of pieces[i]!) {
        const r0 = Math.floor(c / n) - sh[0]![0];
        const c0 = (c % n) - sh[0]![1];
        const cs: number[] = [];
        let good = true;
        for (const [dr, dc] of sh) {
          const rr = r0 + dr;
          const cc = c0 + dc;
          if (rr < 0 || cc < 0 || rr >= n || cc >= n || occ[rr * n + cc]) {
            good = false;
            break;
          }
          cs.push(rr * n + cc);
        }
        if (!good) continue;
        used[i] = true;
        cs.forEach((x) => (occ[x] = true));
        const r = rec(left - 1);
        cs.forEach((x) => (occ[x] = false));
        used[i] = false;
        if (r) return true;
      }
    }
    return false;
  };
  return rec(pieces.length);
}
