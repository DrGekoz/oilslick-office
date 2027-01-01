import { test } from 'node:test';
import assert from 'node:assert/strict';
import { layoutFor, resizeCell, swapCells, hitTest, TEMPLATE_IDS } from './layouts.mjs';
import { createWorkspace, addCell, removeCell, sanitize, serialize, createWorkspace as cw } from './store.mjs';

const EPS = 1e-6;
const area = (r) => r.w * r.h;

test('16 templates exist, one per cell count 1..16', () => {
  assert.equal(TEMPLATE_IDS.length, 16);
  for (let n = 1; n <= 16; n++) {
    const l = layoutFor(n);
    assert.equal(l.cells.length, n, `count ${n}`);
    assert.ok(l.name.length > 0);
  }
});

test('every template: rects inside the grid and pairwise non-overlapping', () => {
  for (let n = 1; n <= 16; n++) {
    const { cells } = layoutFor(n);
    for (const r of cells) {
      assert.ok(r.x >= -EPS && r.y >= -EPS, `n=${n} in bounds`);
      assert.ok(r.x + r.w <= 1 + EPS && r.y + r.h <= 1 + EPS, `n=${n} in bounds`);
      assert.ok(r.w > 0 && r.h > 0, `n=${n} positive`);
    }
    for (let i = 0; i < cells.length; i++)
      for (let j = i + 1; j < cells.length; j++) {
        const a = cells[i], b = cells[j];
        const over = a.x < b.x + b.w - EPS && b.x < a.x + a.w - EPS && a.y < b.y + b.h - EPS && b.y < a.y + a.h - EPS;
        assert.equal(over, false, `n=${n} cells ${i}/${j} overlap`);
      }
  }
});

test('templates tile the grid: tiled-area equals cell count divided by template cells', () => {
  // full templates that use a uniform grid must sum to 1
  for (const n of [1, 2, 4, 6, 8, 9, 10, 12, 15, 16]) {
    const { cells } = layoutFor(n);
    const sum = cells.reduce((s, r) => s + area(r), 0);
    assert.ok(Math.abs(sum - 1) < 1e-5, `n=${n} sum ${sum}`);
  }
  for (const n of [3, 5, 7]) {
    const sum = layoutFor(n).cells.reduce((s, r) => s + area(r), 0);
    assert.ok(Math.abs(sum - 1) < 1e-5, `n=${n} sum ${sum}`);
  }
  // part-filled 4x4 templates: 13 and 14 of 16 equal cells
  for (const n of [13, 14]) {
    const { cells } = layoutFor(n);
    assert.equal(cells.length, n);
    for (const r of cells) assert.ok(Math.abs(area(r) - 1 / 16) < 1e-5);
  }
});

test('layoutFor clamps out-of-range counts', () => {
  assert.equal(layoutFor(0).cells.length, 1);
  assert.equal(layoutFor(99).cells.length, 16);
});

test('resize: shrinking an edge is allowed and expanding is stopped by the neighbour', () => {
  const rects = layoutFor(4).cells; // 2x2
  const shrunk = resizeCell(rects, 0, 'e', -0.1, 0);
  assert.ok(Math.abs(shrunk[0].w - 0.4) < 1e-5);
  assert.equal(shrunk[1].w, 0.5, 'neighbour untouched');
  // neighbour can now grow west into the gap
  const grown = resizeCell(shrunk, 1, 'w', -0.1, 0);
  assert.ok(Math.abs(grown[1].x - 0.4) < 1e-5);
  assert.ok(Math.abs(grown[1].w - 0.6) < 1e-5);
  // expanding past the neighbour is refused
  const blocked = resizeCell(rects, 0, 'e', 0.2, 0);
  assert.deepEqual(blocked[0], rects[0]);
});

test('resize: never overlaps, stays in bounds, respects the minimum size', () => {
  const rects = layoutFor(4).cells;
  let cur = rects;
  for (const [edges, dx, dy] of [['e', 0.3, 0], ['w', -0.3, 0], ['s', 0, 0.4], ['n', 0, -0.4], ['se', 0.2, 0.2], ['nw', -0.2, -0.2]]) {
    cur = resizeCell(cur, 0, edges, dx, dy);
    const r = cur[0];
    assert.ok(r.x >= -EPS && r.y >= -EPS && r.x + r.w <= 1 + EPS && r.y + r.h <= 1 + EPS);
    assert.ok(r.w >= 0.12 - EPS && r.h >= 0.12 - EPS);
    for (let j = 1; j < cur.length; j++) {
      const o = cur[j];
      const over = r.x < o.x + o.w - EPS && o.x < r.x + r.w - EPS && r.y < o.y + o.h - EPS && o.y < r.y + r.h - EPS;
      assert.equal(over, false);
    }
  }
});

test('resize refuses to shrink below the minimum and returns the input rect', () => {
  const rects = layoutFor(4).cells;
  const out = resizeCell(rects, 0, 'e', -0.4, 0); // would leave 0.1 < 0.12
  assert.deepEqual(out[0], rects[0]);
});

test('swapCells and hitTest', () => {
  const rects = layoutFor(4).cells;
  const swapped = swapCells(rects, 0, 3);
  assert.deepEqual(swapped[0], rects[3]);
  assert.deepEqual(swapped[3], rects[0]);
  assert.equal(hitTest(rects, 0.25, 0.25), 0);
  assert.equal(hitTest(rects, 0.75, 0.75), 3);
});

test('workspace store: add/remove cells reshapes the layout', () => {
  let ws = createWorkspace({ name: 'Alpha', folder: 'F:/proj', colorIndex: 1 });
  assert.equal(ws.cells.length, 0);
  ws = addCell(ws, { preset: 'codex', label: 'Codex' });
  assert.equal(ws.cells.length, 1);
  assert.equal(ws.template, 1);
  ws = addCell(ws, { preset: 'claude', label: 'Claude' });
  assert.equal(ws.cells.length, 2);
  assert.equal(ws.rects.length, 2);
  assert.equal(ws.rects[0].w, 0.5);
  ws = removeCell(ws, 0);
  assert.equal(ws.cells.length, 1);
  assert.equal(ws.cells[0].preset, 'claude');
  assert.equal(ws.rects.length, 1);
});

test('workspace store: 16-cell cap and sanitize round-trip', () => {
  let ws = createWorkspace();
  for (let i = 0; i < 20; i++) ws = addCell(ws, { preset: 'terminal', label: `T${i}` });
  assert.equal(ws.cells.length, 16);
  const state = { active: 0, workspaces: [ws] };
  const back = sanitize(JSON.parse(serialize(state)));
  assert.equal(back.workspaces.length, 1);
  assert.equal(back.workspaces[0].cells.length, 16);
  assert.equal(back.workspaces[0].rects.length, 16);
  assert.equal(sanitize({ workspaces: 'nope' }), null);
  assert.equal(sanitize(null), null);
});
