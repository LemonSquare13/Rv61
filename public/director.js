// ----- 🎬 AI Director: kontrolin ang player, camera at mga block gamit ang simpleng script -----
// Gamit: 🛠️ Mod Menu > 🎬 AI Director (si Marvin lang), o sa console: AI.run('walk tv; emote dance')
// Ang buong gabay para sa AI ay nasa GUIDE sa ibaba (kopya rin sa AI_GUIDE.md).

export const PLACES = {
  spawn: [0, 0], tv: [0, -12], door: [17, -3.2], house: [17, -7.4], shop: [9, 4.6], cabletable: [7, -6],
  picnic: [-7.3, 7.4], grill: [-7, 15.4], pool: [-11, 11], tree: [-13, -7], bench: [-2.5, -2],
};

export const GUIDE = `# Blocky World - AI Director guide

You control one player in a 3D block game. Reply with ONLY a script in a code block.
One command per line (or separate with ;). Lines starting with # are comments.
Commands run one after another. Put & in front to run a command at the same time as the next ones.

## Map (x = east/west, z = north/south, north = toward the TV = negative z)
Flat grass island, x and z from -39 to 39. y is height (ground = 0).
Places: ${Object.entries(PLACES).map(([k, [x, z]]) => `${k}(${x},${z})`).join(' ')}

## Move
walk <x> <z> | walk <place> | walk <playerName>     auto path around walls and objects
run <x> <z> | run <place>                           same, faster
walk forward|back|left|right <steps>                relative to where the player faces
face north|south|east|west|camera|<degrees>|<place> 0=north, 90=east
turn <degrees>                                      positive = turn right
jump [times]      crouch <seconds>      slide       airduck (jump then crouch, to go through a window)

## Action
emote hi|point|dance|lol        (short forms: hi, point, dance, lol)
sit chair | sit grass | lie | stand
say <text>                      chat message
title <text>                    big caption on screen (this screen only)
wait <seconds>

## Camera (never blocks: add "wait" to hold the shot)
cam front|back|left|right|side [distance] [height]   around the player, at its current facing
cam close | cam low | cam top | cam wide | cam first | cam inside (inside the house)
cam angle <degrees> [distance] [height]              compass position of the camera
cam at <x> <y> <z> [look <x> <y> <z>]                fixed camera; without "look" it tracks the player
cam move <x> <y> <z> <seconds>                       slide the camera smoothly
cam orbit <seconds> [degrees]                        circle the player (default 360)
cam zoom <distance> <seconds>
cam fov <20-100>      cam cut (next shot jumps)      cam reset (normal game camera)

## Blocks (1x1x1 wooden planks; the player walks closer by itself)
plank <x> <z> [y]           stacks on top when y is left out
plank front
wall <x1> <z1> <x2> <z2> [height]
tower <x> <z> <height>
stairs <x> <z> north|south|east|west <steps>
remove <x> <z> | remove front
undo                        removes every plank made by the Director

## World
time morning|day|afternoon|night     door open|close     bot on|off (test player)
basket take|drop                     parrot on|off       ui off|on (hide buttons for recording)

## Friend (second player, Marvin only)
friend on <name> | friend off
friend walk|run <x> <z> | friend face marvin|<place>
friend hi|dance|point|lol | friend say <text>
friend lie|sit|stand | friend parrot on

@<name> walk|face|chair <0-5>|hi|lol|sit|lie (specific friend; chair 2,3,4,5 = benches)
march <x> <z> <x> <z> ...   Marvin walks, all friends follow in a line

## Loop
repeat <n>
  ...
end

## Example
ui off
walk 0 3; face south
cam front 5; title Kumusta!; emote hi
cam orbit 4
&emote dance
wait 4
cam back 8 4; run tv; slide
cam reset

## Tips
- Leave about 6 free steps ahead before "slide".
- Place blocks away from where the player must walk later.
- "cam reset" at the end of a finished scene.`;

const PRESETS = {
  '🥁 Martsa ng 5': `ui off\nstand\nfriend off\nfriend on Jun\nfriend on Ana\nfriend on Ben\nfriend on Lea\nwalk 0 4; face west\n&@Jun walk 1.6 4\n&@Ana walk 3.2 4\n&@Ben walk 4.8 4\n@Lea walk 6.4 4\nwait 1\ncam angle 150 13 9\ntitle Martsa sa pool!\nmarch -10.5 16.5 -23.5 16.5 -23.5 5.5 -10.5 5.5 -10.5 16.5\ntitle Sa mga puno\nmarch -27.5 4.5 -32.5 4.5 -32.5 -0.5 -27.5 -0.5 -27.5 4.5\nmarch -23.5 -11.5 -28.5 -11.5 -28.5 -16.5 -23.5 -16.5 -23.5 -11.5\nmarch -10.5 -6.5 -15.5 -6.5 -15.5 -11.5 -10.5 -11.5 -10.5 -6.5\ntitle Ikot sa TV\nmarch -9 -13.5 -9 -19 9 -19 9 -13.5 -9 -13.5\ntitle Puno ulit\nmarch 30.5 -19.5 25.5 -19.5 25.5 -24.5 30.5 -24.5 30.5 -19.5\ntitle Ikot sa bahay\nmarch 22 -3.5 22 -12.5 12 -12.5 12 -3.5 22 -3.5\ntitle Huling mga puno\nmarch 26.5 16.5 21.5 16.5 21.5 11.5 26.5 11.5 26.5 16.5\nmarch 10.5 29.5 5.5 29.5 5.5 24.5 10.5 24.5 10.5 29.5\nmarch -19.5 26.5 -24.5 26.5 -24.5 21.5 -19.5 21.5 -19.5 26.5\ntitle Punta sa gitna\nmarch 0 8\n&@Jun walk -4 4\n&@Ana walk -2 4\n&@Ben walk 2 4\n&@Lea walk 4 4\nwalk 0 4\nwait 3\nface south\n@Jun face south\n@Ana face south\n@Ben face south\n@Lea face south\ncam at 0 3.5 13 look 0 1.2 4\ntitle Hi!\n&@Jun hi\n&@Ana hi\n&@Ben hi\n&@Lea hi\nemote hi\nwait 1\ncam at 0 5 8 look 0 1 -2\n&@Jun chair 2\n&@Ana chair 3\n&@Ben chair 4\n&@Lea chair 5\nwalk 0 -2\nface south\nwait 4\ntitle Hahaha!\nrepeat 2\n&@Jun lol\n&@Ana lol\n&@Ben lol\n&@Lea lol\nwait 3.2\nend\ncam reset`,
  '🦜 Marvin at Jun': `ui off\nundo\nwalk 5 21; face north\ncam at 15 8 27 look 5 1.5 16\ntitle Gagawa ng bahay si Marvin\nwall 3 14 7 14 3\nwall 3 15 3 17 3\nwall 7 15 7 17 3\nwall 3 18 4 18 3\nwall 6 18 7 18 3\nplank 5 18 2\nplank 3 14 3\nplank 4 14 3\nplank 5 14 3\nplank 6 14 3\nplank 7 14 3\nplank 3 15 3\nplank 4 15 3\nplank 5 15 3\nplank 6 15 3\nplank 7 15 3\nplank 3 16 3\nplank 4 16 3\nplank 5 16 3\nplank 6 16 3\nplank 7 16 3\nplank 3 17 3\nplank 4 17 3\nplank 5 17 3\nplank 6 17 3\nplank 7 17 3\nplank 3 18 3\nplank 4 18 3\nplank 5 18 3\nplank 6 18 3\nplank 7 18 3\ncam orbit 5; wait 5\ncam reset\ntitle Bibili ng parrot\nparrot on\nfriend on Jun\nfriend parrot on\n&friend walk 1.5 4\nwalk -1 4\nface east; friend face marvin\ncam at 0.5 2.6 10 look 0.5 1.4 4\ntitle Hi!\n&friend hi\nemote hi\n&friend say Hi Marvin!\nsay Hi Jun!\nwait 1\ncam reset\ntitle Punta tayo sa puno\n&friend walk -9 -4\nwalk -11 -4\nwait 2\nface south\nfriend face -9 10\n&friend lie\nlie\ncam at -10 7 2 look -10 0.5 -4\ntitle Pahinga muna\nwait 5\ncam reset`,
  '🎬 Demo scene': `ui off\nwalk 0 3; face south\ncam front 5; title Blocky World; emote hi\ncam left 6; wait 1\ncam orbit 5\nemote dance; emote lol\ncam back 8 4\nrun 0 -9; slide\ncam close; emote point\ncam reset`,
  '🧪 Test lahat ng galaw': `walk 0 3; face north\ncam side 8\njump 2\ncrouch 1\nslide\nemote hi; emote point; emote dance; emote lol\nsit grass; wait 2\nlie; wait 2\nstand; wait 1\nsit chair; wait 2\nstand\ncam reset`,
  '🧱 Pader at hagdan': `walk 0 8; face south\ncam angle 225 11 7\nwall -3 12 3 12 2\nstairs -5 9 south 3\ncam orbit 6; wait 6\nundo\ncam reset`,
  '🏠 Loob ng bahay': `walk house\ncam inside\nsit chair; wait 2\nstand\nemote dance\nwalk door\ncam reset`,
};

const ALIASES = {
  lakad: 'walk', go: 'walk', puntahan: 'walk', takbo: 'run', talon: 'jump', yuko: 'crouch', upo: 'sit', higa: 'lie', tayo: 'stand',
  harap: 'face', ikot: 'turn', hintay: 'wait', sabi: 'say', lagay: 'plank', place: 'plank', tanggal: 'remove', ulit: 'repeat', dulo: 'end',
};
const SHORT = { hi: 'hi', kaway: 'hi', wave: 'hi', point: 'point', turo: 'point', dance: 'dance', sayaw: 'dance', lol: 'lol', tawa: 'lol' };
const COMPASS = { north: 0, hilaga: 0, east: 90, silangan: 90, south: 180, timog: 180, west: 270, kanluran: 270 };
const rad = deg => Math.PI - deg * Math.PI / 180; // compass degrees -> rotation.y
const degOf = r => Math.round(((Math.PI - r) * 180 / Math.PI % 360 + 360) % 360);
const cell = v => Math.floor(v) + 0.5;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const inHouse = p => Math.abs(p.x - 17) < 3.35 && Math.abs(p.z + 8) < 3;
const round = v => Math.round(v * 10) / 10;

export function createDirector(api) {
  const { pos, player, camera, send } = api;
  let tasks = [], input = null, done = null, errors = [], lines = [], mine = new Set(), now = 0;
  let cam = null, camNow = null, smooth = true, captionTimer = 0, holding = false;
  const allowed = () => api.joined && api.name.toLowerCase() === 'marvin';
  const busy = () => tasks.length > 0;

  // ----- Maliliit na tulong sa generator: bawat yield = isang frame, ang balik ay dt -----
  function* wait(s) { for (let t = 0; t < s;) t += yield; }
  function* until(test, limit) { for (let t = 0; t < limit && !test();) t += yield; return test(); }
  const steer = (wx, wz, run) => { // direksyon sa mundo -> joystick na nakabatay sa camera
    const s = Math.sin(api.yaw), c = Math.cos(api.yaw);
    input.x = wx * c - wz * s; input.z = wx * s + wz * c;
    api.setRunning(!!run);
  };
  function* faceTo(r) {
    for (let t = 0; t < 0.25;) {
      const diff = Math.atan2(Math.sin(r - player.rotation.y), Math.cos(r - player.rotation.y));
      player.rotation.y += diff * 0.3;
      t += yield;
    }
    player.rotation.y = r;
  }
  function* getUp() {
    if (api.resting) { api.rest(0); yield* until(() => api.restAmount < 0.05, 2); }
    if (api.seated) { api.stand(); yield* wait(0.6); }
  }

  // ----- Paghahanap ng daan (A*), 0.5 bloke bawat kahon -----
  const N = 159, gridX = i => i * 0.5 - 39.5, toI = v => clamp(Math.round((v + 39.5) * 2), 0, N - 1);
  function obstacles(from, to, seatGoal) {
    const list = api.solids().map(([x, z, hw, hd]) => [x, z, hw, hd]);
    list.push([0, -16.25, 7.2, 0.25]); // screen ng TV
    for (const b of api.blocks.slice(1)) {
      const p = b.mesh.position, h = b.h ?? 1, top = p.y + h / 2;
      if (top > pos.y + 0.3 && top - h < pos.y + 2.2) list.push([p.x, p.z, b.w / 2, b.d / 2]);
    }
    for (const [x, z] of api.seats) if (!seatGoal || x !== seatGoal[0] || z !== seatGoal[1]) list.push([x, z, 0.55, 0.3]);
    const inPool = p => p.x > -22 && p.x < -12 && p.z > 7 && p.z < 15;
    if (!inPool(from) && !inPool(to)) list.push([-17, 11, 5, 4]);
    return list;
  }
  function findPath(to, seatGoal, start0 = pos) {
    const list = obstacles(start0, to, seatGoal), grid = new Uint8Array(N * N);
    for (const [x, z, hw, hd] of list)
      for (let i = toI(x - hw - 0.5); i <= toI(x + hw + 0.5); i++)
        for (let j = toI(z - hd - 0.5); j <= toI(z + hd + 0.5); j++)
          if (Math.abs(gridX(i) - x) < hw + 0.42 && Math.abs(gridX(j) - z) < hd + 0.42) grid[j * N + i] = 1;
    const nearest = (x, z) => {
      const ci = toI(x), cj = toI(z);
      for (let r = 0; r < 12; r++) {
        let best = -1, bd = 1e9;
        for (let i = ci - r; i <= ci + r; i++) for (let j = cj - r; j <= cj + r; j++) {
          if (i < 0 || j < 0 || i >= N || j >= N || grid[j * N + i]) continue;
          const d = Math.hypot(gridX(i) - x, gridX(j) - z);
          if (d < bd) { bd = d; best = j * N + i; }
        }
        if (best >= 0) return best;
      }
      return -1;
    };
    const start = nearest(start0.x, start0.z), goal = nearest(to.x, to.z);
    if (start < 0 || goal < 0) return null;
    const cost = new Float32Array(N * N).fill(Infinity), from = new Int32Array(N * N).fill(-1), heap = [];
    const h = k => Math.hypot(k % N - goal % N, (k / N | 0) - (goal / N | 0));
    const push = (k, f) => {
      let i = heap.push([f, k]) - 1;
      while (i && heap[(i - 1) >> 1][0] > f) { heap[i] = heap[(i - 1) >> 1]; i = (i - 1) >> 1; }
      heap[i] = [f, k];
    };
    const pop = () => {
      const top = heap[0], last = heap.pop();
      let i = 0;
      while (heap.length) {
        let c = 2 * i + 1;
        if (c >= heap.length) break;
        if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++;
        if (heap[c][0] >= last[0]) break;
        heap[i] = heap[c]; i = c;
      }
      if (heap.length) heap[i] = last;
      return top[1];
    };
    cost[start] = 0; push(start, h(start));
    const closed = new Uint8Array(N * N);
    while (heap.length) {
      const k = pop();
      if (k === goal) break;
      if (closed[k]) continue;
      closed[k] = 1;
      const i = k % N, j = k / N | 0;
      for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) {
        const a = i + di, b = j + dj, n = b * N + a;
        if ((!di && !dj) || a < 0 || b < 0 || a >= N || b >= N || grid[n]) continue;
        if (di && dj && (grid[j * N + a] || grid[b * N + i])) continue;
        const g = cost[k] + (di && dj ? 1.414 : 1);
        if (g < cost[n]) { cost[n] = g; from[n] = k; push(n, g + h(n)); }
      }
    }
    if (goal !== start && from[goal] < 0) return null;
    const cells = [];
    for (let k = goal; k >= 0; k = from[k]) cells.unshift([gridX(k % N), gridX(k / N | 0)]);
    // tuwirin ang daan kung walang harang sa pagitan
    const clear = ([ax, az], [bx, bz]) => {
      const steps = Math.ceil(Math.hypot(bx - ax, bz - az) / 0.2);
      for (let s = 1; s < steps; s++)
        if (grid[toI(az + (bz - az) * s / steps) * N + toI(ax + (bx - ax) * s / steps)]) return false;
      return true;
    };
    const path = [];
    for (let i = 0; i < cells.length - 1;) {
      let j = cells.length - 1;
      while (j > i + 1 && !clear(cells[i], cells[j])) j--;
      path.push(cells[j]); i = j;
    }
    if (!path.length) path.push(cells[0]);
    if (seatGoal || !list.some(([x, z, hw, hd]) => Math.abs(to.x - x) < hw + 0.4 && Math.abs(to.z - z) < hd + 0.4)) path.push([to.x, to.z]);
    return path;
  }
  function* moveTo(x, z, run, { seatGoal, stop = 0.25 } = {}) {
    yield* getUp();
    const to = { x: clamp(x, -39.4, 39.4), z: clamp(z, -39.4, 39.4) };
    for (let tries = 0; tries < 3; tries++) {
      const path = findPath(to, seatGoal);
      if (!path) throw new Error(`Walang daan papunta sa ${round(x)},${round(z)}`);
      let stuck = false;
      for (let i = 0; i < path.length && !stuck; i++) {
        const [tx, tz] = path[i], last = i === path.length - 1;
        let best = Infinity, still = 0, jumped = false;
        for (;;) {
          if (seatGoal && api.seated) return;
          const dx = tx - pos.x, dz = tz - pos.z, d = Math.hypot(dx, dz);
          if (d < (last ? stop : 0.3)) break;
          const power = last && !seatGoal ? Math.min(1, Math.max(0.3, d)) : 1;
          steer(dx / d * power, dz / d * power, run && d > 1);
          const dt = yield;
          if (d < best - 0.05) { best = d; still = 0; } else still += dt;
          if (still > 0.7 && !jumped) { api.jump(); jumped = true; }
          if (still > 1.6) { stuck = true; break; }
        }
      }
      if (!stuck) return;
    }
    throw new Error(`Na-stuck sa ${round(pos.x)},${round(pos.z)}`);
  }

  // ----- Mga kaibigan: "friend ..." = huling in-on, "@Pangalan ..." = siya mismo -----
  const pals = new Map();
  let lastPal = '';
  const palSend = (pal, extra) => send({ type: 'friend', state: pal, ...extra });
  function* palMove(pal, x, z, run) {
    Object.assign(pal, { rs: 0, s: false, y: 0 });
    const path = findPath({ x, z }, null, pal);
    if (!path) throw new Error('Walang daan para sa kaibigan');
    pal.f = run;
    for (const [tx, tz] of path) {
      for (let since = 0; Math.hypot(tx - pal.x, tz - pal.z) > 0.05;) {
        const dt = yield, dx = tx - pal.x, dz = tz - pal.z, d = Math.hypot(dx, dz), step = Math.min(d, (run ? 9 : 5) * dt);
        if (!d) break;
        pal.r = Math.atan2(dx, dz); pal.x += dx / d * step; pal.z += dz / d * step;
        if ((since += dt) > 0.06) { since = 0; palSend(pal); }
      }
    }
    pal.f = false; palSend(pal);
  }
  // Pila-pilang martsa: sinusundan ng mga kaibigan ang mismong dinaanan ni Marvin
  function* march(points) {
    const line = [...pals.values()], gap = 1.6;
    for (const p of line) Object.assign(p, { rs: 0, s: false, y: 0, f: false });
    const trail = [...line].reverse().map(p => [p.x, p.z]);
    trail.push([pos.x, pos.z]);
    let since = 0;
    const follow = dt => {
      const [lx, lz] = trail.at(-1);
      if (Math.hypot(pos.x - lx, pos.z - lz) > 0.2) trail.push([pos.x, pos.z]);
      if (trail.length > 600) trail.shift();
      since += dt;
      const sendNow = since > 0.06;
      if (sendNow) since = 0;
      line.forEach((p, n) => {
        let left = gap * (n + 1), [ax, az] = [pos.x, pos.z];
        for (let i = trail.length - 1; i >= 0; i--) {
          const [bx, bz] = trail[i], d = Math.hypot(bx - ax, bz - az);
          if (d >= left) { ax += (bx - ax) * left / d; az += (bz - az) * left / d; break; }
          left -= d; ax = bx; az = bz;
        }
        if (Math.hypot(ax - p.x, az - p.z) > 0.01) p.r = Math.atan2(ax - p.x, az - p.z);
        p.x = ax; p.z = az;
        if (sendNow) palSend(p);
      });
    };
    for (const [x, z] of points) {
      const g = moveTo(x, z, false, { stop: 0.5 });
      for (let step = g.next(); !step.done;) { const dt = yield; follow(dt); step = g.next(dt); }
    }
    line.forEach(p => palSend(p));
  }
  function friendCommand(args, raw, who) {
    const [op = '', ...rest] = args, what = op.toLowerCase(), text = raw.slice(op.length).trim();
    if (!who && what === 'on') return function* () {
      const name = rest[0] || 'Kaibigan';
      const pal = { name, x: 2.5, y: 0, z: 2.5, r: 0, rs: 0, s: false, pr: false, f: false };
      pals.set(lastPal = name.toLowerCase(), pal); palSend(pal); yield* wait(0.8);
    };
    if (!who && what === 'off') return function* () { send({ type: 'friend', off: true }); pals.clear(); yield* wait(0.3); };
    const get = () => {
      const pal = pals.get(who ?? lastPal);
      if (!pal) throw new Error(who ? `Walang kaibigang "${who}"` : 'Mag "friend on" muna');
      return pal;
    };
    if (what === 'walk' || what === 'run') return function* () { yield* palMove(get(), ...spot(rest), what === 'run'); };
    if (what === 'face') return function* () {
      const pal = get(), key = rest.join(' ').toLowerCase();
      const [x, z] = key === 'marvin' ? [pos.x, pos.z] : key === 'south' ? [pal.x, pal.z + 1] : spot(rest);
      pal.r = key === 'south' ? 0 : Math.atan2(x - pal.x, z - pal.z); palSend(pal); yield* wait(0.3);
    };
    if (what === 'chair') {
      const i = num(rest[0], 'numero ng upuan');
      const seat = api.seats[i];
      if (!seat) throw new Error('Walang ganyang upuan');
      return function* () {
        const pal = get(), [sx, sz, sr] = seat;
        yield* palMove(pal, sx + Math.sin(sr) * 1.1, sz + Math.cos(sr) * 1.1, false);
        Object.assign(pal, { x: sx, y: 0.18, z: sz, r: sr, s: true }); palSend(pal); yield* wait(0.6);
      };
    }
    if (SHORT[what] || what === 'emote') {
      const e = SHORT[what === 'emote' ? (rest[0] ?? '').toLowerCase() : what];
      if (!e) throw new Error('emote hi|point|dance|lol');
      return function* () { palSend(get(), { emote: e }); yield* wait(e === 'lol' ? 2.9 : 1.9); };
    }
    if (what === 'say') return function* () { palSend(get(), { say: text }); yield* wait(0.7); };
    if (['lie', 'sit', 'stand'].includes(what)) return function* () {
      const pal = get(); Object.assign(pal, { rs: { lie: 2, sit: 1, stand: 0 }[what], s: false, y: 0 }); palSend(pal); yield* wait(0.7);
    };
    if (what === 'parrot') return function* () {
      const pal = get(); yield* palMove(pal, ...PLACES.shop, false);
      pal.pr = (rest[0] ?? 'on').toLowerCase() !== 'off'; palSend(pal); yield* wait(0.6);
    };
    throw new Error('friend on|off|walk|run|face|chair|hi|lol|say|lie|sit|stand|parrot');
  }

  // ----- Target: "x z", pangalan ng lugar, o pangalan ng player -----
  function spot(args) {
    if (args.length >= 2 && args.slice(0, 2).every(a => Number.isFinite(Number(a)))) return [+args[0], +args[1]];
    const key = args.join(' ').toLowerCase();
    if (PLACES[key]) return PLACES[key];
    for (const o of api.others.values())
      if (o.t.name.toLowerCase() === key) {
        const p = o.body.position, d = Math.hypot(pos.x - p.x, pos.z - p.z) || 1;
        return [p.x + (pos.x - p.x) / d * 1.4, p.z + (pos.z - p.z) / d * 1.4];
      }
    throw new Error(`Hindi ko alam ang lugar na "${key}"`);
  }
  const num = (v, what, fallback) => {
    if (v === undefined && fallback !== undefined) return fallback;
    const n = Number(v);
    if (v === undefined || !Number.isFinite(n)) throw new Error(`Kailangan ng numero: ${what}`);
    return n;
  };
  const front = (away = 1.2) => [cell(pos.x + Math.sin(player.rotation.y) * away), cell(pos.z + Math.cos(player.rotation.y) * away)];

  // ----- Mga block -----
  const column = (x, z) => [...api.planks.values()].filter(b => Math.abs(b.mesh.position.x - x) < 0.99 && Math.abs(b.mesh.position.z - z) < 0.99);
  const topY = (x, z) => {
    const tops = column(x, z).map(b => b.mesh.position.y + 0.5);
    if (!tops.length) return x > -22 && x < -12 && z > 7 && z < 15 ? -0.5 : 0.5;
    return Math.max(...tops) + 0.5;
  };
  function* reach(x, z, far = 7) {
    const d = Math.hypot(x - pos.x, z - pos.z);
    if (d > far) yield* moveTo(x + (pos.x - x) / d * 3, z + (pos.z - z) / d * 3, true);
    if (Math.abs(pos.x - x) < 1 && Math.abs(pos.z - z) < 1) { // nakatapak sa paglalagyan: umatras
      const ax = pos.x - x || 0.1, az = pos.z - z, len = Math.hypot(ax, az);
      yield* moveTo(x + ax / len * 1.9, z + az / len * 1.9, false);
    }
  }
  function* place(wx, wz, wy) {
    const x = cell(wx), z = cell(wz);
    if (Math.abs(x) > 39.5 || Math.abs(z) > 39.5) throw new Error('Labas na ng isla');
    yield* getUp();
    yield* reach(x, z);
    const y = wy ?? topY(x, z);
    yield* faceTo(Math.atan2(x - pos.x, z - pos.z));
    api.holdPlank(true, { x, y, z }); holding = true;
    yield* wait(0.2);
    const before = new Set(api.planks.keys());
    send({ type: 'place', x, y, z });
    api.swing();
    const find = () => [...api.planks].find(([id, b]) => !before.has(id) && b.mesh.position.x === x && b.mesh.position.z === z && b.mesh.position.y === y);
    if (!(yield* until(find, 1.2))) throw new Error(`Hindi nailagay ang plank sa ${x},${y},${z} (may harang, sobrang taas, o puno na)`);
    mine.add(find()[0]);
  }
  function* removeId(id) {
    const b = api.planks.get(id);
    if (!b) return void mine.delete(id);
    const { x, z } = b.mesh.position;
    if (Math.hypot(x - pos.x, z - pos.z) > 9) yield* reach(x, z, 9);
    yield* faceTo(Math.atan2(x - pos.x, z - pos.z));
    send({ type: 'remove', id });
    if (!(yield* until(() => !api.planks.has(id), 1.2))) throw new Error('Hindi naalis ang plank (masyadong malayo)');
    mine.delete(id);
    yield* wait(0.1);
  }
  function* many(cells) {
    if (cells.length > 120) throw new Error('Sobrang dami (max 120 plank bawat utos)');
    for (const c of cells) yield* place(...c);
  }

  // ----- Camera -----
  const target = (h = 1.3) => [pos.x, pos.y + h, pos.z];
  const around = (az, d, h, look = 1.3) => ({ mode: 'around', az, d, h, look });
  function camEye() {
    if (cam.mode === 'around') return [[pos.x + Math.sin(cam.az) * cam.d, pos.y + cam.h, pos.z + Math.cos(cam.az) * cam.d], target(cam.look)];
    if (cam.mode === 'fixed') return [cam.p.slice(), cam.l ? cam.l.slice() : target()];
    const r = player.rotation.y, eye = [pos.x + Math.sin(r) * 0.35, pos.y + 1.95, pos.z + Math.cos(r) * 0.35];
    return [eye, [eye[0] + Math.sin(r) * 5, eye[1] - 0.3, eye[2] + Math.cos(r) * 5]];
  }
  function setCam(next, cut) {
    if (!camNow) { // magsimula sa kasalukuyang tanaw para walang talon
      const p = camera.position;
      camNow = { p: [p.x, p.y, p.z], l: target(), cut: false };
    }
    cam = next; camNow.cut ||= cut;
  }
  function resetCam() { cam = camNow = null; }
  function camCommand(args) {
    const [kind = 'back', ...rest] = args.map(a => a.toLowerCase()), r = () => player.rotation.y;
    const side = { front: 0, back: Math.PI, left: Math.PI / 2, right: -Math.PI / 2, side: Math.PI / 2 };
    if (kind in side) {
      const d = num(rest[0], 'distance', kind === 'front' ? 5 : 7), h = num(rest[1], 'height', 2.6);
      return () => setCam(around(r() + side[kind], d, h));
    }
    if (kind === 'close') return () => setCam(around(r(), 2.4, 2, 1.85));
    if (kind === 'low') return () => setCam(around(r(), 4, 0.25, 1.6));
    if (kind === 'top') return () => setCam(around(r() + Math.PI, 0.5, 13));
    if (kind === 'wide') return () => setCam(around(r() + Math.PI, 14, 8));
    if (kind === 'first') return () => setCam({ mode: 'first' }, true);
    if (kind === 'inside') return () => setCam({ mode: 'fixed', p: [14.3, 3.1, -5.5] }, true);
    if (kind === 'angle') {
      const a = num(rest[0], 'degrees'), d = num(rest[1], 'distance', 8), h = num(rest[2], 'height', 3.5);
      return () => setCam(around(rad(a), d, h));
    }
    if (kind === 'at') {
      const p = [0, 1, 2].map(i => num(rest[i], 'x y z'));
      const l = rest[3] === 'look' ? [4, 5, 6].map(i => num(rest[i], 'look x y z')) : null;
      return () => setCam({ mode: 'fixed', p, l });
    }
    if (kind === 'move') {
      const to = [0, 1, 2].map(i => num(rest[i], 'x y z')), s = Math.max(0.1, num(rest[3], 'seconds'));
      return () => {
        const from = camNow?.p.slice() ?? [camera.position.x, camera.position.y, camera.position.z];
        setCam({ mode: 'fixed', p: from, l: cam?.l, anim: { t: 0, s, step: (c, k) => c.p = from.map((v, i) => v + (to[i] - v) * k) } });
      };
    }
    if (kind === 'orbit') {
      const s = Math.max(0.1, num(rest[0], 'seconds')), turns = num(rest[1], 'degrees', 360) * Math.PI / 180;
      return () => {
        const base = cam?.mode === 'around' ? cam : around(r(), 7, 3);
        const a = base.az;
        setCam({ ...base, anim: { t: 0, s, linear: true, step: (c, k) => c.az = a + turns * k } });
      };
    }
    if (kind === 'zoom') {
      const d = num(rest[0], 'distance'), s = Math.max(0.1, num(rest[1], 'seconds'));
      return () => {
        const base = cam?.mode === 'around' ? cam : around(r() + Math.PI, 8, 3);
        const d0 = base.d, h0 = base.h;
        setCam({ ...base, anim: { t: 0, s, step: (c, k) => { c.d = d0 + (d - d0) * k; c.h = h0 * (c.d / (d0 || 1)); } } });
      };
    }
    if (kind === 'fov') { const f = clamp(num(rest[0], 'fov'), 20, 100); return () => { if (!cam) setCam(around(r() + Math.PI, 8, 3)); cam.fov = f; }; }
    if (kind === 'cut') return () => { if (camNow) camNow.cut = true; else setCam(around(r() + Math.PI, 8, 3), true); };
    if (kind === 'reset') return () => resetCam();
    throw new Error(`Hindi kilalang camera: ${kind}`);
  }
  function aimCamera(dt) {
    if (!cam) return false;
    const a = cam.anim;
    if (a) {
      a.t = Math.min(1, a.t + dt / a.s);
      a.step(cam, a.linear ? a.t : a.t * a.t * (3 - 2 * a.t));
      if (a.t === 1) delete cam.anim;
    }
    let [p, l] = camEye();
    if (cam.mode === 'around' && inHouse(pos)) p = [clamp(p[0], 13.9, 20.1), Math.min(p[1], 3.2), clamp(p[2], -10.7, -5.3)];
    const k = camNow.cut || !smooth || cam.anim || cam.mode === 'first' ? 1 : 1 - Math.exp(-6 * dt);
    camNow.cut = false;
    for (let i = 0; i < 3; i++) { camNow.p[i] += (p[i] - camNow.p[i]) * k; camNow.l[i] += (l[i] - camNow.l[i]) * k; }
    camera.position.set(...camNow.p);
    camera.lookAt(...camNow.l);
    if (cam.fov && camera.fov !== cam.fov) { camera.fov = cam.fov; camera.updateProjectionMatrix(); }
    player.visible = cam.mode !== 'first';
    return true;
  }

  // ----- Mga utos: ang bawat isa ay nagbabalik ng generator function -----
  const once = fn => function* () { fn(); };
  function compile(word, args, rawArgs) {
    let cmd = ALIASES[word] ?? word;
    if (SHORT[cmd]) { args = [cmd]; cmd = 'emote'; }
    const first = (args[0] ?? '').toLowerCase();
    if (cmd === 'walk' || cmd === 'run') {
      const run = cmd === 'run', rel = { forward: 0, back: Math.PI, left: Math.PI / 2, right: -Math.PI / 2 };
      if (first === 'to') args = args.slice(1);
      if (first in rel) {
        const n = num(args[1], 'steps', 3);
        return function* () { const a = player.rotation.y + rel[first]; yield* moveTo(pos.x + Math.sin(a) * n, pos.z + Math.cos(a) * n, run); };
      }
      if (!args.length) throw new Error('Saan pupunta?');
      return function* () { yield* moveTo(...spot(args), run); };
    }
    if (cmd === 'face') {
      if (!args.length) throw new Error('Saan haharap?');
      return function* () {
        if (first === 'camera') return yield* faceTo(Math.atan2(camera.position.x - pos.x, camera.position.z - pos.z));
        if (first in COMPASS) return yield* faceTo(rad(COMPASS[first]));
        if (args.length === 1 && Number.isFinite(Number(first))) return yield* faceTo(rad(Number(first)));
        const [x, z] = spot(args);
        yield* faceTo(Math.atan2(x - pos.x, z - pos.z));
      };
    }
    if (cmd === 'turn') { const d = num(args[0], 'degrees'); return function* () { yield* faceTo(player.rotation.y - d * Math.PI / 180); }; }
    if (cmd === 'jump') {
      const n = clamp(num(args[0], 'times', 1), 1, 20);
      return function* () {
        yield* getUp();
        for (let i = 0; i < n; i++) { yield* until(() => api.grounded, 2); api.jump(); yield* wait(0.2); yield* until(() => api.grounded, 2); }
      };
    }
    if (cmd === 'crouch') {
      const s = num(args[0], 'seconds', 1);
      return function* () { yield* getUp(); api.duck(true); try { yield* wait(s); } finally { api.duck(false); } };
    }
    if (cmd === 'slide') return function* () {
      yield* getUp();
      const a = player.rotation.y;
      for (let t = 0; t < 0.35;) { steer(Math.sin(a), Math.cos(a), true); t += yield; }
      api.duckTap(); steer(Math.sin(a), Math.cos(a), true);
      yield* wait(0.85);
    };
    if (cmd === 'airduck') return function* () {
      yield* getUp(); api.jump(); yield* wait(0.15); api.duckTap(); api.duck(true);
      try { yield* wait(0.6); } finally { api.duck(false); }
    };
    if (cmd === 'emote') {
      const e = SHORT[first];
      if (!e) throw new Error('emote hi|point|dance|lol');
      return function* () { send({ type: 'emote', emote: e }); yield* wait(e === 'lol' ? 2.9 : 1.9); };
    }
    if (cmd === 'sit' && (first === 'chair' || first === 'upuan')) return function* () {
      if (api.seated) return;
      yield* getUp();
      const free = api.seats.filter(([x, z]) => ![...api.others.values()].some(o => o.t.s && Math.hypot(o.t.x - x, o.t.z - z) < 0.3))
        .sort((a, b) => Math.hypot(a[0] - pos.x, a[1] - pos.z) - Math.hypot(b[0] - pos.x, b[1] - pos.z));
      if (!free.length) throw new Error('Walang bakanteng upuan');
      const [sx, sz] = free[0], d = Math.hypot(pos.x - sx, pos.z - sz);
      if (!api.sitArmed && d < 1.6) // kakatayo lang: lumayo muna para pwedeng umupo ulit
        yield* moveTo(sx + (pos.x - sx) / (d || 1) * 2, sz + (pos.z - sz) / (d || 1) * 2, false);
      yield* moveTo(sx, sz, false, { seatGoal: free[0] });
      if (!(yield* until(() => api.seated, 1.5))) throw new Error('Hindi nakaupo, lumayo muna sa upuan at subukan ulit');
      yield* wait(0.6);
    };
    if (cmd === 'sit' || cmd === 'lie') {
      const goal = cmd === 'lie' ? 2 : 1;
      return function* () {
        if (api.seated) { api.stand(); yield* wait(0.6); }
        if (!(yield* until(() => api.grounded, 2))) throw new Error('Dapat nasa lupa');
        api.rest(goal); yield* wait(0.7);
      };
    }
    if (cmd === 'stand') return getUp;
    if (cmd === 'wait') { const s = clamp(num(args[0], 'seconds', 1), 0, 120); return () => wait(s); }
    if (cmd === 'friend') return friendCommand(args, rawArgs);
    if (cmd[0] === '@') return friendCommand(args, rawArgs, cmd.slice(1));
    if (cmd === 'march') {
      if (!args.length || args.length % 2) throw new Error('march x z x z ...');
      const nums = args.map(a => num(a, 'x z'));
      return () => march(Array.from({ length: nums.length / 2 }, (_, i) => nums.slice(i * 2, i * 2 + 2)));
    }
    if (cmd === 'say') {
      if (!rawArgs) throw new Error('Ano ang sasabihin?');
      return function* () { send({ type: 'chat', text: rawArgs.slice(0, 100) }); yield* wait(0.7); };
    }
    if (cmd === 'title') return once(() => api.title(rawArgs));
    if (cmd === 'cam' || cmd === 'camera') return once(camCommand(args));
    if (cmd === 'plank') {
      if (first === 'front') return function* () { yield* place(...front()); };
      const x = num(args[0], 'x'), z = num(args[1], 'z'), y = args[2] === undefined ? undefined : Math.floor(num(args[2], 'y')) + 0.5;
      return function* () { yield* place(x, z, y); };
    }
    if (cmd === 'wall') {
      const [x1, z1, x2, z2] = [0, 1, 2, 3].map(i => num(args[i], 'x1 z1 x2 z2')), h = clamp(num(args[4], 'height', 2), 1, 8);
      const n = Math.max(Math.abs(cell(x2) - cell(x1)), Math.abs(cell(z2) - cell(z1)));
      const spots = Array.from({ length: n + 1 }, (_, i) => [cell(x1 + (x2 - x1) * i / (n || 1)), cell(z1 + (z2 - z1) * i / (n || 1))]);
      return () => many(Array.from({ length: h }, () => spots).flat());
    }
    if (cmd === 'tower') {
      const x = num(args[0], 'x'), z = num(args[1], 'z'), h = clamp(num(args[2], 'height'), 1, 12);
      return () => many(Array.from({ length: h }, () => [x, z]));
    }
    if (cmd === 'stairs') {
      const x = num(args[0], 'x'), z = num(args[1], 'z'), dir = (args[2] ?? '').toLowerCase(), n = clamp(num(args[3], 'steps'), 1, 10);
      if (!(dir in COMPASS)) throw new Error('stairs x z north|south|east|west steps');
      const dx = Math.round(Math.sin(rad(COMPASS[dir]))), dz = Math.round(Math.cos(rad(COMPASS[dir])));
      // pinakamalayong hakbang muna para hindi nakaharang ang mababa
      const list = [];
      for (let i = n - 1; i >= 0; i--) for (let k = 0; k <= i; k++) list.push([x + dx * i, z + dz * i]);
      return () => many(list);
    }
    if (cmd === 'remove') {
      const x = first === 'front' ? null : num(args[0], 'x'), z = first === 'front' ? null : num(args[1], 'z');
      return function* () {
        const [cx, cz] = x === null ? front() : [cell(x), cell(z)];
        const top = column(cx, cz).sort((a, b) => b.mesh.position.y - a.mesh.position.y)[0];
        if (!top) throw new Error(`Walang plank sa ${cx},${cz}`);
        yield* removeId(top.id);
      };
    }
    if (cmd === 'undo') return function* () { for (const id of [...mine].reverse()) yield* removeId(id); };
    if (cmd === 'time') {
      const chat = { morning: '/morning', umaga: '/morning', day: '/day', tanghali: '/day', afternoon: '/afternoon', hapon: '/afternoon', night: '/night', gabi: '/night' }[first];
      if (!chat) throw new Error('time morning|day|afternoon|night');
      return function* () { send({ type: 'chat', text: chat }); yield* wait(0.7); };
    }
    if (cmd === 'door') {
      if (first !== 'open' && first !== 'close') throw new Error('door open|close');
      return function* () {
        if (Math.hypot(pos.x - 17, pos.z + 5) > 3) yield* moveTo(...PLACES.door, false);
        send({ type: 'door', open: first === 'open' }); yield* wait(0.6);
      };
    }
    if (cmd === 'bot') {
      if (first !== 'on' && first !== 'off') throw new Error('bot on|off');
      return function* () { if (api.botOn !== (first === 'on')) { yield* wait(0.55); send({ type: 'mod', key: 'bot' }); } yield* wait(0.6); };
    }
    if (cmd === 'basket') {
      if (first === 'drop') return function* () { api.drop(); yield* wait(0.5); };
      if (first !== 'take') throw new Error('basket take|drop');
      return function* () {
        const b = api.basket;
        if (b.holder === api.id) return;
        if (b.holder !== null) throw new Error('May ibang may dala ng basket');
        yield* moveTo(b.x, b.z, false, { stop: 1.5 });
        api.holdPlank(false);
        send({ type: 'basket', action: 'take' }); yield* wait(0.6);
      };
    }
    if (cmd === 'parrot') {
      if (first !== 'on' && first !== 'off') throw new Error('parrot on|off');
      return function* () {
        if (api.parrot === (first === 'on')) return;
        yield* moveTo(...PLACES.shop, false);
        api.buyParrot(); yield* wait(0.6);
      };
    }
    if (cmd === 'ui') {
      if (first !== 'on' && first !== 'off') throw new Error('ui on|off');
      return once(() => cine(first === 'off'));
    }
    throw new Error(`Hindi kilalang utos: "${word}"`);
  }

  // Binabasa muna ang buong script; kung may mali, walang tatakbo
  function parse(text) {
    const root = [], stack = [{ list: root }], bad = [];
    String(text).split('\n').forEach((raw, n) => {
      const line = n + 1;
      if (/^\s*(#|```)/.test(raw)) return;
      // ang say at title ay buong linya, para pwedeng may ; sa loob
      const parts = /^\s*&?\s*(say|sabi|title)\b/i.test(raw) ? [raw] : raw.split(';');
      for (let part of parts) {
        part = part.trim();
        if (!part || part.startsWith('#')) continue;
        const bg = part.startsWith('&');
        if (bg) part = part.slice(1).trim();
        const [head, ...args] = part.split(/\s+/), word = head.toLowerCase(), cmd = ALIASES[word] ?? word;
        try {
          if (cmd === 'repeat') {
            const node = { line, times: clamp(num(args[0], 'ilang ulit'), 1, 50), list: [] };
            stack.at(-1).list.push(node); stack.push(node);
          } else if (cmd === 'end') {
            if (stack.length === 1) throw new Error('May "end" na walang "repeat"');
            stack.pop();
          } else stack.at(-1).list.push({ line, bg, run: compile(word, args, part.slice(head.length).trim()) });
        } catch (e) { bad.push(`Linya ${line}: ${e.message}`); }
      }
    });
    if (stack.length > 1) bad.push('Kulang ng "end"');
    return { root, bad };
  }
  function* guarded(node) {
    try { yield* node.run(); }
    catch (e) { errors.push(`Linya ${node.line}: ${e.message}`); log(errors.at(-1)); }
  }
  function* sequence(list, side) {
    for (const node of list) {
      if (node.list) { for (let i = 0; i < node.times; i++) { yield* sequence(node.list, side); yield; } continue; }
      if (node.bg) { side.push(guarded(node)); continue; }
      log(`▶ linya ${node.line}`, true);
      yield* guarded(node);
    }
  }
  function start(g) { const first = g.next(); if (!first.done) tasks.push(g); }

  function run(script) {
    if (!allowed()) return Promise.resolve({ ok: false, errors: ['Pumasok muna bilang Marvin'] });
    stop(false);
    const { root, bad } = parse(script);
    if (bad.length) { lines = []; bad.forEach(t => log(t)); return Promise.resolve({ ok: false, errors: bad }); }
    errors = []; lines = [];
    const side = [];
    tasks = [(function* () {
      yield;
      const main = sequence(root, side);
      const extra = [];
      let dt = 0, live = true;
      while (live || extra.length) {
        if (live) live = !main.next(dt).done;
        for (let i = extra.length - 1; i >= 0; i--) if (extra[i].next(dt).done) extra.splice(i, 1);
        while (side.length) { const g = side.shift(); if (!g.next().done) extra.push(g); }
        if (live || extra.length) dt = yield;
      }
    })()];
    tasks[0].next();
    if (hideUi) cine(true);
    panel.hidden = true;
    return new Promise(resolve => done = resolve);
  }
  function finish(stopped) {
    tasks = [];
    api.duck(false); if (holding) api.holdPlank(false); holding = false; cine(false);
    if (api.firstPerson) api.yaw = player.rotation.y - Math.PI;
    log(stopped ? '⏹ Itinigil' : errors.length ? `⚠️ Tapos, may ${errors.length} mali` : '✅ Tapos na');
    if (errors.length) api.toast(errors[0]);
    done?.({ ok: !stopped && !errors.length, stopped, errors: errors.slice(), state: state() });
    done = null;
  }
  function stop(camToo = true) {
    if (busy()) { try { tasks[0].return(); } catch {} finish(true); }
    if (camToo) { resetCam(); cine(false); api.title(''); }
  }

  // Tinatawag bawat frame bago ang physics
  function control(stick, dt) {
    now += dt;
    stopBtn.hidden = !api.joined || (!busy() && !cam);
    modButton.hidden = !allowed();
    if (!allowed()) { if (busy() || cam) stop(); panel.hidden = true; return; }
    if (!busy()) return;
    if (stick.x || stick.z) return stop(false); // ginalaw ang joystick/WASD: ibalik sa iyo
    input = stick;
    if (tasks[0].next(dt).done) finish(false);
  }

  function state() {
    return {
      name: api.name, x: round(pos.x), y: round(pos.y), z: round(pos.z), facing: degOf(player.rotation.y),
      grounded: api.grounded, seated: api.seated, resting: api.resting, running: busy(), camera: cam?.mode ?? 'game',
      planks: api.planks.size, myPlanks: mine.size,
      players: [...api.others.values()].map(o => ({ name: o.t.name, x: round(o.body.position.x), z: round(o.body.position.z) })),
    };
  }

  // ----- Panel -----
  const style = document.createElement('style');
  style.textContent = `
  #director { position:fixed; top:8px; right:8px; z-index:8; width:min(380px, calc(100vw - 16px)); max-height:calc(100dvh - 16px); overflow-y:auto; box-sizing:border-box; padding:10px; border-radius:14px; background:#1b2442f2; color:#fff; font:700 14px Fredoka,"Trebuchet MS",sans-serif; display:flex; flex-direction:column; gap:8px; }
  #director[hidden], #aiStop[hidden], #aiTitle[hidden] { display:none; }
  #director > * { flex:none; }
  #director .head { position:sticky; top:-10px; z-index:1; background:#1b2442; }
  #director p { display:flex; flex-wrap:wrap; gap:6px; margin:0; align-items:center; }
  #director button, #director select { min-height:38px; padding:6px 10px; font:inherit; border:0; border-radius:10px; background:#fff; color:#1b2442; }
  #director p > button:not(.close), #director p > select { flex:1; }
  #director textarea { width:100%; box-sizing:border-box; height:min(160px, 30dvh); resize:vertical; border:0; border-radius:10px; padding:8px; font:13px ui-monospace,monospace; }
  #director .go { background:#22c55e; color:#fff; }
  #director output { display:block; max-height:80px; overflow-y:auto; white-space:pre-wrap; font:12px ui-monospace,monospace; color:#ffc93c; }
  #aiStop { position:fixed; left:50%; top:8px; translate:-50% 0; z-index:9; min-height:40px; padding:6px 16px; font:700 14px Fredoka,"Trebuchet MS",sans-serif; border:0; border-radius:12px; background:#e5202e; color:#fff; touch-action:none; }
  #aiTitle { position:fixed; left:50%; bottom:18%; translate:-50% 0; z-index:7; margin:0; max-width:90vw; padding:8px 18px; border-radius:12px; background:#0b1026cc; color:#fff; font:700 26px Fredoka,"Trebuchet MS",sans-serif; text-align:center; pointer-events:none; }
  body.cine > :not(canvas, #tv, #aiTitle, #aiStop, #director, script, style) { display:none !important; }
  body.cine #aiStop { opacity:.3; }
  body.touchtv :is(#director, #aiStop) { pointer-events:auto; }
  #director .toggles > * { flex:1; }
  @media (max-height:500px) {
    #director { width:min(320px, calc(100vw - 16px)); padding:8px; gap:5px; font-size:13px; }
    #director .head { top:-8px; }
    #director button, #director select { min-height:32px; padding:4px 8px; }
    #director textarea { height:min(84px, 22dvh); font-size:12px; padding:6px; }
  }`;
  document.head.append(style);
  const make = (tag, props = {}, ...kids) => { const el = Object.assign(document.createElement(tag), props); el.append(...kids); return el; };
  const load = (k, fallback) => { try { return localStorage.getItem(k) ?? fallback; } catch { return fallback; } };
  const save = (k, v) => { try { localStorage.setItem(k, v); } catch {} };
  let hideUi = load('aiHideUi', '0') === '1';
  smooth = load('aiSmooth', '1') === '1';
  const button = (text, action, cls = '') => { const b = make('button', { type: 'button', textContent: text, className: cls }); b.addEventListener('click', () => { b.blur(); action(); }); return b; };
  const box = make('textarea', { value: load('aiScript', PRESETS['🎬 Demo scene']), spellcheck: false, placeholder: 'walk tv\ncam front 5\nemote dance' });
  box.addEventListener('input', () => save('aiScript', box.value));
  const out = make('output');
  function log(text, replaceStep) {
    if (replaceStep && lines.at(-1)?.startsWith('▶')) lines.pop();
    lines.push(text); lines = lines.slice(-8);
    out.textContent = lines.join('\n');
    out.scrollTop = out.scrollHeight;
  }
  const addLine = text => { box.value = `${box.value.trimEnd()}\n${text}`.trim(); save('aiScript', box.value); box.scrollTop = box.scrollHeight; };
  const presets = make('select', { ariaLabel: 'Mga handang scene' }, new Option('📂', ''), ...Object.keys(PRESETS).map(k => new Option(k, k)));
  presets.addEventListener('change', () => {
    if (PRESETS[presets.value]) { box.value = PRESETS[presets.value]; save('aiScript', box.value); }
    presets.value = ''; presets.blur();
  });
  async function copyGuide() {
    const text = `${GUIDE}\n\n## Current state\n${JSON.stringify(state())}\n\n## My request\n`;
    try { await navigator.clipboard.writeText(text); api.toast('Nakopya! I-paste sa AI, tapos isulat ang gusto mong scene.'); }
    catch { box.value = text; log('Hindi makopya nang kusa: kopyahin ang laman ng kahon.'); }
  }
  const handle = make('span', { style: 'flex:1' });
  const icon = (text, hint, action, cls = '', label = '') => { const b = button(text, action, cls); b.title = b.ariaLabel = hint; if (label) b.dataset.label = label; return b; };
  const flag = (text, hint, value, change, label) => { // on/off na icon; may toast para alam kung ano iyon
    const b = icon(text, hint, () => { const on = b.getAttribute('aria-checked') !== 'true'; b.setAttribute('aria-checked', String(on)); change(on); api.toast(`${hint}: ${on ? 'On' : 'Off'}`); }, '', label);
    b.setAttribute('role', 'switch'); b.setAttribute('aria-checked', String(value));
    return b;
  };
  const panel = make('section', { id: 'director', hidden: true },
    make('p', { className: 'head' }, handle,
      Object.assign(button('▁', () => panel.classList.toggle('min'), 'close'), { title: 'Liitan / ibalik', ariaLabel: 'Liitan o ibalik ang AI Director' }),
      button('✕', () => panel.hidden = true, 'close')),
    presets,
    box,
    make('p', { className: 'icons two' }, icon('▶', 'Takbuhin', () => run(box.value), 'go'), icon('⏹', 'Itigil', () => stop())),
    make('p', { className: 'icons' },
      icon('📍', 'Pwesto ko', () => addLine(`walk ${round(pos.x)} ${round(pos.z)}; face ${degOf(player.rotation.y)}`), '', 'Pwesto'),
      icon('🎥', 'Itong anggulo', () => {
        const p = camera.position, d = camera.getWorldDirection(p.clone());
        addLine(`cam at ${[p.x, p.y, p.z].map(round).join(' ')} look ${[p.x + d.x * 8, p.y + d.y * 8, p.z + d.z * 8].map(round).join(' ')}`);
      }, '', 'Anggulo'),
      icon('📋', 'Kopyahin ang AI guide', copyGuide, '', 'Guide'),
      icon('↶', 'Alisin blocks', () => run('undo'), '', 'Undo'),
      flag('🙈', 'Itago UI', hideUi, on => { hideUi = on; save('aiHideUi', on ? '1' : '0'); }, 'Itago UI'),
      flag('🎞️', 'Smooth', smooth, on => { smooth = on; save('aiSmooth', on ? '1' : '0'); }, 'Smooth')),
    out);
  // para hindi gumalaw ang player habang nagta-type
  for (const type of ['keydown', 'keyup']) panel.addEventListener(type, e => e.stopPropagation());
  const stopBtn = make('button', { id: 'aiStop', type: 'button', textContent: '⏹ Itigil', hidden: true });
  stopBtn.addEventListener('pointerdown', e => { e.preventDefault(); stop(); });
  addEventListener('keydown', e => { if (e.code === 'Escape' && (busy() || cam)) stop(); });
  const caption = make('p', { id: 'aiTitle', hidden: true });
  document.body.append(panel, stopBtn, caption);
  api.draggable(panel, 'AI Director', 'directorAt', handle);
  const modButton = make('button', { type: 'button', textContent: '🎬 AI Director', hidden: true });
  api.tap(modButton, () => { panel.hidden = !panel.hidden; });
  modButton.className = 'opens';
  // dilaw ang › pag bukas, gaya ng Camera at Costume
  const mark = () => modButton.setAttribute('aria-checked', String(!panel.hidden));
  mark(); new MutationObserver(mark).observe(panel, { attributeFilter: ['hidden'] });
  api.modMenu.querySelector('[data-mod-pane="tools"]').prepend(modButton);

  function cine(on) { document.body.classList.toggle('cine', on); }
  function title(text) {
    clearTimeout(captionTimer);
    caption.textContent = text; caption.hidden = !text;
    if (text) captionTimer = setTimeout(() => caption.hidden = true, 3000);
  }
  api.title = title;

  window.AI = { help: () => GUIDE, run, stop, state, places: PLACES };

  return {
    control, aimCamera,
    get running() { return busy(); },
    get cinematic() { return document.body.classList.contains('cine'); },
  };
}
