// Workspace store for the Lemonade-style grid (pure model + localStorage
// adapter). One workspace = tab + colour + folder + a grid of terminal cells.

import { layoutFor } from './layouts.mjs';

export const STORAGE_KEY = 'office.workspaces.v1';
export const COLORS = ['purple', 'cyan', 'green', 'magenta', 'yellow', 'orange', 'red', 'slate'];
export const MAX_CELLS = 16;

let seq = 0;
const newId = () => `ws${Date.now().toString(36)}${(seq++).toString(36)}`;

export function createWorkspace({ name = 'Workspace', folder = '', colorIndex = 0 } = {}) {
  return {
    id: newId(),
    name,
    folder,
    color: COLORS[colorIndex % COLORS.length],
    cells: [],
    rects: layoutFor(1).cells,
    template: 1,
    workspaceDangerous: 'inherit',
  };
}

/** Append a terminal cell; the grid reshapes to the next template. */
export function addCell(ws, cell) {
  if (ws.cells.length >= MAX_CELLS) return ws;
  const cells = [...ws.cells, { kind: 'terminal', label: cell.label || cell.preset || 'Terminal', ...cell }];
  const layout = layoutFor(cells.length);
  return { ...ws, cells, rects: layout.cells, template: layout.id };
}

export function removeCell(ws, index) {
  if (index < 0 || index >= ws.cells.length) return ws;
  const cells = ws.cells.filter((_, i) => i !== index);
  const layout = layoutFor(Math.max(1, cells.length));
  // keep custom rects when only a cell was removed? The template reshapes; that
  // is Lemonade's behaviour when the count changes.
  return { ...ws, cells, rects: cells.length ? layout.cells.slice(0, cells.length) : layout.cells, template: layout.id };
}

export function renameWorkspace(ws, name) {
  const n = String(name || '').trim();
  return n ? { ...ws, name: n.slice(0, 60) } : ws;
}

export function setWorkspaceColor(ws, colorIndex) {
  return { ...ws, color: COLORS[((colorIndex % COLORS.length) + COLORS.length) % COLORS.length] };
}

export function withRects(ws, rects) {
  return { ...ws, rects: rects.map((r) => ({ ...r })), template: rects.length };
}

/** Validate a loaded value; anything malformed falls back to a fresh state. */
export function sanitize(raw) {
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.workspaces)) return null;
  const workspaces = raw.workspaces
    .filter((w) => w && typeof w === 'object' && Array.isArray(w.cells) && Array.isArray(w.rects))
    .slice(0, 24)
    .map((w) => ({
      id: String(w.id || newId()),
      name: String(w.name || 'Workspace').slice(0, 60),
      folder: String(w.folder || ''),
      color: COLORS.includes(w.color) ? w.color : COLORS[0],
      cells: w.cells.slice(0, MAX_CELLS).map((c) => ({ ...c })),
      rects: w.rects.slice(0, MAX_CELLS).map((r) => ({ ...r })),
      template: Number(w.template) || w.rects.length || 1,
      workspaceDangerous: ['inherit','on','off'].includes(w.workspaceDangerous) ? w.workspaceDangerous : 'inherit',
    }));
  if (!workspaces.length) return null;
  return { version: 1, active: Math.min(Math.max(0, Number(raw.active) || 0), workspaces.length - 1), workspaces };
}

export function serialize(state) {
  return JSON.stringify({ version: 1, active: state.active, workspaces: state.workspaces });
}

export function loadState(storage) {
  try {
    const raw = storage && storage.getItem(STORAGE_KEY);
    if (!raw) return null;
    return sanitize(JSON.parse(raw));
  } catch {
    return null;
  }
}

export function saveState(storage, state) {
  try {
    storage.setItem(STORAGE_KEY, serialize(state));
    return true;
  } catch {
    return false;
  }
}
