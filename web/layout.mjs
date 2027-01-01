// Stable, pure allocation. Pass the previous result to preserve occupied seats.
// More than 12 penthouse-eligible agents: keep existing penthouse occupants,
// then fill remaining seats by ID; overflow joins the middle block.
export const DESKS_PER_FLOOR = 12;
export function tierOf(agent) {
  if (String(agent.id).replace(/^hermes:/, '').startsWith('cron_')) return 'cron';
  if (agent.kind === 'voice' || (agent.kind === 'main' && agent.platform === 'cli')) return 'penthouse';
  return 'middle';
}
export function layoutAgents(agents, previous = null) {
  const unique = new Map();
  for (const agent of agents) if (agent && typeof agent.id === 'string' && agent.id && !unique.has(agent.id)) unique.set(agent.id, agent);
  const sorted = [...unique.values()].sort((a,b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  const old = new Map();
  for (const floor of previous?.floors || []) for (let seat = 0; seat < 12; seat++) {
    const a = floor.seats[seat]; if (a) old.set(a.id, {tier:floor.tier, level:floor.level, seat});
  }
  const eligible = sorted.filter(a => tierOf(a) === 'penthouse');
  const retained = eligible.filter(a => old.get(a.id)?.tier === 'penthouse');
  const chosen = new Set([...retained, ...eligible.filter(a => !retained.includes(a))].slice(0,12).map(a => a.id));
  const groups = {
    cron: sorted.filter(a => tierOf(a) === 'cron'),
    middle: sorted.filter(a => tierOf(a) === 'middle' || (tierOf(a) === 'penthouse' && !chosen.has(a.id))),
    penthouse: sorted.filter(a => chosen.has(a.id))
  };
  const floors = [];
  for (const tier of ['cron','middle','penthouse']) {
    const n = tier === 'penthouse' ? 1 : Math.ceil(groups[tier].length / 12);
    const block = Array.from({length:n}, (_,level) => ({tier, level, seats:Array(12).fill(null)}));
    const unassigned = [];
    for (const agent of groups[tier]) {
      const p = old.get(agent.id);
      if (p && p.tier === tier && p.level < n && !block[p.level].seats[p.seat]) block[p.level].seats[p.seat] = agent;
      else unassigned.push(agent);
    }
    for (const agent of unassigned) {
      const floor = block.find(f => f.seats.includes(null));
      floor.seats[floor.seats.indexOf(null)] = agent;
    }
    floors.push(...block);
  }
  return {floors};
}

// One ordered directory for the roster and projected labels. IDs are tier-local;
// the displayed number reflects the physical stack, bottom to top.
export function floorDirectory(layout) {
  return layout.floors.map(({tier,level,seats},i)=>({
    id:`${tier}:${level}`, tier, index:i, occupied:seats.filter(Boolean).length,
    name:tier==='penthouse'?'PENTHOUSE':`${tier==='cron'?'CRON':'SUBAGENTS'} - FLOOR ${i+1}`,
  }));
}

// Native attach/stop endpoints accept Hermes IDs, not provider-prefixed roster IDs.
export function hermesSessionId(agent) {
  if(typeof agent?.id!=='string'||(agent.provider&&agent.provider!=='hermes'))return null;
  const id=agent.session_id??agent.id.replace(/^hermes:/,'');
  return typeof id==='string'&&/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,179}$/.test(id)?id:null;
}
export function terminalSessionId(agent) {
  if(agent?.terminal_available===false||agent?.capabilities?.terminal===false||agent?.terminal===false)return null;
  return hermesSessionId(agent);
}
