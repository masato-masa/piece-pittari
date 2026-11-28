// 面の生成（npm run levels）。解の盤面を先に作り（空きマスをポリオミノに分ける）、
// 「ちがう敷き詰め方」がちょうど 1 つになるまで、穴・分けかたを少しずつ動かして探す。
// 乱数はすべてシード（ワールド番号 + 候補番号）から決まる。
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { isChiral, normalize, rotChanges, transform, cellsKey, type Cell, type LevelDef } from '../src/logic.ts';
import { buildProblem, countA, mulberry32, placeTotal, randomSuccess } from './solver.ts';

export interface WorldSpec {
  name: string;
  ns: number[];
  k: [number, number];
  fill: [number, number];
  maxMono: number;
  minTypes: number;
}
export const PER_WORLD = 5;
export const TRIALS = 3000;
export const WORLDS: WorldSpec[] = [
  { name: 'はじめの いっぽ', ns: [3], k: [2, 3], fill: [0.5, 1], maxMono: 1, minTypes: 2 },
  { name: 'ちいさな はこ', ns: [4], k: [3, 4], fill: [0.7, 0.95], maxMono: 0, minTypes: 3 },
  { name: 'ひろがる たな', ns: [5], k: [4, 5], fill: [0.6, 0.85], maxMono: 1, minTypes: 3 },
  { name: 'みどりの にわ', ns: [6], k: [5, 6], fill: [0.5, 0.75], maxMono: 1, minTypes: 4 },
  { name: 'ふしぎな もよう', ns: [6, 7], k: [6, 7], fill: [0.5, 0.75], maxMono: 1, minTypes: 4 },
  { name: 'ひみつの へや', ns: [7], k: [7, 8], fill: [0.5, 0.72], maxMono: 1, minTypes: 5 },
  { name: 'ながい ろうか', ns: [7, 8], k: [8, 9], fill: [0.5, 0.7], maxMono: 1, minTypes: 6 },
  { name: 'おおきな あなぐら', ns: [8], k: [9, 10], fill: [0.52, 0.7], maxMono: 1, minTypes: 6 },
];
/** ワールド 1 の導入: 1-1 はそのまま置くだけ、1-2 は回す、1-3 は裏返す */
export const MODES = ['none', 'rot', 'flip', 'free', 'free'] as const;
export type Mode = (typeof MODES)[number];
export const modeOf = (w: number, k: number): Mode => (w === 0 ? MODES[k]! : 'free');

const nbrs = (i: number, n: number): number[] => {
  const r = Math.floor(i / n);
  const c = i % n;
  const o: number[] = [];
  if (r > 0) o.push(i - n);
  if (r < n - 1) o.push(i + n);
  if (c > 0) o.push(i - 1);
  if (c < n - 1) o.push(i + 1);
  return o;
};
const connected = (cells: number[], n: number): boolean => {
  if (!cells.length) return false;
  const set = new Set(cells);
  const seen = new Set([cells[0]!]);
  const st = [cells[0]!];
  while (st.length) {
    for (const j of nbrs(st.pop()!, n)) {
      if (set.has(j) && !seen.has(j)) {
        seen.add(j);
        st.push(j);
      }
    }
  }
  return seen.size === cells.length;
};
const pick = <T,>(a: T[], rnd: () => number): T => a[Math.floor(rnd() * a.length)]!;
const shuffle = <T,>(a: T[], rnd: () => number): T[] => {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
};

/** 空きマスを、指定の大きさのピースに分ける（失敗なら null） */
function partition(open: boolean[], n: number, sizes: number[], rnd: () => number): number[] | null {
  const asg: number[] = open.map((o) => (o ? -2 : -1));
  const rest = sizes.slice();
  let id = 0;
  for (let c = 0; c < asg.length; c++) {
    if (asg[c] !== -2) continue;
    if (!rest.length) return null;
    const s = rest.splice(Math.floor(rnd() * rest.length), 1)[0]!;
    const cells = [c];
    while (cells.length < s) {
      const fr = [...new Set(cells.flatMap((x) => nbrs(x, n)).filter((j) => asg[j] === -2 && !cells.includes(j)))];
      if (!fr.length) return null;
      cells.push(pick(fr, rnd));
    }
    for (const x of cells) asg[x] = id;
    id++;
  }
  return id === sizes.length ? asg : null;
}

const cellsOf = (asg: number[], id: number): number[] => asg.flatMap((v, i) => (v === id ? [i] : []));
const shapeOfCells = (cells: number[], n: number): Cell[] => normalize(cells.map((i) => [Math.floor(i / n), i % n] as Cell));

function problemOf(asg: number[], n: number, K: number) {
  const shapes: Cell[][] = [];
  for (let id = 0; id < K; id++) shapes.push(shapeOfCells(cellsOf(asg, id), n));
  return buildProblem(n, asg.map((v) => v >= 0), shapes);
}

function mutate(asg: number[], n: number, rnd: () => number): number[] | null {
  const a = asg.slice();
  const kind = rnd();
  const occupied = a.flatMap((v, i) => (v >= 0 ? [i] : []));
  if (kind < 0.4) {
    // 隣り合う 2 つのピースを合わせて、別の分けかたにする
    const x = pick(occupied, rnd);
    const ys = nbrs(x, n).filter((j) => a[j]! >= 0 && a[j] !== a[x]);
    if (!ys.length) return null;
    const y = pick(ys, rnd);
    const pa = a[x]!;
    const pb = a[y]!;
    const U = [...cellsOf(a, pa), ...cellsOf(a, pb)];
    const lo = Math.max(1, U.length - 5);
    const hi = Math.min(5, U.length - 1);
    if (lo > hi) return null;
    const s = lo + Math.floor(rnd() * (hi - lo + 1));
    const A = [pick(U, rnd)];
    while (A.length < s) {
      const fr = [...new Set(A.flatMap((q) => nbrs(q, n)).filter((j) => U.includes(j) && !A.includes(j)))];
      if (!fr.length) return null;
      A.push(pick(fr, rnd));
    }
    const B = U.filter((i) => !A.includes(i));
    if (!connected(B, n)) return null;
    for (const i of A) a[i] = pa;
    for (const i of B) a[i] = pb;
    return a;
  }
  if (kind < 0.7) {
    // 境のマスを隣のピースへ渡す
    const x = pick(occupied, rnd);
    const ys = nbrs(x, n).filter((j) => a[j]! >= 0 && a[j] !== a[x]);
    if (!ys.length) return null;
    const q = a[pick(ys, rnd)]!;
    const p = a[x]!;
    const from = cellsOf(a, p).filter((i) => i !== x);
    if (cellsOf(a, q).length >= 5 || !from.length || !connected(from, n)) return null;
    a[x] = q;
    return a;
  }
  // 穴を動かす: 空きマス o を穴にして、穴 h を空きマスにする（隣のピースへ足す）
  const holes = a.flatMap((v, i) => (v === -1 ? [i] : []));
  if (!holes.length) return null;
  const h = pick(holes, rnd);
  const o = pick(occupied, rnd);
  const p = a[o]!;
  const left = cellsOf(a, p).filter((i) => i !== o);
  if (!left.length || !connected(left, n)) return null;
  a[o] = -1;
  const qs = nbrs(h, n).filter((j) => a[j]! >= 0 && cellsOf(a, a[j]!).length < 5);
  if (!qs.length) return null;
  a[h] = a[pick(qs, rnd)]!;
  return a;
}

export interface Cand {
  n: number;
  g: string; // 文字で表した解の盤面（t なし）
  letters: number;
  bases: Cell[][]; // 文字順のピース（解の向き）
  seed: number;
  nodes: number;
  succ: number;
  places: number;
  diff: number;
}

export const diffOf = (nodes: number, succ: number, places: number): number =>
  Math.round((Math.log10(nodes) + 0.6 * Math.log10(TRIALS / (succ + 0.5)) + 0.5 * Math.log10(places)) * 1000) / 1000;

export function candidate(w: number, seed: number): Cand | null {
  const spec = WORLDS[w]!;
  const rnd = mulberry32(w * 100003 + seed * 7919 + 17);
  const n = pick(spec.ns, rnd);
  const K = spec.k[0] + Math.floor(rnd() * (spec.k[1] - spec.k[0] + 1));
  const NN = n * n;
  const minOpen = Math.max(2 * K, Math.ceil(NN * spec.fill[0]));
  const maxOpen = Math.min(5 * K, Math.floor(NN * spec.fill[1]), NN);
  if (minOpen > maxOpen) return null;
  const openN = minOpen + Math.floor(rnd() * (maxOpen - minOpen + 1));
  let asg: number[] | null = null;
  for (let att = 0; att < 400 && !asg; att++) {
    const sizes = new Array<number>(K).fill(2);
    let add = openN - 2 * K;
    while (add > 0) {
      const i = Math.floor(rnd() * K);
      if (sizes[i]! < 5) {
        sizes[i]!++;
        add--;
      }
    }
    for (let s = 0; s < K; s++) {
      const i = Math.floor(rnd() * K);
      const j = Math.floor(rnd() * K);
      if (i !== j && sizes[i]! > 2 && sizes[j]! < 5 && rnd() < 0.5) {
        sizes[i]!--;
        sizes[j]!++;
      }
    }
    if (sizes.filter((s) => s === 1).length > spec.maxMono) continue;
    const holes = new Set(shuffle([...Array(NN).keys()], rnd).slice(0, NN - openN));
    asg = partition(Array.from({ length: NN }, (_, i) => !holes.has(i)), n, sizes, rnd);
  }
  if (!asg) return null;
  let cur = countA(problemOf(asg, n, K), 40).count;
  for (let it = 0; it < 700 && cur !== 1; it++) {
    const m = mutate(asg, n, rnd);
    if (!m) continue;
    const sizes = Array.from({ length: K }, (_, id) => cellsOf(m, id).length);
    if (sizes.some((s) => s < 1 || s > 5) || sizes.filter((s) => s === 1).length > spec.maxMono) continue;
    const c = countA(problemOf(m, n, K), 40).count;
    if (c <= cur || (c === cur + 1 && rnd() < 0.05)) {
      asg = m;
      cur = c;
    }
  }
  if (cur !== 1) return null;
  const prob = problemOf(asg, n, K);
  if (new Set(prob.types.map((t) => t.key)).size < spec.minTypes) return null;
  const { nodes } = countA(prob, 2);
  const succ = randomSuccess(prob, seed * 31 + w, TRIALS);
  const places = placeTotal(prob);
  // 文字の割り当てをでたらめにする（トレイの順が盤の位置を教えないように）
  const order = shuffle([...Array(K).keys()], rnd);
  const g = asg.map((v) => (v < 0 ? '#' : String.fromCharCode(97 + order.indexOf(v)))).join('');
  const bases: Cell[][] = [];
  for (let L = 0; L < K; L++) bases.push(shapeOfCells(cellsOf(asg, order[L]!), n));
  return { n, g, letters: K, bases, seed, nodes, succ, places, diff: diffOf(nodes, succ, places) };
}

export const suits = (mode: Mode, bases: Cell[][]): boolean =>
  mode === 'rot' ? bases.some((b) => rotChanges(b)) : mode === 'flip' ? bases.some((b) => isChiral(b)) : true;

/** トレイでの最初の向き（解の向きからの変換）。導入面は必要な操作だけにする */
export function trayT(bases: Cell[][], mode: Mode, seed: number): string {
  const rnd = mulberry32(seed * 977 + 5);
  if (mode === 'none') return bases.map(() => '0').join('');
  if (mode === 'rot') {
    const i = bases.findIndex((b) => rotChanges(b));
    return bases
      .map((b, k) => {
        if (k !== i) return '0';
        const ok = [1, 2, 3].filter((t) => cellsKey(transform(b, t)) !== cellsKey(b));
        return String(pick(ok, rnd));
      })
      .join('');
  }
  if (mode === 'flip') {
    const i = bases.findIndex((b) => isChiral(b));
    return bases.map((_, k) => (k === i ? String(4 + Math.floor(rnd() * 4)) : String(Math.floor(rnd() * 4)))).join('');
  }
  return bases.map(() => String(Math.floor(rnd() * 8))).join('');
}

/** 盤の回転・裏返し・文字の付け替えを同一視した名前（同じ面を二度出さないため） */
export function boardKey(g: string, n: number): string {
  let best = '';
  for (let t = 0; t < 8; t++) {
    const idx: number[] = [];
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        let rr = r;
        let cc = c;
        if (t & 4) cc = n - 1 - cc;
        for (let q = 0; q < (t & 3); q++) [rr, cc] = [cc, n - 1 - rr];
        idx.push(rr * n + cc);
      }
    }
    const grp = new Map<string, number[]>();
    idx.forEach((to, from) => {
      const ch = g[from]!;
      if (ch === '#') return;
      (grp.get(ch) ?? grp.set(ch, []).get(ch)!).push(to);
    });
    const key =
      [...grp.values()].map((v) => v.sort((a, b) => a - b).join(',')).sort().join('|') +
      '/' +
      idx.flatMap((to, from) => (g[from] === '#' ? [to] : [])).sort((a, b) => a - b).join(',');
    if (best === '' || key < best) best = key;
  }
  return best;
}

// ---- 選ぶ ----
const level = (w: number, k: number, c: Cand): LevelDef => ({
  id: `${w + 1}-${k + 1}`,
  n: c.n,
  g: c.g,
  t: trayT(c.bases, modeOf(w, k), c.seed),
  seed: c.seed,
  nodes: c.nodes,
  succ: c.succ,
  trials: TRIALS,
  places: c.places,
  diff: c.diff,
});
function main(): void {
  const t0 = Date.now();
  const out: { name: string; n: number; levels: LevelDef[] }[] = [];
  let prev = -Infinity;
  const POOL = Number(process.env.POOL ?? 90);
  for (let w = 0; w < WORLDS.length; w++) {
    const pool: Cand[] = [];
    let seed = 1;
    const seen = new Set<string>();
    while (pool.length < POOL && seed < (w === 0 ? 1500 : 5000)) {
      const c = candidate(w, seed++);
      if (!c) continue;
      const bk = `${c.n}:${boardKey(c.g, c.n)}`;
      if (seen.has(bk)) continue;
      seen.add(bk);
      pool.push(c);
    }
    pool.sort((a, b) => a.diff - b.diff);
    console.log(`W${w + 1} 候補 ${pool.length}（試した ${seed - 1}）diff ${pool[0]?.diff}〜${pool.at(-1)?.diff}`);
    const used = new Set<Cand>();
    const levels: LevelDef[] = [];
    let k0 = 0;
    if (w === 0) {
      // 導入: 裏返しが要る面を先に決め、その手前に「回す面」「置くだけの面」を並べる
      const flips = pool.filter((c) => suits('flip', c.bases));
      let done = false;
      for (const f of flips) {
        const rots = pool.filter((c) => c !== f && c.diff < f.diff && suits('rot', c.bases));
        const r = rots.at(-1);
        const nn = r && pool.find((c) => c !== f && c !== r && c.diff < r.diff);
        if (!r || !nn) continue;
        for (const [k, c] of [nn, r, f].entries()) {
          used.add(c);
          levels.push(level(w, k, c));
        }
        prev = f.diff;
        k0 = 3;
        done = true;
        break;
      }
      if (!done) throw new Error('導入の 3 面が作れない');
    }
    for (let k = k0; k < PER_WORLD; k++) {
      const mode = modeOf(w, k);
      const ok = pool.filter((c) => !used.has(c) && c.diff > prev + 0.01 && suits(mode, c.bases));
      if (!ok.length) throw new Error(`W${w + 1}-${k + 1}: 候補が足りない`);
      const target = 1.0 + (7.4 - 1.0) * ((w * PER_WORLD + k) / (WORLDS.length * PER_WORLD - 1));
      const c = ok.reduce((a, b) => (Math.abs(b.diff - target) < Math.abs(a.diff - target) ? b : a));
      used.add(c);
      prev = c.diff;
      levels.push(level(w, k, c));
    }
    out.push({ name: WORLDS[w]!.name, n: levels[0]!.n, levels });
  }
  writeFileSync(new URL('../src/levels.json', import.meta.url), JSON.stringify(out) + '\n');
  console.log(`書きました（${((Date.now() - t0) / 1000).toFixed(1)} 秒）`);
}
if (process.argv[1] === fileURLToPath(import.meta.url)) main();
