// 全面の再検証（npm test）:
//   ・形: 8 ワールド × 5 面 = 40 面、盤 3〜8、ピース 2〜10 枚（1〜5 マス・つながっている）。
//   ・唯一解: 方式 A（若いマス優先の深さ優先）と方式 B（Algorithm X・同じ形の入れ替えを割り算で消す）が、どちらも「1」と数える。
//   ・数え方の照合: でたらめな小さい盤 500 個で A と B が一致する（解 0・1・複数を混ぜる）。
//   ・再現: シードから同じ盤・同じ指標が出る。トレイの最初の向きも再現できる。重複した盤（回転・裏返し込み）が無い。
//   ・導入: 1-1 は置くだけ、1-2 は回さないと解けない（回すだけで解ける）、1-3 は回すだけでは解けない（裏返しが要る）。導入 3 面はピース 2〜3 枚・モノミノなし。向きを制限した別のソルバーで確かめる。
//   ・ヒント: ヒントだけで最後まで完走でき、置く手は必ず解のなか。まちがったピースがあればまずそれを指す。
//   ・ランダム配置: でたらめ置きの成功率を測り直して、記録と同じ範囲か確かめる。
//   ・難度: 探索ノード数・でたらめ置きの通りにくさ・置き方の数・「ここしかない」マスの少なさ・行き詰まりの遅さ、の式が面の順に厳密に上がる（ワールドの平均も上がる）。
import data from '../src/levels.json' with { type: 'json' };
import { findHint } from '../src/hint.ts';
import { cellsAt, cellsKey, freeKey, isChiral, normalize, parseLevel, placementsOf, rotCw, setKey, transform, type Cell, type LevelDef } from '../src/logic.ts';
import { boardKey, candidate, diffOf, modeOf, PER_WORLD, solvableUnder, trayT, TRIALS, WORLDS } from './gen-levels.ts';
import { buildProblem, countA, mulberry32, placeTotal, randomSuccess } from './solver.ts';
import { countB } from './solver-b.ts';

let fails = 0;
const ok = (cond: boolean, msg: string): void => {
  if (!cond) {
    fails++;
    if (fails <= 40) console.error(`× ${msg}`);
  }
};

const all = data.flatMap((w, wi) => (w.levels as LevelDef[]).map((l, k) => ({ ...l, wi, k })));
const shapesOf = (l: LevelDef): Cell[][] => {
  const P = parseLevel(l);
  return P.pieces.map((p) => normalize(p.sol.map((i) => [Math.floor(i / l.n), i % l.n] as Cell)));
};
const connectedCells = (cs: number[], n: number): boolean => {
  const set = new Set(cs);
  const seen = new Set([cs[0]!]);
  const st = [cs[0]!];
  while (st.length) {
    const i = st.pop()!;
    for (const j of [i - n, i + n, i % n ? i - 1 : -1, (i + 1) % n ? i + 1 : -1]) {
      if (j >= 0 && j < n * n && set.has(j) && !seen.has(j)) {
        seen.add(j);
        st.push(j);
      }
    }
  }
  return seen.size === cs.length;
};

// ---- 形 ----
ok(data.length === 8, `ワールドが 8 つでない: ${data.length}`);
ok(all.length === 40, `面が 40 でない: ${all.length}`);
data.forEach((w, wi) => ok(w.levels.length === PER_WORLD, `W${wi + 1} の面数 ${w.levels.length}`));
ok(new Set(all.map((l) => l.id)).size === all.length, 'ID が重複している');
const t0 = Date.now();
let tA = 0;
let tB = 0;
const boardKeys = new Set<string>();
let minP = 99;
let maxP = 0;
for (const l of all) {
  const tag = `面 ${l.id}`;
  const P = parseLevel(l);
  ok(l.id === `${l.wi + 1}-${l.k + 1}`, `${tag}: ID が並びと合わない`);
  ok(l.n >= 3 && l.n <= 8 && l.g.length === l.n * l.n, `${tag}: 盤の大きさ`);
  ok(P.pieces.length >= 2 && P.pieces.length <= 10, `${tag}: ピース数 ${P.pieces.length}`);
  ok(l.t.length === P.pieces.length && /^[0-7]+$/.test(l.t), `${tag}: 向きの文字列`);
  minP = Math.min(minP, P.pieces.length);
  maxP = Math.max(maxP, P.pieces.length);
  for (const p of P.pieces) {
    ok(p.sol.length >= 1 && p.sol.length <= 5, `${tag}: ピース ${p.letter} の大きさ ${p.sol.length}`);
    ok(connectedCells(p.sol, l.n), `${tag}: ピース ${p.letter} がつながっていない`);
  }
  ok(P.pieces.map((p) => p.letter).join('') === 'abcdefghij'.slice(0, P.pieces.length), `${tag}: 文字が連続していない`);
  const bk = `${l.n}:${boardKey(l.g, l.n)}`;
  ok(!boardKeys.has(bk), `${tag}: 盤が重複している`);
  boardKeys.add(bk);

  // 唯一解（A・B）
  const prob = buildProblem(l.n, P.open, shapesOf(l));
  const a0 = performance.now();
  const ra = countA(prob, 2);
  const b0 = performance.now();
  const cb = countB(prob, 2);
  const b1 = performance.now();
  tA += b0 - a0;
  tB += b1 - b0;
  ok(ra.count === 1, `${tag}: 方式 A の解の数が ${ra.count}`);
  ok(cb === 1, `${tag}: 方式 B の解の数が ${cb}`);
  ok(ra.nodes === l.nodes, `${tag}: 探索ノード数の記録 ${ra.nodes}/${l.nodes}`);
  ok(placeTotal(prob) === l.places, `${tag}: 置き方の総数の記録`);

  // 再現
  const c = candidate(l.wi, l.seed);
  ok(!!c && c.g === l.g && c.nodes === l.nodes && c.succ === l.succ && c.places === l.places && c.forced === l.forced && c.dead === l.dead && c.diff === l.diff, `${tag}: シードから同じ面が再現できない`);
  if (c) ok(trayT(c, modeOf(l.wi, l.k)) === l.t, `${tag}: トレイの最初の向きが再現できない`);
  const openN = Array.from(l.g).filter((ch) => ch !== '#').length;
  ok(diffOf(l.nodes, l.succ, l.places, l.forced, openN, l.dead) === l.diff, `${tag}: 難度の式`);

  // 導入
  const need = P.pieces.map((p, i) => {
    const base = normalize(p.sol.map((x) => [Math.floor(x / l.n), x % l.n] as Cell));
    const init = p.orients[0]!;
    if (cellsKey(init) === cellsKey(base)) return 'none';
    let s = base;
    for (let r = 0; r < 4; r++) {
      if (cellsKey(s) === cellsKey(init)) return 'rot';
      s = rotCw(s);
    }
    void i;
    return 'flip';
  });
  // 導入 3 面: ピース 2〜3 枚・モノミノなしで、その操作をしないと解けない（回す・裏返すを制限したソルバーで確かめる）
  const init = P.pieces.map((p) => p.orients[0]!);
  const fixedOk = solvableUnder(l, init, 'fixed');
  const rotOk = solvableUnder(l, init, 'rot');
  const allOk = solvableUnder(l, init, 'all');
  ok(allOk, `${tag}: 回す・裏返すを許しても解けない`);
  if (l.wi === 0 && l.k < 3) {
    ok(P.pieces.length >= 2 && P.pieces.length <= 3, `${tag}: 導入のピース数 ${P.pieces.length}`);
    ok(P.pieces.every((p) => p.sol.length >= 2), `${tag}: 導入にモノミノがある`);
  }
  if (l.id === '1-1') ok(fixedOk && need.every((x) => x === 'none'), '1-1: 回さなくても置けるはず');
  if (l.id === '1-2') ok(!fixedOk && rotOk && !need.includes('flip'), `1-2: 回さないと解けず、回すだけで解けるはず（そのまま ${fixedOk}・回す ${rotOk}）`);
  if (l.id === '1-3') ok(!rotOk && allOk && need.includes('flip') && P.pieces.some((p) => isChiral(p.sol.map((x) => [Math.floor(x / l.n), x % l.n] as Cell))), `1-3: 回すだけでは解けず、裏返しが要るはず（回す ${rotOk}）`);
  // ふつうの面は、最初の向きがばらけている
  if (l.wi >= 1) ok(need.some((x) => x !== 'none'), `${tag}: 最初から全部そろっている`);
}

// ---- 難度 ----
for (let i = 1; i < all.length; i++) ok(all[i]!.diff > all[i - 1]!.diff, `難度が上がっていない: ${all[i - 1]!.id}(${all[i - 1]!.diff}) → ${all[i]!.id}(${all[i]!.diff})`);
const worldAvg = data.map((w) => (w.levels as LevelDef[]).reduce((s, l) => s + l.diff, 0) / w.levels.length);
for (let w = 1; w < 8; w++) ok(worldAvg[w]! > worldAvg[w - 1]!, `ワールドの平均難度が上がっていない: W${w} → W${w + 1}`);
// 3 つの指標がそれぞれ大づかみに上がる（後半 8 面の平均 > 前半 8 面の平均）
const avg = (xs: number[]): number => xs.reduce((a, b) => a + b, 0) / xs.length;
ok(avg(all.slice(32).map((l) => Math.log10(l.nodes))) > avg(all.slice(0, 8).map((l) => Math.log10(l.nodes))) + 1, '探索ノード数が増えていない');
ok(avg(all.slice(32).map((l) => l.succ)) < avg(all.slice(0, 8).map((l) => l.succ)), 'ランダム配置の成功率が下がっていない');

// ---- ランダム配置の測り直し（別のシード・10 倍の試行）----
let rSucc = 0;
for (const l of all) {
  const P = parseLevel(l);
  const prob = buildProblem(l.n, P.open, shapesOf(l));
  const s = randomSuccess(prob, 99991 + l.seed, TRIALS * 10);
  const re = s / (TRIALS * 10);
  const rec = l.succ / TRIALS;
  // 記録（3000 回）と測り直し（30000 回）が、二項分布のゆれ（4σ + 小さな余裕）の中で合う
  const sd = Math.sqrt(Math.max(re, 1 / TRIALS) / TRIALS);
  ok(Math.abs(re - rec) <= 4 * sd + 0.003, `${l.id}: ランダム成功率の測り直しが記録と合わない（${re.toFixed(4)} / ${rec.toFixed(4)}）`);
  rSucc += s > 0 ? 1 : 0;
}

// ---- 数え方の照合（A・B）----
const rnd = mulberry32(20261129);
let zero = 0;
let one = 0;
let many = 0;
let mism = 0;
const SHAPES: Cell[][] = [];
for (let t = 0; t < 500; t++) {
  const n = 3 + (t % 3); // 3〜5
  const NN = n * n;
  // でたらめに空きマスを分ける（つながりは問わない: 形は任意の並び）
  const holes = Math.floor(rnd() * 5);
  const idx = [...Array(NN).keys()].sort(() => rnd() - 0.5);
  const open = Array<boolean>(NN).fill(true);
  idx.slice(0, holes).forEach((i) => (open[i] = false));
  // 空きマスを、つながった塊（1〜4 マス）へ貪欲に分ける
  const asg: number[] = open.map((o) => (o ? -2 : -1));
  let id = 0;
  for (let c = 0; c < NN; c++) {
    if (asg[c] !== -2) continue;
    const want = t % 4 === 0 ? 1 + Math.floor(rnd() * 5) : 3 + Math.floor(rnd() * 3);
    const cells = [c];
    asg[c] = id;
    while (cells.length < want) {
      const fr = cells.flatMap((x) => [x - n, x + n, x % n ? x - 1 : -1, (x + 1) % n ? x + 1 : -1]).filter((j) => j >= 0 && j < NN && asg[j] === -2);
      if (!fr.length) break;
      const j = fr[Math.floor(rnd() * fr.length)]!;
      asg[j] = id;
      cells.push(j);
    }
    id++;
  }
  const part: number[][] = Array.from({ length: id }, (_, k) => asg.flatMap((v, i) => (v === k ? [i] : [])));
  // 3 割は、ピース間で 1 マス動かして（つながらなくてもよい）、解が無い盤・変わる盤にする
  if (t % 10 < 3 && id >= 2) {
    const a = part[Math.floor(rnd() * id)]!;
    const b = part[Math.floor(rnd() * id)]!;
    if (a !== b && a.length > 1) b.push(a.splice(Math.floor(rnd() * a.length), 1)[0]!);
  }
  const shapes: Cell[][] = part.map((cs) => normalize(cs.map((i) => [Math.floor(i / n), i % n] as Cell)));
  if (shapes.length > 9) continue;
  // 1 割は空きマスを 1 つ足して、面積が合わない（解が 0 個の）盤にする
  if (t % 10 === 5) {
    const hi = open.indexOf(false);
    if (hi >= 0) open[hi] = true;
  }
  const prob = buildProblem(n, open, shapes);
  const a = countA(prob, 6).count;
  const b = countB(prob, 6);
  if (a !== b) {
    mism++;
    ok(false, `数え方が食い違う: n=${n} A=${a} B=${b}`);
  }
  if (a === 0) zero++;
  else if (a === 1) one++;
  else many++;
  SHAPES.push(shapes[0]!);
}
ok(zero + one + many >= 400 && many >= 40 && one >= 40 && zero >= 20, `照合の盤が偏っている（1 個 ${one} / 複数 ${many}）`);
// 同じ形の入れ替えを正しく割る: 同じ形 4 枚が 2×2 を敷く / 4 枚の I を 4×4 の縦横に
{
  const P = buildProblem(2, [true, true, true, true], [[[0, 0], [0, 1]], [[0, 0], [0, 1]]] as Cell[][]);
  ok(countA(P, 9).count === 2 && countB(P, 9) === 2, '2×2 を横 2 枚の I で敷く: 縦 2 枚と横 2 枚の 2 通りのはず');
  const Q = buildProblem(2, [true, true, true, true], [[[0, 0]], [[0, 0]], [[0, 0]], [[0, 0]]] as Cell[][]);
  ok(countA(Q, 9).count === 1 && countB(Q, 9) === 1, 'モノミノ 4 枚で 2×2: 1 通りのはず');
  // 自分自身が対称（正方形）でも数えすぎない
  const R = buildProblem(2, [true, true, true, true], [[[0, 0], [0, 1], [1, 0], [1, 1]]] as Cell[][]);
  ok(countA(R, 9).count === 1 && countB(R, 9) === 1, '正方形 1 枚で 2×2: 1 通りのはず');
}

// ---- ヒント ----
const whyCount = { cell: 0, piece: 0, first: 0 };
let hintMoves = 0;
let wrongOk = 0;
for (const l of all) {
  const P = parseLevel(l);
  const n = l.n;
  const placed: (number[] | null)[] = P.pieces.map(() => null);
  let guard = 0;
  while (placed.some((x) => !x) && guard++ < 20) {
    const h = findHint(P, placed);
    ok(!!h && h.kind === 'place', `${l.id}: ヒントが出ない`);
    if (!h || h.kind !== 'place') break;
    ok(P.solSets.has(setKey(h.cells)), `${l.id}: ヒントが解の外`);
    ok(!placed[h.piece] && P.pieces[h.piece]!.type === freeKey(normalize(h.cells.map((i) => [Math.floor(i / n), i % n] as Cell))), `${l.id}: ヒントのピースの形が違う`);
    ok(h.text.length > 0, `${l.id}: ヒントの文が空`);
    placed[h.piece] = h.cells;
    whyCount[h.why]++;
    hintMoves++;
  }
  ok(placed.every((x) => !!x), `${l.id}: ヒントだけで完走できない`);
  // 解のあいだでたらめな部分的な置き方 → ヒントは解のなか
  for (let rep = 0; rep < 6; rep++) {
    const part: (number[] | null)[] = P.pieces.map((p) => (rnd() < 0.5 ? p.sol : null));
    if (part.every((x) => x)) continue;
    // 同じ形のピースの入れ替え: 解のマスをそのまま使うので、解の集合のなかにある
    const h = findHint(P, part);
    ok(!!h && h.kind === 'place' && P.solSets.has(setKey(h.cells)) && h.cells.every((c) => !part.some((x) => x?.includes(c))), `${l.id}: 途中からのヒントが不正`);
  }
  // まちがったピース: 空きマスにおさまる、解にない置き方 → まずそれを指す
  const pi = Math.floor(rnd() * P.pieces.length);
  const p = P.pieces[pi]!;
  const wrong = placementsOf(p.orients, P.open, n).find((cs) => !P.solSets.has(setKey(cs)));
  if (wrong) {
    const part: (number[] | null)[] = P.pieces.map(() => null);
    part[pi] = wrong;
    const h = findHint(P, part);
    if (h?.kind === 'wrong' && h.piece === pi) wrongOk++;
    else ok(false, `${l.id}: まちがいを指さない`);
  }
  void cellsAt;
  void transform;
}

// ---- 報告 ----
for (let w = 0; w < 8; w++) {
  const ls = (data[w]!.levels as LevelDef[]).map((l) => ({ ...l, P: parseLevel(l).pieces.length }));
  console.log(
    `W${w + 1} ${WORLDS[w]!.name} ${ls[0]!.n}×${ls[0]!.n}  ピース ${Math.min(...ls.map((l) => l.P))}〜${Math.max(...ls.map((l) => l.P))}  ノード ${ls[0]!.nodes}→${ls[4]!.nodes}  成功率 ${(ls[0]!.succ / TRIALS).toFixed(3)}→${(ls[4]!.succ / TRIALS).toFixed(4)}  難度 ${ls[0]!.diff}→${ls[4]!.diff}`,
  );
}
console.log(
  `面 ${all.length} | 唯一解 A=B=1: ${all.length}/${all.length} 面（A ${tA.toFixed(0)}ms・B ${tB.toFixed(0)}ms） | 照合 ${zero + one + many} 盤 A=B（0 個 ${zero}・1 個 ${one}・複数 ${many}・食い違い ${mism}）` +
    ` | ヒント完走 ${hintMoves} 手（理由 cell ${whyCount.cell} / piece ${whyCount.piece} / first ${whyCount.first}）・まちがい指摘 ${wrongOk}` +
    ` | ピース ${minP}〜${maxP} 枚 | ランダム置きで当たった面 ${rSucc}/${all.length} | ${((Date.now() - t0) / 1000).toFixed(1)} 秒`,
);
if (fails) {
  console.error(`\n失敗 ${fails} 件`);
  process.exit(1);
}
console.log('すべて合格');
