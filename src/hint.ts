// ヒント: まだ置かれていないピースを 1 つ、正しい位置に薄く見せる。
// 置いたピースに解と違うものがあれば、まずそれを指す。
import { placementsOf, setKey, type Parsed } from './logic.ts';

export type Hint =
  | { kind: 'wrong'; piece: number; text: string }
  | { kind: 'place'; piece: number; cells: number[]; why: 'cell' | 'piece' | 'first'; text: string };

const cache = new WeakMap<Parsed, Map<string, number[][]>>();
function placesOfType(P: Parsed, type: string): number[][] {
  let m = cache.get(P);
  if (!m) cache.set(P, (m = new Map()));
  let v = m.get(type);
  if (!v) {
    const def = P.pieces.find((p) => p.type === type)!;
    m.set(type, (v = placementsOf(def.orients, P.open, P.n)));
  }
  return v;
}

export const TEXT = {
  cell: 'ここは この ピースしか はいらない',
  piece: 'この ピースが はいるのは ここだけ',
  first: 'ここは この ピースで ぴったり',
  wrong: 'この ピースは ちがうみたい。はずして みよう',
};

/** placed[i] = i 番のピースが置いているマス（置いていなければ null） */
export function findHint(P: Parsed, placed: (number[] | null)[]): Hint | null {
  // 1. まちがって置いたピース
  for (let i = 0; i < placed.length; i++) {
    const cs = placed[i];
    if (cs && !P.solSets.has(setKey(cs))) return { kind: 'wrong', piece: i, text: TEXT.wrong };
  }
  const free = P.open.slice();
  placed.forEach((cs) => cs?.forEach((c) => (free[c] = false)));
  const rest = P.pieces.filter((p) => !placed[p.index]);
  if (!rest.length) return null;
  const typeLeft = new Map<string, number>();
  for (const p of rest) typeLeft.set(p.type, (typeLeft.get(p.type) ?? 0) + 1);
  // いまの空きマスにおさまる置き方（マスの集合で重複なし）
  const cands: { cells: number[]; type: string }[] = [];
  for (const type of typeLeft.keys()) {
    for (const cs of placesOfType(P, type)) if (cs.every((c) => free[c])) cands.push({ cells: cs, type });
  }
  const pieceOf = (type: string): number => rest.find((p) => p.type === type)!.index;
  // 2. あるマスをおおえる置き方が 1 つしかない
  const per = new Map<number, { cells: number[]; type: string }[]>();
  for (const c of cands) for (const x of c.cells) (per.get(x) ?? per.set(x, []).get(x)!).push(c);
  for (let x = 0; x < free.length; x++) {
    if (!free[x]) continue;
    const l = per.get(x) ?? [];
    if (l.length === 1) return { kind: 'place', piece: pieceOf(l[0]!.type), cells: l[0]!.cells, why: 'cell', text: TEXT.cell };
  }
  // 3. 1 枚しかないピースの入る場所が 1 つしかない
  for (const [type, k] of typeLeft) {
    const l = cands.filter((c) => c.type === type);
    if (k === 1 && l.length === 1) return { kind: 'place', piece: pieceOf(type), cells: l[0]!.cells, why: 'piece', text: TEXT.piece };
  }
  // 4. どちらも無ければ、いちばん若い空きマスをおおう解のピース
  const first = free.findIndex(Boolean);
  const sol = [...P.solSets].map((k) => k.split(',').map(Number)).find((cs) => cs.includes(first) && cs.every((c) => free[c]))!;
  const type = P.pieces.find((p) => setKey(p.sol) === setKey(sol))!.type;
  return { kind: 'place', piece: pieceOf(type), cells: sol, why: 'first', text: TEXT.first };
}
