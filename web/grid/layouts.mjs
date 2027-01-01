// Lemonade-style grid layout templates + drag-resize maths (pure, no DOM).
// Template list follows the Lemonade docs (getlemonade.dev/docs "Layout sizes").

export const MIN_CELL = 0.12;

const round = (v) => Math.round(v * 1e6) / 1e6;

function even(cols, rows, count = cols * rows) {
  const cells = [];
  for (let i = 0; i < count; i++) {
    const c = i % cols, r = Math.floor(i / cols);
    cells.push({ x: round(c / cols), y: round(r / rows), w: round(1 / cols), h: round(1 / rows) });
  }
  return { cols, rows, cells };
}

// Three across the top, two below (5 cells).
function threeOverTwo() {
  const t = 0.5, h = 1 / 3, w = 1 / 2;
  return {
    cols: 3, rows: 2,
    cells: [
      { x: 0, y: 0, w: round(h), h: t },
      { x: round(h), y: 0, w: round(h), h: t },
      { x: round(2 * h), y: 0, w: round(h), h: t },
      { x: 0, y: t, w, h: t },
      { x: w, y: t, w, h: t },
    ],
  };
}

// Four across the top, three below (7 cells).
function fourOverThree() {
  const t = 0.5, tw = 1 / 4, bw = 1 / 3;
  return {
    cols: 4, rows: 2,
    cells: [
      { x: 0, y: 0, w: tw, h: t },
      { x: round(tw), y: 0, w: tw, h: t },
      { x: round(2 * tw), y: 0, w: tw, h: t },
      { x: round(3 * tw), y: 0, w: tw, h: t },
      { x: 0, y: t, w: round(bw), h: t },
      { x: round(bw), y: t, w: round(bw), h: t },
      { x: round(2 * bw), y: t, w: round(bw), h: t },
    ],
  };
}

// Two stacked left, one full-height right (3 cells).
function twoOverOne() {
  return {
    cols: 2, rows: 2,
    cells: [
      { x: 0, y: 0, w: 0.5, h: 0.5 },
      { x: 0, y: 0.5, w: 0.5, h: 0.5 },
      { x: 0.5, y: 0, w: 0.5, h: 1 },
    ],
  };
}

const TEMPLATES = {
  1: { name: 'Full screen', make: () => even(1, 1) },
  2: { name: 'Side by side', make: () => even(2, 1) },
  3: { name: 'Two stacked, one full-height', make: twoOverOne },
  4: { name: '2 x 2', make: () => even(2, 2) },
  5: { name: 'Three across, two below', make: threeOverTwo },
  6: { name: '3 x 2', make: () => even(3, 2) },
  7: { name: 'Four across, three below', make: fourOverThree },
  8: { name: '4 x 2', make: () => even(4, 2) },
  9: { name: '3 x 3', make: () => even(3, 3) },
  10: { name: '5 x 2', make: () => even(5, 2) },
  11: { name: '4 x 3', make: () => even(4, 3, 11) },
  12: { name: '4 x 3', make: () => even(4, 3) },
  13: { name: '4 x 4 (part)', make: () => even(4, 4, 13) },
  14: { name: '4 x 4 (part)', make: () => even(4, 4, 14) },
  15: { name: '5 x 3', make: () => even(5, 3) },
  16: { name: '4 x 4', make: () => even(4, 4) },
};

export const TEMPLATE_IDS = Object.keys(TEMPLATES).map(Number).sort((a, b) => a - b);

/** Template for a cell count 1..16 (clamped). */
export function layoutFor(count) {
  const n = Math.max(1, Math.min(16, Math.trunc(count)));
  const t = TEMPLATES[n];
  const body = t.make();
  return { id: n, name: t.name, cols: body.cols, rows: body.rows, cells: body.cells.map((c) => ({ ...c })) };
}

const EPS = 1e-6;
const overlaps = (a, b) =>
  a.x < b.x + b.w - EPS && b.x < a.x + a.w - EPS && a.y < b.y + b.h - EPS && b.y < a.y + a.h - EPS;

/**
 * Drag-resize one cell. `edges` is a string of one or more of n/s/e/w
 * (e.g. "se"). `dx`/`dy` are fractions of the grid. The rect is clamped to the
 * grid, kept at least `min` in each axis, and stopped at the first neighbour
 * it would overlap along the dragged edge. Returns a new rects array; a resize
 * that cannot satisfy the constraints returns the input unchanged.
 */
export function resizeCell(rects, index, edges, dx, dy, min = MIN_CELL) {
  if (index < 0 || index >= rects.length) return rects.map((r) => ({ ...r }));
  const orig = rects[index];
  let r = { ...orig };
  if (edges.includes('e')) r.w += dx;
  if (edges.includes('w')) { r.x += dx; r.w -= dx; }
  if (edges.includes('s')) r.h += dy;
  if (edges.includes('n')) { r.y += dy; r.h -= dy; }

  const inside = (q) =>
    q.w >= min - EPS && q.h >= min - EPS && q.x >= -EPS && q.y >= -EPS && q.x + q.w <= 1 + EPS && q.y + q.h <= 1 + EPS;
  const refuse = () => rects.map((q) => ({ ...q }));

  if (!inside(r)) return refuse();

  for (let j = 0; j < rects.length; j++) {
    if (j === index) continue;
    const o = rects[j];
    if (!overlaps(r, o)) continue;
    if (edges.includes('e') && o.x >= orig.x + EPS) r.w = Math.min(r.w, o.x - r.x);
    if (edges.includes('w') && o.x + o.w <= orig.x + orig.w + EPS) r.x = Math.max(r.x, o.x + o.w);
    if (edges.includes('s') && o.y >= orig.y + EPS) r.h = Math.min(r.h, o.y - r.y);
    if (edges.includes('n') && o.y + o.h <= orig.y + orig.h + EPS) r.y = Math.max(r.y, o.y + o.h);
  }

  if (!inside(r)) return refuse();
  return rects.map((q, j) => (j === index ? { x: round(r.x), y: round(r.y), w: round(r.w), h: round(r.h) } : { ...q }));
}

/** Swap two cells (drag-reorder). */
export function swapCells(rects, a, b) {
  const out = rects.map((r) => ({ ...r }));
  if (a === b || a < 0 || b < 0 || a >= out.length || b >= out.length) return out;
  const t = out[a]; out[a] = out[b]; out[b] = t;
  return out;
}

/** Find the cell whose rect contains the point (0..1, 0..1), or -1. */
export function hitTest(rects, px, py) {
  for (let i = 0; i < rects.length; i++) {
    const r = rects[i];
    if (px >= r.x && px <= r.x + r.w && py >= r.y && py <= r.y + r.h) return i;
  }
  return -1;
}
