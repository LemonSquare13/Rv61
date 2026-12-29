// Si BaLiw at ang mga "friend on" ng AI Director: sa browser mo sila gumagalaw, kaya walang delay sa screen mo.
// Ipinapadala lang sa server ang posisyon nila para makita rin ng ibang player.
// Negative ang id nila para hindi humalo sa mga totoong player.
export function createBots({ others, add, remove, planks, colors, myColor, emote, chat, toast, send }) {
  const pals = new Map(); // pangalan (maliit na titik) -> player
  let nextId = -1, bot = null, brain = null;

  const taken = name => [...others.values()].some(o => o.t.name.toLowerCase() === name.toLowerCase());
  const pickColor = () => {
    const used = [myColor(), ...[...others.values()].map(o => o.t.color)];
    const count = c => used.filter(u => u === c).length;
    return [...colors].sort((a, b) => count(a) - count(b))[0];
  };
  function join(name, x, z) {
    const p = { id: nextId--, name, color: pickColor(), x, y: 0, z, r: 0, bot: true };
    add(p);
    return p;
  }
  const sent = new Map(); // id -> [huling ipinadala, oras]
  // Padala sa server pag may nagbago; isa pa rin kada segundo para bumalik sila pag na-reconnect
  function share(p, extra) {
    const { id, bot: _, ...state } = p, key = JSON.stringify(state), now = performance.now();
    const [last, at] = sent.get(id) ?? [];
    if (!extra && key === last && now - at < 1000) return;
    sent.set(id, [key, now]);
    send({ type: 'friend', state, ...extra });
  }
  function drop(p) {
    remove(p.id); sent.delete(p.id);
    send({ type: 'friend', off: p.name });
  }
  const say = (p, text) => { chat(p.id, p.name, p.color, text); share(p, { say: text }); };
  const act = (p, name) => { emote(p.id, name); share(p, { emote: name }); };
  let since = 0;

  // ----- Test subject: si BaLiw -----
  const SHOP = { x: 9, z: 4.7 }, ENDS = [{ x: 0, z: 7 }, { x: 9, z: 7 }];
  function toggle() {
    if (bot) {
      drop(bot); bot = null;
      toast('Naka-off na ang Test subject 🤖');
    } else if (taken('BaLiw')) {
      toast('May gumagamit na ng pangalang BaLiw.');
    } else {
      bot = join('BaLiw', 5, 8);
      brain = { step: 'shop', wait: 1.5, end: 0, vy: 0 };
      toast('Test subject ON: pumasok si BaLiw 🤖');
    }
    return !!bot;
  }
  const near = (x, z) => [...planks.values()].map(b => b.mesh.position).filter(b => Math.abs(b.x - x) < 0.9 && Math.abs(b.z - z) < 0.9);
  // Lakad papunta sa goal; true pag nakarating. Tinatalon ang isang plank, umiikot pag mas mataas.
  function move(goal, speed, dt) {
    const dx = goal.x - bot.x, dz = goal.z - bot.z, far = Math.hypot(dx, dz), step = speed * dt;
    if (far <= step) { bot.x = goal.x; bot.z = goal.z; return true; }
    bot.r = Math.atan2(dx, dz);
    const x = bot.x + dx / far * step, z = bot.z + dz / far * step;
    const ahead = near(x, z).filter(b => b.y - 0.5 < bot.y + 2.2 && b.y + 0.5 > bot.y + 0.05);
    if (ahead.some(b => b.y + 0.5 > 1.1)) return true; // harang, balik na lang
    if (ahead.length) { if (bot.y === 0) brain.vy = 8; return false; }
    bot.x = x; bot.z = z;
    return false;
  }
  function step(dt, noPing) {
    if (bot) think(dt, noPing);
    patrol(dt);
    if ((since += dt) < 0.066) return;
    since = 0;
    if (bot) share(bot);
    for (const p of pals.values()) share(p);
    for (const t of targets) if (t) share(t.p);
  }
  function think(dt, noPing) {
    // Kunwaring ping na nagpapalit kada 3 segundo, para makita ang iba't ibang kulay
    if (noPing) delete bot.ping;
    else bot.ping = [28, 75, 140, 210, 380, 950][Math.floor(Date.now() / 3000) % 6];
    // gravity: nakapatong sa plank o sa lupa
    const floor = Math.max(0, ...near(bot.x, bot.z).filter(b => b.y + 0.5 <= bot.y + 0.05).map(b => b.y + 0.5));
    brain.vy -= 22 * dt; bot.y += brain.vy * dt;
    if (bot.y <= floor) { bot.y = floor; brain.vy = Math.max(0, brain.vy); }
    bot.f = false;
    if (brain.wait > 0) { brain.wait -= dt; return; }
    if (brain.step === 'shop') {
      if (!move(SHOP, 6, dt)) return;
      bot.r = Math.PI; say(bot, 'Pabili po ng parrot!'); brain.step = 'buy'; brain.wait = 1.5;
    } else if (brain.step === 'buy') {
      bot.pr = true; act(bot, 'hi'); brain.step = 'run'; brain.wait = 2;
    } else {
      bot.f = true;
      if (!move(ENDS[brain.end], 10.5, dt)) return;
      bot.f = false; brain.end = 1 - brain.end; brain.wait = 1.2;
    }
  }

  // ----- Mga kaibigan ni Marvin: ang AI Director script ang may hawak -----
  function friend(m) {
    if (m.off) {
      for (const p of pals.values()) drop(p);
      return pals.clear();
    }
    const s = m.state;
    if (!s || ![s.x, s.z, s.r].every(Number.isFinite)) return;
    const name = String(s.name || 'Kaibigan').slice(0, 16), key = name.toLowerCase();
    let pal = pals.get(key);
    if (!pal) {
      if (pals.size >= 8 || taken(name)) return;
      pals.set(key, pal = join(name, s.x, s.z));
      toast(`${name} sumali sa laro`);
    }
    Object.assign(pal, { x: s.x, y: Number.isFinite(s.y) ? s.y : 0, z: s.z, r: s.r, s: s.s === true, f: s.f === true, pr: s.pr === true, rs: [1, 2, 3].includes(s.rs) ? s.rs : 0 });
    if (['hi', 'point', 'dance', 'lol'].includes(m.emote)) act(pal, m.emote);
    if (typeof m.say === 'string') say(pal, m.say.slice(0, 100));
  }

  // ----- Target bots (Tools tab): hanggang 3, normal o patrolling -----
  const targets = [null, null, null];
  // Ikot paikot sa pool at picnic: parihaba sa labas ng dalawa
  const LOOP = [[-23.6, 5.6], [-2, 5.6], [-2, 16.8], [-23.6, 16.8]];
  const sides = LOOP.map(([x, z], i) => { const [a, c] = LOOP[(i + 1) % 4]; return { x, z, dx: a - x, dz: c - z, len: Math.hypot(a - x, c - z) }; });
  const around = sides.reduce((n, s) => n + s.len, 0);
  let walked = 0;
  function spot(d) {
    d %= around;
    for (const s of sides) {
      if (d <= s.len) return { x: s.x + s.dx * d / s.len, z: s.z + s.dz * d / s.len, r: Math.atan2(s.dx, s.dz) };
      d -= s.len;
    }
  }
  function addTarget(kind, from, facing) {
    const i = targets.indexOf(null), name = `Target ${i + 1}`;
    if (i < 0) return toast('3 bot lang ang puwede. Pindutin ang Remove all bot.');
    if (taken(name)) return toast(`May gumagamit na ng pangalang ${name}.`);
    const at = kind === 'patrol' ? spot(walked + i * around / 3)
      : { x: from.x + Math.sin(facing) * 4, z: from.z + Math.cos(facing) * 4, r: facing + Math.PI };
    const p = { id: nextId--, name, color: '#e53935', y: 0, ...at, hp: 100, bot: true };
    add(p);
    targets[i] = { p, kind, home: kind === 'normal' ? { x: p.x, z: p.z } : {} };
    share(p);
    toast(`${name}: ${kind === 'patrol' ? 'patrolling' : 'normal'} bot 🎯`);
  }
  // Tama ng bala: ang may-ari ng bot ang nagkukuwenta. Ulo 50, katawan 25.
  // dx, dz = direksyon ng bala: doon tatalbog ang bot (palayo sa bumaril)
  function hit(name, head, dx = 0, dz = 0, ak = false) {
    const t = targets.find(t => t?.p.name === name);
    if (!t || t.p.down) return;
    t.p.hp = Math.max(0, t.p.hp - (ak ? head ? 30 : 12 : head ? 50 : 25));
    if (!t.p.hp) { t.p.down = true; t.wait = 3; t.p.front = dx * Math.sin(t.p.r) + dz * Math.cos(t.p.r) > 0; /* tama sa likod: padapa */ toast(`💀 ${name} natumba${head ? ' (headshot)' : ''}`); }
    if (dx || dz) t.push = { dx, dz, left: 0.35, far: t.p.down ? 1.4 : 0.6 };
    share(t.p);
  }
  function clearTargets() {
    targets.forEach((t, i) => { if (t) drop(t.p); targets[i] = null; });
    toast('Tinanggal ang lahat ng target bot');
  }
  function patrol(dt) {
    walked = (walked + 3.5 * dt) % around;
    targets.forEach((t, i) => {
      if (!t) return;
      if (t.push) { // maikling talbog paatras
        const s = Math.min(dt, t.push.left), v = t.push.far / 0.35 * s;
        t.p.x += t.push.dx * v; t.p.z += t.push.dz * v;
        t.push.left -= s;
        t.p.y = Math.sin(Math.PI * t.push.left / 0.35) * 0.35;
        if (t.push.left <= 0) { t.push = null; t.p.y = 0; }
      }
      if (t.p.down) { if ((t.wait -= dt) <= 0) { Object.assign(t.p, { down: false, hp: 100, y: 0 }, t.home); t.push = null; } return; } // respawn
      if (t.push) return;
      if (t.kind === 'patrol') Object.assign(t.p, spot(walked + i * around / 3));
    });
  }

  // Pag bumalik sa lobby: burado lahat
  function clear() {
    for (const p of pals.values()) remove(p.id);
    if (bot) remove(bot.id);
    for (const t of targets) if (t) remove(t.p.id);
    targets.fill(null); pals.clear(); bot = null;
  }
  return { hit, addTarget, clearTargets, toggle, step, friend, clear, get botOn() { return !!bot; } };
}
