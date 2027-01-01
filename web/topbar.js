// Desktop chrome is optional; the same shell serves ordinary browsers.
const bar = document.querySelector('.office-topbar');
const office = document.querySelector('#office-view');
const grid = document.querySelector('#grid-view');
const switcher = [...bar.querySelectorAll('[data-view]')];
let activeView = 'office';
for (const button of switcher) button.addEventListener('click', () => {
  if (button.dataset.view === activeView) return;
  activeView = button.dataset.view;
  office.hidden = activeView !== 'office';
  grid.hidden = !office.hidden;
  for (const option of switcher) option.setAttribute('aria-pressed', String(option === button));
  window.dispatchEvent(new CustomEvent('office-view-change', {detail:{view:activeView}}));
});

bar.querySelector('[data-settings]').addEventListener('click', () => {
  const dialog = document.querySelector('#office-settings');
  if (dialog && !dialog.open) dialog.showModal();
});

// Ticket 16 owns spawning and PATH detection. Do not invoke commands here.
const presets = [
  'Claude Code', 'Codex', 'Gemini CLI', 'Grok Build', 'Antigravity', 'Muse Code',
  'OpenCode', 'GitHub Copilot', 'Cursor Agent', 'Droid', 'Goose', 'Aider',
  'MiniMax', 'Hermes Agent', 'Kimi', 'Kilocode', 'PowerShell', 'Command Prompt',
  'Git Bash', 'Custom',
];
const picker = bar.querySelector('.agent-picker');
const presetList = picker.querySelector('ul');
for (const name of presets) {
  const item = document.createElement('li');
  const button = document.createElement('button');
  button.type = 'button'; button.disabled = true; button.textContent = name;
  item.append(button); presetList.append(item);
}
document.addEventListener('pointerdown', e => { if (!picker.contains(e.target)) picker.open = false; });
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && picker.open) { picker.open = false; picker.querySelector('summary').focus(); }
});

const native = window.__TAURI__?.window?.getCurrentWindow?.();
if (native) {
  const controls = bar.querySelector('.window-controls');
  const maximize = controls.querySelector('[data-window="toggleMaximize"]');
  const syncMaximized = async () => {
    const isMaximized = await native.isMaximized();
    const label = isMaximized ? 'Restore' : 'Maximize';
    maximize.title = label; maximize.setAttribute('aria-label', label);
    maximize.dataset.maximized = String(isMaximized);
  };
  const run = operation => { Promise.resolve().then(operation).catch(error => console.warn('Window controls:', error)); };
  controls.hidden = false;
  controls.addEventListener('click', e => {
    const action = e.target.closest('button')?.dataset.window;
    if (action) run(async () => { await native[action](); if (action === 'toggleMaximize') await syncMaximized(); });
  });
  // Tauri handles drag and double-click maximize on data-tauri-drag-region.
  // A second JS dblclick handler would toggle twice on Windows.
  window.addEventListener('resize', () => run(syncMaximized));
  run(syncMaximized);
}
