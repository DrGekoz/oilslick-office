const selection = { agentId: null };
window.officeSelection = selection;
const roster = document.querySelector('#roster'), message = document.querySelector('#message'), connection = document.querySelector('#connection'), count = document.querySelector('#count');
let agents = [];
function render() {
  roster.replaceChildren();
  for (const a of agents) {
    const button = document.createElement('button'); button.type = 'button'; button.className = 'agent' + (selection.agentId === a.id ? ' selected' : ''); button.setAttribute('aria-pressed', String(selection.agentId === a.id));
    const left = document.createElement('div'), right = document.createElement('div'); right.className = 'right';
    const name = document.createElement('div'); name.className = 'name'; name.textContent = a.label || a.id;
    const meta = document.createElement('div'); meta.className = 'meta'; meta.textContent = [a.title && a.title !== a.label ? a.title : '', a.tool, a.activity].filter(Boolean).join(' · ') || 'No current activity';
    const target = document.createElement('div'); target.className = 'target'; target.textContent = a.target || a.detail || '';
    const chip = document.createElement('span'); chip.className = 'chip'; if (/^(working|thinking|waiting|idle|done|gone)$/.test(a.status)) chip.classList.add(a.status); chip.textContent = a.status || 'idle';
    const age = document.createElement('span'); age.className = 'age'; age.textContent = Number.isFinite(a.age) ? `${Math.max(0, Math.round(a.age))}s ago` : 'Age unknown';
    left.append(name, meta, target); right.append(chip, age); button.append(left, right); button.addEventListener('click', () => { selection.agentId = a.id; window.dispatchEvent(new CustomEvent('office-selection-change', { detail: { agentId: a.id } })); render(); }); roster.append(button);
  }
}
async function poll() {
 try { const response = await fetch('/api/office', {cache:'no-store',signal:AbortSignal.timeout(9000)}); if (!response.ok) throw new Error(`HTTP ${response.status}`); const data = await response.json(); if (!data.ok) throw new Error(data.error || 'Pixel office unreachable'); agents = Array.isArray(data.agents) ? data.agents : []; connection.className = 'live online'; connection.textContent = '● Connected'; count.textContent = `${agents.length} live`; message.textContent = agents.length ? '' : 'No live agents.'; }
 catch(error) { agents = []; connection.className = 'live offline'; connection.textContent = '● Offline'; count.textContent = '—'; message.textContent = `Pixel office unavailable: ${error.message}`; }
 render(); window.dispatchEvent(new CustomEvent('office-roster-change', {detail:{agents}})); setTimeout(poll, 5000);
}
poll();
