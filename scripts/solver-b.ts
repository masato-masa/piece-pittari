// 方式 B: 厳密被覆（Algorithm X）。ピース 1 枚ごとに項目を作り、同じ形の入れ替えは
// 「生の解の数 ÷ (同じ形の枚数の階乗の積)」で消す。方式 A とは探索の仕方も数え方も別。
import type { Problem } from './solver.ts';

const fact = (k: number): number => (k <= 1 ? 1 : k * fact(k - 1));

export function countB(p: Problem, limit: number): number {
  const F = p.types.reduce((a, t) => a * fact(t.count), 1);
  const rawLimit = limit * F;
  // 項目: 'c3' = マス 3、'p2' = ピース 2
  const X = new Map<string, Set<number>>();
  const Y: string[][] = [];
  p.open.forEach((o, i) => {
    if (o) X.set(`c${i}`, new Set());
  });
  p.pieceType.forEach((_, i) => X.set(`p${i}`, new Set()));
  p.pieceType.forEach((ti, i) => {
    for (const pl of p.types[ti]!.pls) {
      const row = [`p${i}`, ...pl.cells.map((c) => `c${c}`)];
      const id = Y.push(row) - 1;
      for (const it of row) X.get(it)!.add(id);
    }
  });
  let raw = 0;
  const solve = (): void => {
    if (raw >= rawLimit) return;
    if (X.size === 0) {
      raw++;
      return;
    }
    let best = '';
    let bs = Infinity;
    for (const [k, s] of X) {
      if (s.size < bs) {
        bs = s.size;
        best = k;
        if (bs === 0) return;
      }
    }
    for (const r of [...X.get(best)!]) {
      // 選ぶ: 行 r の項目を全部外し、衝突する行も外す
      const removed: [string, Set<number>][] = [];
      const touched: [string, number][] = [];
      for (const j of Y[r]!) {
        for (const i of X.get(j)!) {
          for (const k of Y[i]!) {
            if (k !== j && X.get(k)!.delete(i)) touched.push([k, i]);
          }
        }
        removed.push([j, X.get(j)!]);
        X.delete(j);
      }
      solve();
      for (let q = removed.length - 1; q >= 0; q--) X.set(removed[q]![0], removed[q]![1]);
      for (const [k, i] of touched) X.get(k)!.add(i);
      if (raw >= rawLimit) return;
    }
  };
  solve();
  return Math.min(limit, Math.floor(raw / F));
}
