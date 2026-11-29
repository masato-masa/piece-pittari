import { findHint, type Hint } from '../../hint.ts';
import { getLevel, nextLevelId, parsedOf } from '../../levels.ts';
import { cellsAt, cellsKey, flipH, isChiral, normalize, rotCw, setKey, type Cell, type PieceDef } from '../../logic.ts';
import { colorOf, pieceSvg } from '../art.ts';
import { iconBack, iconFlip, iconGear, iconHelp, iconHint, iconReset, iconUndo } from '../icons.ts';
import { openHelpSheet, openSettingsSheet } from '../sheets.ts';
import { sfx } from '../sfx.ts';
import type { Deps } from '../types.ts';

const stars = (n: number): string => [0, 1, 2].map((i) => `<span class="star${i < n ? ' on' : ''}">★</span>`).join('');

/** 導入面のひとこと */
const TUTORIAL: Record<string, string> = {
  '1-1': 'ピースを ドラッグして、ぼーどの あきマスに おこう',
  '1-2': 'ピースを タップすると まわるよ',
  '1-3': 'このピースは ⇆ で うらがえそう',
};

interface At {
  r: number;
  c: number;
}
interface P {
  def: PieceDef;
  oi: number; // いまの向き（def.orients の番号）
  at: At | null;
  el: HTMLElement;
  slot: { x: number; y: number; s: number };
}
interface Snap {
  oi: number;
  at: At | null;
}

const MOVE_PX = 7;
/** 調整用（?debug で書き換えて測る）。SNAP = 吸着する距離（マス）、LIFT = 指とピースのすきま（px） */
const TUNE = { SNAP: 1.5, LIFT: 14 };

export function renderGame(root: HTMLElement, levelId: string, deps: Deps): () => void {
  const def = getLevel(levelId);
  if (!def) {
    deps.go({ screen: 'home' });
    return () => {};
  }
  const level = def;
  const P0 = parsedOf(level);
  const n = P0.n;
  const next = nextLevelId(level.id);

  const pieces: P[] = P0.pieces.map((d) => ({ def: d, oi: 0, at: null, el: document.createElement('div'), slot: { x: 0, y: 0, s: 0 } }));
  let hints = 0;
  let cleared = false;
  let flipped = false;
  let disposed = false;
  const hist: Snap[][] = [];
  let hint: Hint | null = null;
  /** いちばん最近さわったピース。⇆ ボタンはこのピースを裏返す */
  let sel: P | null = null;
  let ghost: HTMLElement | null = null;
  const timers = new Set<number>();
  const later = (fn: () => void, ms: number): void => {
    const id = window.setTimeout(() => {
      timers.delete(id);
      if (!disposed) fn();
    }, ms);
    timers.add(id);
  };

  const cellHtml = Array.from({ length: n * n }, (_, i) => `<span class="cell${P0.open[i] ? ' open' : ' hole'}${((Math.floor(i / n) + (i % n)) & 1) && P0.open[i] ? ' alt' : ''}" data-i="${i}"></span>`).join('');

  root.innerHTML = `
    <div class="app app-game game-screen">
      <header class="header">
        <div class="header-row">
          <div class="header-left"><button class="icon-btn back-btn" type="button" aria-label="もどる">${iconBack()}</button></div>
          <h1 class="title">ステージ ${level.id}</h1>
          <div class="header-actions">
            <button class="icon-btn help-btn" type="button" aria-label="遊びかた">${iconHelp()}</button>
            <button class="icon-btn settings-btn" type="button" aria-label="設定">${iconGear()}</button>
          </div>
        </div>
        <div class="status-bar">
          <span class="stat"><span class="stat-label">のこり</span><span class="stat-num left">0</span><span class="stat-label">ピース</span></span>
          <span class="stat hints-stat" hidden><span class="stat-label">ヒント</span><span class="stat-num hints">0</span></span>
        </div>
      </header>
      <div class="board-wrap"><div class="board" style="--n:${n}">${cellHtml}</div></div>
      <p class="msg" aria-live="polite"></p>
      <div class="tray"></div>
      <footer class="footer tools">
        <button class="tool flip-btn" type="button" aria-label="えらんだピースを うらがえす" disabled>${iconFlip()}</button>
        <button class="tool undo-btn" type="button" aria-label="ひとつもどす" disabled>${iconUndo()}</button>
        <button class="tool retry-btn" type="button" aria-label="やりなおし">${iconReset()}</button>
        <button class="tool hint-btn" type="button" aria-label="ヒント">${iconHint()}</button>
      </footer>
      <div class="overlay game-message" hidden>
        <div class="sheet message-card">
          <p class="message-title">ぴったり!</p>
          <p class="message-stars"></p>
          <p class="message-sub"></p>
          <div class="message-buttons">
            <button class="sheet-btn next-btn" type="button">つぎへ</button>
            <button class="sheet-btn quiet again-btn" type="button">もういちど</button>
            <button class="sheet-btn quiet select-btn" type="button">ステージへ</button>
          </div>
        </div>
      </div>
    </div>`;
  const screen = root.querySelector<HTMLElement>('.game-screen')!;
  const q = <T extends HTMLElement>(s: string): T => root.querySelector<T>(s)!;
  const boardEl = q('.board');
  const boardWrap = q('.board-wrap');
  const trayEl = q('.tray');
  const msgEl = q('.msg');
  const undoBtn = q<HTMLButtonElement>('.undo-btn');
  const flipBtn = q<HTMLButtonElement>('.flip-btn');
  const cellEls = Array.from(boardEl.querySelectorAll<HTMLElement>('.cell'));
  if (!next) q('.next-btn').setAttribute('hidden', '');

  // ---- 向き ----
  const shapeOf = (p: P): readonly Cell[] => p.def.orients[p.oi]!;
  const dims = (p: P): { w: number; h: number } => {
    const s = shapeOf(p);
    return { h: Math.max(...s.map((c) => c[0])) + 1, w: Math.max(...s.map((c) => c[1])) + 1 };
  };
  const indexOfShape = (p: P, cells: readonly Cell[]): number => {
    const k = cellsKey(cells);
    return p.def.orients.findIndex((o) => cellsKey(o) === k);
  };
  const cellsOfP = (p: P, at: At | null = p.at): number[] | null => (at ? cellsAt(shapeOf(p), at.r, at.c, n) : null);

  // ---- 配置の計算 ----
  let bc = 40; // 盤の 1 マスの px
  let bx = 0; // 盤のマス (0,0) の左上（.game-screen 基準）
  let by = 0;
  let ts = 14; // トレイでの 1 マスの px
  let trayX = 0;
  let trayY = 0;

  const rel = (el: Element): { x: number; y: number; w: number; h: number } => {
    const a = el.getBoundingClientRect();
    const b = screen.getBoundingClientRect();
    return { x: a.left - b.left, y: a.top - b.top, w: a.width, h: a.height };
  };

  const layout = (): void => {
    const W = boardWrap.clientWidth;
    const H = boardWrap.clientHeight;
    const pad = 4;
    bc = Math.max(12, Math.floor(Math.min((W - 2 * pad) / n, (H - 2 * pad) / n, 58)));
    boardEl.style.width = `${n * bc + 2 * pad}px`;
    boardEl.style.height = `${n * bc + 2 * pad}px`;
    boardEl.style.setProperty('--bc', `${bc}px`);
    const b = rel(boardEl);
    bx = b.x + pad;
    by = b.y + pad;
    // トレイ: 1 枚ずつ「いちばん長い辺」ぶんの正方形の枠を持つ（回しても配置が動かない）
    const t0 = rel(trayEl);
    const t = { x: t0.x, y: t0.y, w: t0.w - 12, h: t0.h - 12 };
    trayX = t0.x + 6;
    trayY = t0.y + 6;
    const order = pieces
      .map((p) => ({ p, m: Math.max(...p.def.orients.flatMap((o) => [Math.max(...o.map((c) => c[0])) + 1, Math.max(...o.map((c) => c[1])) + 1])) }))
      .sort((a, c) => c.m - a.m || a.p.def.index - c.p.def.index);
    const gap = 6;
    const pack = (s: number): { rows: { it: typeof order; w: number; h: number }[]; H: number } => {
      const rows: { it: typeof order; w: number; h: number }[] = [];
      let cur = { it: [] as typeof order, w: 0, h: 0 };
      for (const o of order) {
        const side = o.m * s;
        if (cur.it.length && cur.w + gap + side > t.w) {
          rows.push(cur);
          cur = { it: [], w: 0, h: 0 };
        }
        cur.w += (cur.it.length ? gap : 0) + side;
        cur.h = Math.max(cur.h, side);
        cur.it.push(o);
      }
      rows.push(cur);
      return { rows, H: rows.reduce((a, r) => a + r.h, 0) + gap * (rows.length - 1) };
    };
    let s = Math.min(26, bc * 0.72);
    let pk = pack(s);
    while (s > 6 && (pk.H > t.h || pk.rows.some((r) => r.w > t.w))) {
      s -= 0.5;
      pk = pack(s);
    }
    ts = s;
    let y = (t.h - pk.H) / 2;
    for (const r of pk.rows) {
      let x = (t.w - r.w) / 2;
      for (const o of r.it) {
        o.p.slot = { x, y, s: o.m * s };
        x += o.m * s + gap;
      }
      y += r.h + gap;
    }
    for (const p of pieces) drawPiece(p);
    placeAll(false);
  };

  const drawPiece = (p: P): void => {
    const { w, h } = dims(p);
    p.el.style.width = `${w * bc}px`;
    p.el.style.height = `${h * bc}px`;
    p.el.innerHTML = pieceSvg(shapeOf(p), colorOf(p.def.typeIndex));
  };

  const poseOf = (p: P): { x: number; y: number; k: number } => {
    const { w, h } = dims(p);
    if (p.at) return { x: bx + p.at.c * bc, y: by + p.at.r * bc, k: 1 };
    return { x: trayX + p.slot.x + (p.slot.s - w * ts) / 2, y: trayY + p.slot.y + (p.slot.s - h * ts) / 2, k: ts / bc };
  };
  const put = (p: P, x: number, y: number, k: number): void => {
    p.el.style.transform = `translate(${x}px,${y}px) scale(${k})`;
  };
  const placeOne = (p: P): void => {
    const o = poseOf(p);
    put(p, o.x, o.y, o.k);
  };
  const placeAll = (animate: boolean): void => {
    for (const p of pieces) {
      p.el.classList.toggle('anim', animate);
      placeOne(p);
    }
  };

  // ---- 状態 ----
  const snapshot = (): Snap[] => pieces.map((p) => ({ oi: p.oi, at: p.at ? { ...p.at } : null }));
  const pushHist = (): void => {
    hist.push(snapshot());
    if (hist.length > 200) hist.shift();
  };
  const occupancy = (skip: P | null): number[] => {
    const o = new Array<number>(n * n).fill(-1);
    for (const p of pieces) {
      if (p === skip || !p.at) continue;
      for (const c of cellsOfP(p)!) o[c] = p.def.index;
    }
    return o;
  };
  const fits = (p: P, shape: readonly Cell[], r: number, c: number, occ: number[]): boolean => {
    const cs = cellsAt(shape, r, c, n);
    return !!cs && cs.every((i) => P0.open[i] && occ[i] === -1);
  };

  const placedCount = (): number => pieces.filter((p) => p.at).length;

  let msgTimer = 0;
  const say = (text: string, ms = 0): void => {
    window.clearTimeout(msgTimer);
    msgEl.textContent = text;
    if (ms > 0) msgTimer = window.setTimeout(() => (msgEl.textContent = TUTORIAL[level.id] ?? ''), ms);
  };
  const idleMsg = (): void => say(TUTORIAL[level.id] ?? '');

  const clearHint = (): void => {
    hint = null;
    ghost?.remove();
    ghost = null;
    for (const p of pieces) p.el.classList.remove('hinted', 'bad');
  };

  const persist = (): void => {
    if (cleared) return;
    const untouched = pieces.every((p) => !p.at && p.oi === 0);
    if (untouched && hints === 0) deps.store.dropSave(level.id);
    else deps.store.setProgress(level.id, { s: pieces.map((p) => (p.at ? `${p.oi}.${p.at.r}.${p.at.c}` : `${p.oi}`)).join(';'), h: hints });
  };

  const refresh = (): void => {
    q('.left').textContent = String(pieces.length - placedCount());
    q('.hints').textContent = String(hints);
    q('.hints-stat').hidden = hints === 0;
    undoBtn.disabled = hist.length === 0 || cleared;
    flipBtn.disabled = cleared || !sel || !isChiral(shapeOf(sel));
    flipBtn.classList.toggle('nudge', level.id === '1-3' && !flipBtn.disabled && !flipped);
    pieces.forEach((p) => p.el.classList.toggle('sel', p === sel && !cleared));
    pieces.forEach((p) => {
      p.el.classList.toggle('on-board', !!p.at);
    });
  };

  const win = (): void => {
    cleared = true;
    clearHint();
    const s = deps.store.record(level.id, hints);
    refresh();
    sfx.clear();
    boardEl.classList.add('win');
    pieces.forEach((p, i) => later(() => p.el.classList.add('hop'), i * 70));
    later(() => {
      q('.message-stars').innerHTML = stars(s);
      q('.message-sub').textContent = hints ? `ヒント ${hints} かい` : '';
      q('.game-message').hidden = false;
    }, 1000 + pieces.length * 40);
  };

  const afterChange = (): void => {
    refresh();
    persist();
    if (placedCount() === pieces.length) win();
  };

  // ---- 続きから ----
  const restore = (): void => {
    const saved = deps.store.progress(level.id);
    if (!saved) return;
    const parts = saved.s.split(';');
    if (parts.length !== pieces.length) return void deps.store.dropSave(level.id);
    const occ = new Array<number>(n * n).fill(-1);
    const plan: { oi: number; at: At | null }[] = [];
    for (let i = 0; i < parts.length; i++) {
      const f = parts[i]!.split('.').map(Number);
      const p = pieces[i]!;
      const oi = f[0]!;
      if (!Number.isInteger(oi) || oi < 0 || oi >= p.def.orients.length) return void deps.store.dropSave(level.id);
      if (f.length === 3) {
        const cs = cellsAt(p.def.orients[oi]!, f[1]!, f[2]!, n);
        if (!cs || !cs.every((c) => P0.open[c] && occ[c] === -1)) return void deps.store.dropSave(level.id);
        cs.forEach((c) => (occ[c] = i));
        plan.push({ oi, at: { r: f[1]!, c: f[2]! } });
      } else plan.push({ oi, at: null });
    }
    if (plan.every((x) => x.at)) return void deps.store.dropSave(level.id);
    plan.forEach((x, i) => {
      pieces[i]!.oi = x.oi;
      pieces[i]!.at = x.at;
    });
    hints = Math.max(0, Math.floor(saved.h) || 0);
  };

  // ---- ピースの DOM ----
  for (const p of pieces) {
    p.el.className = 'piece';
    p.el.dataset.i = String(p.def.index);
    screen.appendChild(p.el);
  }
  restore();
  // 1-3 は、裏返しが要るピースを最初から選んでおく（⇆ がすぐ押せる）
  if (level.id === '1-3') sel = pieces.find((p) => Number(level.t[p.def.index]) >= 4 && p.oi === 0) ?? null;
  idleMsg();
  layout();
  refresh();
  const ro = new ResizeObserver(() => layout());
  ro.observe(boardWrap);
  ro.observe(trayEl);

  // ---- 回す・裏返す ----
  /** 置いたピースを、中心を保ったまま変形する。置けなければ false */
  const reshape = (p: P, kind: 'rot' | 'flip'): boolean => {
    const cur = shapeOf(p);
    const nxt = normalize(kind === 'rot' ? rotCw(cur) : flipH(cur));
    const ni = indexOfShape(p, nxt);
    if (ni < 0) return false;
    if (!p.at) {
      p.oi = ni;
      drawPiece(p);
      return true;
    }
    const d0 = dims(p);
    const nd = { h: Math.max(...nxt.map((c) => c[0])) + 1, w: Math.max(...nxt.map((c) => c[1])) + 1 };
    const cr = p.at.r + d0.h / 2 - nd.h / 2;
    const cc = p.at.c + d0.w / 2 - nd.w / 2;
    const occ = occupancy(p);
    let best: At | null = null;
    let bd = Infinity;
    for (let r = Math.floor(cr) - 2; r <= Math.ceil(cr) + 2; r++) {
      for (let c = Math.floor(cc) - 2; c <= Math.ceil(cc) + 2; c++) {
        if (!fits(p, nxt, r, c, occ)) continue;
        const dd = Math.hypot(r - cr, c - cc);
        if (dd < bd) {
          bd = dd;
          best = { r, c };
        }
      }
    }
    if (!best || bd > 2.3) return false;
    pushHist();
    p.oi = ni;
    p.at = best;
    drawPiece(p);
    return true;
  };

  const spin = (p: P, kind: 'rot' | 'flip'): void => {
    clearHint();
    const ok = reshape(p, kind);
    if (!ok) {
      sfx.bounce();
      p.el.classList.remove('shake');
      void p.el.offsetWidth;
      p.el.classList.add('shake');
      say('ここでは かえられないよ', 1800);
      return;
    }
    p.el.classList.add('anim');
    placeOne(p);
    p.el.classList.remove('turn');
    void p.el.offsetWidth;
    p.el.classList.add('turn');
    if (kind === 'rot') sfx.rotate();
    else sfx.flip();
    afterChange();
  };

  // ---- ドラッグ ----
  interface Drag {
    p: P;
    id: number;
    sx: number;
    sy: number;
    gx: number;
    gy: number;
    started: boolean;
    snap: At | null;
  }
  let drag: Drag | null = null;

  const pointerPos = (ev: PointerEvent): { x: number; y: number } => {
    const b = screen.getBoundingClientRect();
    return { x: ev.clientX - b.left, y: ev.clientY - b.top };
  };

  const findSnap = (p: P, x: number, y: number): At | null => {
    const fx = (x - bx) / bc;
    const fy = (y - by) / bc;
    const occ = occupancy(p);
    const sh = shapeOf(p);
    let best: At | null = null;
    let bd = Infinity;
    for (let r = Math.round(fy) - 1; r <= Math.round(fy) + 1; r++) {
      for (let c = Math.round(fx) - 1; c <= Math.round(fx) + 1; c++) {
        if (!fits(p, sh, r, c, occ)) continue;
        const dd = Math.hypot(r - fy, c - fx);
        if (dd < bd) {
          bd = dd;
          best = { r, c };
        }
      }
    }
    return best && bd <= TUNE.SNAP ? best : null;
  };

  const showSnap = (p: P, at: At | null): void => {
    const on = new Set(at ? cellsAt(shapeOf(p), at.r, at.c, n)! : []);
    cellEls.forEach((el, i) => el.classList.toggle('pv', on.has(i)));
  };

  const bounceHome = (p: P): void => {
    p.el.classList.remove('drag');
    p.el.classList.add('anim', 'springy');
    placeOne(p);
    later(() => p.el.classList.remove('springy'), 420);
  };

  const onDown = (ev: PointerEvent, p: P): void => {
    if (cleared || drag || (ev.pointerType === 'mouse' && ev.button !== 0)) return;
    ev.preventDefault();
    const pos = pointerPos(ev);
    p.el.setPointerCapture(ev.pointerId);
    drag = { p, id: ev.pointerId, sx: pos.x, sy: pos.y, gx: 0, gy: 0, started: false, snap: null };
  };

  const onMove = (ev: PointerEvent): void => {
    const d = drag;
    if (!d || ev.pointerId !== d.id) return;
    const pos = pointerPos(ev);
    if (!d.started) {
      if (Math.hypot(pos.x - d.sx, pos.y - d.sy) < MOVE_PX) return;
      d.started = true;
      const p = d.p;
      clearHint();
      sel = p;
      const { w, h } = dims(p);
      if (p.at) {
        d.gx = d.sx - (bx + p.at.c * bc);
        d.gy = d.sy - (by + p.at.r * bc) + TUNE.LIFT + 2;
      } else {
        d.gx = (w * bc) / 2;
        d.gy = h * bc + TUNE.LIFT;
      }
      p.el.classList.remove('anim', 'springy', 'hop');
      p.el.classList.add('drag', 'lift');
      later(() => p.el.classList.remove('lift'), 130);
      sfx.pick();
      if (p.at) {
        // 持ち上げた時点で盤から外れる（元の位置には残さない）
        pushHist();
        p.at = null;
        refresh();
      }
    }
    const x = pos.x - d.gx;
    const y = pos.y - d.gy;
    put(d.p, x, y, 1);
    d.snap = findSnap(d.p, x, y);
    showSnap(d.p, d.snap);
  };

  const onUp = (ev: PointerEvent): void => {
    const d = drag;
    if (!d || ev.pointerId !== d.id) return;
    drag = null;
    const p = d.p;
    try {
      p.el.releasePointerCapture(ev.pointerId);
    } catch {
      /* 無視 */
    }
    if (!d.started) {
      if (ev.type === 'pointerup') {
        sel = p;
        spin(p, 'rot');
      }
      return;
    }
    showSnap(p, null);
    const snap = ev.type === 'pointerup' ? d.snap : null;
    if (snap) {
      p.at = snap;
      p.el.classList.remove('drag');
      p.el.classList.add('anim', 'settle');
      placeOne(p);
      later(() => p.el.classList.remove('settle'), 360);
      sfx.place(placedCount());
      say('');
      idleMsg();
      afterChange();
    } else {
      // 置けない所: トレイへはじき返す
      sfx.bounce();
      bounceHome(p);
      refresh();
      persist();
    }
  };

  for (const p of pieces) {
    p.el.addEventListener('pointerdown', (ev) => onDown(ev, p));
    p.el.addEventListener('pointermove', onMove);
    p.el.addEventListener('pointerup', onUp);
    p.el.addEventListener('pointercancel', onUp);
    p.el.addEventListener('contextmenu', (ev) => ev.preventDefault());
  }

  // ---- ツール ----
  const restoreSnap = (s: Snap[]): void => {
    pieces.forEach((p, i) => {
      const t = s[i]!;
      p.oi = t.oi;
      p.at = t.at ? { ...t.at } : null;
      drawPiece(p);
    });
    placeAll(true);
  };
  const doUndo = (): void => {
    const s = hist.pop();
    if (cleared || !s) return;
    clearHint();
    idleMsg();
    restoreSnap(s);
    sfx.back();
    refresh();
    persist();
  };
  const doReset = (): void => {
    if (cleared || (pieces.every((p) => !p.at && p.oi === 0))) return;
    clearHint();
    pushHist();
    pieces.forEach((p) => {
      p.at = null;
      p.oi = 0;
      drawPiece(p);
    });
    placeAll(true);
    idleMsg();
    sfx.back();
    refresh();
    persist();
  };
  const doHint = (): void => {
    if (cleared) return;
    clearHint();
    const h = findHint(P0, pieces.map((p) => cellsOfP(p)));
    if (!h) return;
    hints++;
    hint = h;
    sfx.hint();
    const p = pieces[h.piece]!;
    if (h.kind === 'wrong') {
      p.el.classList.add('bad');
    } else {
      const shape = normalize(h.cells.map((i) => [Math.floor(i / n), i % n] as Cell));
      const r0 = Math.min(...h.cells.map((i) => Math.floor(i / n)));
      const c0 = Math.min(...h.cells.map((i) => i % n));
      ghost = document.createElement('div');
      ghost.className = 'piece ghost';
      ghost.style.width = `${(Math.max(...shape.map((c) => c[1])) + 1) * bc}px`;
      ghost.style.height = `${(Math.max(...shape.map((c) => c[0])) + 1) * bc}px`;
      ghost.style.transform = `translate(${bx + c0 * bc}px,${by + r0 * bc}px)`;
      ghost.innerHTML = pieceSvg(shape, colorOf(P0.pieces[h.piece]!.typeIndex));
      screen.appendChild(ghost);
      p.el.classList.add('hinted');
    }
    say(h.text);
    refresh();
    persist();
  };

  const onClick = (ev: Event): void => {
    const t = ev.target as HTMLElement;
    if (t.closest('.back-btn')) deps.go({ screen: 'select' });
    else if (t.closest('.help-btn')) openHelpSheet();
    else if (t.closest('.settings-btn')) openSettingsSheet();
    else if (t.closest('.flip-btn')) {
      if (sel && !cleared) {
        flipped = true;
        spin(sel, 'flip');
      }
    } else if (t.closest('.undo-btn')) doUndo();
    else if (t.closest('.retry-btn')) doReset();
    else if (t.closest('.hint-btn')) doHint();
    else if (t.closest('.next-btn') && next) deps.go({ screen: 'play', levelId: next });
    else if (t.closest('.again-btn')) {
      deps.store.dropSave(level.id);
      deps.go({ screen: 'play', levelId: level.id });
    } else if (t.closest('.select-btn')) deps.go({ screen: 'select' });
  };
  root.addEventListener('click', onClick);

  const onKey = (ev: KeyboardEvent): void => {
    if (cleared || ev.metaKey || ev.ctrlKey || ev.altKey) return;
    if (document.querySelector('.overlay:not([hidden])')) return;
    if (ev.key === 'z') doUndo();
    else if (ev.key === 'h') doHint();
  };
  document.addEventListener('keydown', onKey);

  // 画面の確認用（?debug で盤の状態を読める）
  if (new URLSearchParams(location.search).has('debug')) {
    (window as unknown as Record<string, unknown>).__game = {
      pieces,
      level,
      TUNE,
      layout: () => ({ bc, bx, by, ts }),
      solve: () => P0.pieces.map((d) => d.sol),
      orient: (i: number, oi: number) => {
        pieces[i]!.oi = oi;
        drawPiece(pieces[i]!);
        placeAll(false);
      },
      setKey,
    };
  }

  return () => {
    disposed = true;
    ro.disconnect();
    timers.forEach((t) => window.clearTimeout(t));
    window.clearTimeout(msgTimer);
    root.removeEventListener('click', onClick);
    document.removeEventListener('keydown', onKey);
    pieces.forEach((p) => p.el.remove());
    ghost?.remove();
  };
}
