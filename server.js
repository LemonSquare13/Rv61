import http from 'node:http';
import { readFile, writeFile } from 'node:fs/promises';
import os from 'node:os';
import { WebSocketServer } from 'ws';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { webcrypto } from 'node:crypto';
if (!globalThis.crypto) globalThis.crypto = webcrypto; // lumang Node
// Kahit may problema ang relay, tatakbo pa rin ang laro
const relay = async (req, res, allowed) => {
  try { await (await import('./relay.js')).relay(req, res, allowed); }
  catch (error) { console.log('Relay:', error.message); if (!res.headersSent) res.writeHead(502); res.end('Hindi gumagana ang relay dito'); }
};

const root = path.dirname(fileURLToPath(import.meta.url));
const PORT = process.env.PORT || 3000;

const THREE_URL = 'https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.min.js';

const server = http.createServer(async (req, res) => {
  const url = req.url.split('?')[0];
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  if (url === '/relay' || url === '/relay-player') return relay(req, res, (token, id) =>
    !!token && video.src.endsWith(`/embed/${id}`) && [...wss.clients].some(c => c.relayToken === token));
  // Mod Menu: wala sa public. Kailangan ang susi na ibinibigay lang sa koneksyong pumasok bilang Marvin.
  const secret = url.match(/^\/mod\/([\w-]{36})\/(mod\.js|director\.js|bots\.js|costume\.js|mod\.css)$/);
  if (secret) {
    if (![...wss.clients].some(c => c.modKey === secret[1])) { res.writeHead(404); return res.end('Not found'); }
    try {
      const body = await readFile(path.join(root, 'private', secret[2]));
      res.writeHead(200, { 'Content-Type': secret[2].endsWith('.css') ? 'text/css' : 'text/javascript', 'Cache-Control': 'no-store' });
      return res.end(body);
    } catch { res.writeHead(500); return res.end('Missing file'); }
  }
  if (url === '/health') { res.writeHead(200); return res.end('ok'); }
  // three.js is not in the zip: the player's browser downloads it online when the game opens
  if (url === '/three.js') {
    res.writeHead(302, { Location: THREE_URL, 'Cache-Control': 'public, max-age=86400' });
    return res.end();
  }
  // May totoong server dito, kaya multiplayer (pinapalitan ang public/mode.js)
  if (url === '/mode.js') {
    res.writeHead(200, { 'Content-Type': 'text/javascript', 'Cache-Control': 'no-store' });
    return res.end('export const OFFLINE = false;');
  }
  const files = {
    '/': 'public/index.html',
    '/game.js': 'public/game.js',
    '/batch.js': 'public/batch.js',
    '/cable.js': 'public/cable.js',
    '/sticker.js': 'public/sticker.js',
    '/custom.js': 'public/custom.js',
    '/offline.js': 'public/offline.js',
    '/sw.js': 'public/sw.js'
  };
  if (!Object.prototype.hasOwnProperty.call(files, url)) { res.writeHead(404); return res.end('Not found'); }
  try {
    const body = await readFile(path.join(root, files[url]));
    res.writeHead(200, { 'Content-Type': url === '/' ? 'text/html; charset=utf-8' : 'text/javascript' });
    res.end(body);
  } catch {
    res.writeHead(500); res.end('Missing file. Did you run npm install?');
  }
});

const wss = new WebSocketServer({ server, maxPayload: 1800000 }); // malaki para sa sticker ni Marvin; iba hanggang 16 KB lang
const players = new Map();
let nextId = 1;
// The big screen: everyone sees the same video. Only Streamable and YouTube links are accepted.
const video = { src: 'https://streamable.com/e/5nc1lr', playing: false, title: 'Alice', seek: 0 };
// Buong pangalan ng YouTube video (kung hindi makuha, mananatili ang pangalan mula sa listahan)
async function findTitle(src) {
  if (!src.includes('youtube')) return;
  try {
    const res = await fetch(`https://www.youtube.com/oembed?format=json&url=https://youtu.be/${src.split('/').pop()}`, { signal: AbortSignal.timeout(8000) });
    const { title } = await res.json();
    if (!title || video.src !== src) return;
    video.title = String(title).slice(0, 150);
    sendPlayers(JSON.stringify({ type: 'title', title: video.title }));
  } catch (error) { console.log('Title:', error.message); }
}
// Where the video is, so pause resumes and late joiners catch up (YouTube only)
let position = 0, since = 0;
const elapsed = () => Math.floor(position + (video.playing ? (Date.now() - since) / 1000 : 0));
function embedLink(text) {
  // Find the link even when it was shared together with other words
  const found = text.match(/(?:https?:\/\/)?(?:[\w-]+\.)*(?:youtube\.com|youtu\.be|streamable\.com)\/\S+/i);
  if (!found) return null;
  let url;
  try { url = new URL(found[0].replace(/^(?!https?:)/i, 'https://')); } catch { return null; }
  const host = url.hostname.replace(/^(www|m|music)\./, ''), parts = url.pathname.split('/').filter(Boolean);
  if (host === 'streamable.com') {
    const code = ['e', 'o', 's'].includes(parts[0]) ? parts[1] : parts[0];
    return /^[a-z0-9]+$/i.test(code || '') ? `https://streamable.com/e/${code}` : null;
  }
  let id = null;
  if (host === 'youtu.be') id = parts[0];
  else if (host === 'youtube.com') id = url.searchParams.get('v') || (['shorts', 'live', 'embed'].includes(parts[0]) ? parts[1] : null);
  return /^[\w-]{11}$/.test(id || '') ? `https://www.youtube.com/embed/${id}` : null;
}
const videoMessage = () => JSON.stringify({ type: 'video', ...video, start: video.live ? 0 : elapsed() }); // live: laging sa kasalukuyan
const COLORS = ['#1e88e5', '#e53935', '#43a047', '#8e24aa', '#fb8c00', '#00acc1', '#d81b60', '#fdd835', '#3949ab', '#6d4c41', '#00897b', '#212121'];
const pickColor = () => {
  const used = c => [...players.values()].filter(p => p.color === c).length;
  return [...COLORS].sort((a, b) => used(a) - used(b))[0];
};
// Umaga at gabi na kusang umiikot (segundo). Pareho ang oras ng lahat.
// umaga 0-150, unti-unting gumagabi 150-210, gabi 210-300, unti-unting umuumaga 300-360
const CYCLE = 360, DUSK = 150, DAWN = 300;
let skyStart = Date.now(), frozenAt = null; // may laman ang frozenAt pag naka-stop time
const skyTime = () => frozenAt ?? ((Date.now() - skyStart) / 1000) % CYCLE;
const skyMessage = () => JSON.stringify({ type: 'sky', at: skyTime(), frozen: frozenAt !== null });
function setTime(at) { skyStart = Date.now() - at * 1000; if (frozenAt !== null) frozenAt = at; }
let farSound = false; // true = buo ang music kahit malayo
let noPing = false; // true = walang ping request, tipid sa bandwidth
const modsMessage = () => JSON.stringify({ type: 'mods', far: farSound, noPing });
// Video sticker (animated WebP) na in-upload ni Marvin, pareho para sa lahat
const STICKER_HEAD = 'data:image/webp;base64,';
const validSticker = d => typeof d === 'string' && d.startsWith(STICKER_HEAD + 'UklGR') && // "RIFF"
  d.length <= STICKER_HEAD.length + 1398104 && /^[A-Za-z0-9+/]+={0,2}$/.test(d.slice(STICKER_HEAD.length)); // hanggang 1 MB
let sticker = '', keepSticker = () => {};
if (globalThis.document) { // offline: sa browser naka-save
  try { sticker = localStorage.getItem('sticker') || ''; } catch {}
  keepSticker = d => { try { localStorage.setItem('sticker', d); } catch {} };
}
const stickerMessage = () => JSON.stringify({ type: 'sticker', data: sticker });
// Costume emote ni Marvin: animation + sound + haba (ms)
const customs = new Map(); // cid -> { cid, name, img, snd, ms }
const clampMs = v => Math.min(10000, Math.max(200, Math.round(Number(v)) || 3000));
const validCustom = c => typeof c?.img === 'string' && c.img.length <= 1398130 && /^data:image\/(webp|gif);base64,[A-Za-z0-9+/]+={0,2}$/.test(c.img) &&
  typeof c.snd === 'string' && c.snd.length < 345000 && (c.snd === '' || /^data:audio\/[\w.+-]+;base64,[A-Za-z0-9+/]+={0,2}$/.test(c.snd));
function loadCustoms(text) {
  try { for (const c of JSON.parse(text)) if (validCustom(c) && Number.isInteger(c.cid)) customs.set(c.cid, c); } catch {}
}
let keepCustoms = () => {};
if (globalThis.document) { // offline: sa browser naka-save
  try { loadCustoms(localStorage.getItem('customs') || '[]'); } catch {}
  keepCustoms = () => { try { localStorage.setItem('customs', JSON.stringify([...customs.values()])); } catch {} };
}
// Si BaLiw at ang mga "friend on": sa browser ni Marvin (may-ari) sila gumagalaw.
// Taga-pasa lang ang server para makita ng ibang player. Hindi na sila ibinabalik sa may-ari.
const pals = new Map(); // pangalan (maliit na titik) -> player
function removePals(owner) {
  for (const [key, p] of pals) if (p.owner === owner) { pals.delete(key); leave(p.id); }
}
function sendOthers(owner, out) {
  for (const c of wss.clients) if (c.readyState === 1 && c.id !== owner && players.has(c.id)) c.send(out);
}
function friendMessage(owner, m) {
  if (typeof m.off === 'string') {
    const key = m.off.toLowerCase(), old = pals.get(key);
    if (old?.owner === owner) { pals.delete(key); leave(old.id); }
    return;
  }
  const s = m.state;
  if (!s || ![s.x, s.z, s.r].every(Number.isFinite)) return;
  const name = String(s.name || 'Kaibigan').slice(0, 16), key = name.toLowerCase();
  let pal = pals.get(key);
  if (!pal) {
    if (pals.size >= 12 || [...players.values()].some(q => q.name.toLowerCase() === key)) return;
    pal = { id: nextId++, name, color: COLORS.includes(s.color) ? s.color : pickColor(), bot: true, owner };
    pals.set(key, pal); players.set(pal.id, pal);
    sendNames(); announce(`${name} sumali sa laro`, owner);
  }
  if (pal.owner !== owner) return;
  Object.assign(pal, { x: s.x, y: Number.isFinite(s.y) ? s.y : 0, z: s.z, r: s.r, s: s.s === true, f: s.f === true, pr: s.pr === true, rs: [1, 2, 3].includes(s.rs) ? s.rs : 0 });
  if (Number.isFinite(s.hp)) { pal.hp = Math.max(0, Math.min(100, s.hp)); pal.down = s.down === true; pal.front = s.front === true; }
  if (!noPing && Number.isFinite(s.ping)) pal.ping = s.ping; else delete pal.ping;
  if (['hi', 'point', 'dance', 'lol'].includes(m.emote)) sendOthers(owner, JSON.stringify({ type: 'emote', id: pal.id, emote: m.emote }));
  if (typeof m.say === 'string') sendOthers(owner, JSON.stringify({ type: 'chat', id: pal.id, name: pal.name, color: pal.color, text: m.say.slice(0, 100) }));
}
// Tama sa bot: ipinapasa lang sa may-ari; ang browser niya ang nagkukuwenta ng damage
function hitMessage(m, id, ws) {
  const shooter = players.get(id), target = players.get(m.id);
  if (war && fighter(target) && target !== shooter) {
    if (shooter.down || Date.now() - (ws.lastShot || 0) < (m.ak === true ? 70 : 150)) return;
    ws.lastShot = Date.now();
    const clamp = v => Math.max(-1, Math.min(1, Number(v) || 0));
    return damage(m.id === TANGA_ID ? body : target, m.head === true, clamp(m.dx), clamp(m.dz), shooter, m.ak === true);
  }
  const pal = [...pals.values()].find(q => q.id === m.id);
  if (!pal) return;
  for (const c of wss.clients) if (c.readyState === 1 && c.id === pal.owner) c.send(JSON.stringify({ type: 'hit', name: pal.name, ak: m.ak === true, head: m.head === true, dx: Math.max(-1, Math.min(1, Number(m.dx) || 0)), dz: Math.max(-1, Math.min(1, Number(m.dz) || 0)) }));
}
// Ang pinto at basket ay pareho para sa lahat
// null = awtomatiko; true/false = pinilit gamit ang E hanggang makaalis ang lahat sa pinto
let doorForce = null;
let obby = false; // bukas ba ang obby blocks
const OBBY_SWITCH = { x: 12, z: 9 };
const obbyMessage = () => JSON.stringify({ type: 'obby', on: obby });
// Debug ni Marvin: mga parte ng mundo na naka-OFF (pareho sa lahat)
const ZONES = ['tree', 'picnic', 'pool', 'house', 'lamp', 'path'];
const zonesOff = new Set();
let relayKey = globalThis.process?.env?.RELAY_KEY || ''; // optional na; puwedeng sa laro na itakda
const zonesMessage = () => JSON.stringify({ type: 'zones', off: [...zonesOff] });
const DOOR = { x: 17, z: -5 };
const doorMessage = () => JSON.stringify({ type: 'door', force: doorForce });
// Mga plank block (1x1x1) na nilagay ng players
const planks = new Map();
let nextPlank = 1;
const MAX_PLANKS = 300;
const planksClash = (a, b) => ['x', 'y', 'z'].every(k => Math.abs(a[k] - b[k]) < 0.99);
const BASKET_HOME = { x: -9.4, y: 0.06, z: 8.6 };
const basket = { holder: null, held: false, ...BASKET_HOME };
const basketMessage = () => JSON.stringify({ type: 'basket', ...basket });
function sendPlayers(out) {
  for (const c of wss.clients) if (c.readyState === 1 && players.has(c.id)) c.send(out);
}
const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
// "It's time" (Debug ni Marvin): nagbabarilan ang mga player at si TaNga. Server ang may hawak ng hp.
let war = false;
const RESPAWN = 5000; // kusang respawn ng players at ni TaNga
const warMessage = () => JSON.stringify({ type: 'war', on: war });
const fighter = q => !!q && (!q.bot || q.id === TANGA_ID);
let botScore = false; // Debug: kasama ang target bot sa kill
const botScoreMessage = () => JSON.stringify({ type: 'botscore', on: botScore });
const hitLog = new WeakMap(); // sino ang tumama sa iyo at kailan, para sa assist
const STATS = ['hp', 'down', 'front', 'backAt', 'k', 'd', 'a'];
const revive = q => Object.assign(q, { hp: 100, down: false, front: false, backAt: 0 });
function syncTanga() {
  const seen = players.get(TANGA_ID);
  if (!body || !seen) return;
  for (const k of STATS) if (body[k] === undefined) delete seen[k]; else seen[k] = body[k];
}
function setWar(on) {
  war = on;
  for (const q of [...players.values(), body]) {
    if (!fighter(q)) continue;
    hitLog.delete(q);
    if (war) Object.assign(revive(q), { k: 0, d: 0, a: 0 }); else for (const k of STATS) delete q[k];
  }
  syncTanga();
  sendPlayers(warMessage());
}
function damage(q, head, dx, dz, by, ak) {
  if (!war || q.down) return;
  if (by) for (const c of wss.clients) if (c.readyState === 1 && c.id === q.id) c.send(JSON.stringify({ type: 'hurt', x: by.x || 0, z: by.z || 0 }));
  q.hp = Math.max(0, q.hp - (ak ? head ? 30 : 12 : head ? 50 : 25));
  const hits = hitLog.get(q) || new Map(), now = Date.now();
  if (by) hitLog.set(q, hits.set(by.id, now));
  if (q.hp) return syncTanga();
  q.d = (q.d || 0) + 1;
  if (by) by.k = (by.k || 0) + 1;
  for (const [hitter, at] of hits) { // assist: tumama sa loob ng 10 segundo pero hindi siya ang nakapatay
    const helper = hitter === TANGA_ID ? body : players.get(hitter);
    if (helper && hitter !== by?.id && now - at < 10000) helper.a = (helper.a || 0) + 1;
  }
  hitLog.delete(q);
  Object.assign(q, { down: true, backAt: Date.now() + RESPAWN, front: dx * Math.sin(q.r || 0) + dz * Math.cos(q.r || 0) > 0 });
  syncTanga();
  sendPlayers(JSON.stringify({ type: 'event', text: `💀 ${q.name} natumba${head ? ' (headshot)' : ''}` }));
}
function warStep() {
  if (!war) return;
  const now = Date.now();
  for (const q of players.values()) if (!q.bot && q.down && now >= q.backAt) revive(q);
  if (body?.down && now >= body.backAt) {
    revive(body);
    Object.assign(body, { x: Math.random() * 8 - 4, y: 0, z: Math.random() * 8 - 4, rs: 0, c: false });
    tangaGoal = tangaLead = null; tangaJump = 0; tangaWait = now + 1000;
    syncTanga();
  }
}
// Button na "Barilin ako": haharap si TaNga kay Marvin at puputok
function tangaShoot(boss, say) {
  const me = players.get(boss);
  if (!war) return say("I-on muna ang It's time sa Debug");
  if (!body.gun) return say('Wala pang baril si TaNga. Pindutin ang Kuha ng baril.');
  if (me.down) return say('Patay ka pa, sandali lang');
  if (body.rl) return say('Nagre-reload pa si TaNga');
  if (--body.ammo <= 0) body.rl = Date.now() + 3000; // auto reload pag ubos, gaya ng player
  const dx = (me.x || 0) - body.x, dz = (me.z || 0) - body.z, d = Math.hypot(dx, dz) || 1;
  body.gun = true; // hinuhugot muna kung nakasukbit
  body.r = Math.atan2(dx, dz); body.rs = 0; tangaGoal = null; tangaWait = Date.now() + 1500;
  sendPlayers(JSON.stringify({ type: 'shot', from: { x: body.x, y: body.y, z: body.z }, to: { x: me.x || 0, y: me.y || 0, z: me.z || 0 } }));
  damage(me, false, dx / d, dz / d, body);
}
// Test bot na si TaNga: nasa server kaya kita ng lahat; si Marvin ang kumokontrol sa Mod Menu
const TANGA_ID = -1000;
// body = totoong lagay niya; ang nakikita ng players ay kopyang nahuhuli ayon sa ping
let body = null, tangaLead = null, tangaJump = 0, tangaWander = true, tangaPing = 0, tangaGoal = null, tangaWait = 0, tangaSent = 0, tangaPinged = 0, tangaMs = 60;
const tangaEmote = emote => setTimeout(() => body && sendPlayers(JSON.stringify({ type: 'emote', id: TANGA_ID, emote })), tangaMs);
function tangaCommand(boss, m) {
  const say = text => { for (const c of wss.clients) if (c.id === boss && c.readyState === 1) c.send(JSON.stringify({ type: 'event', text })); };
  const front = () => { const p = players.get(boss), a = p.r || 0; return { x: (p.x || 0) + Math.sin(a) * 2, y: p.y || 0, z: (p.z || 0) + Math.cos(a) * 2, r: a + Math.PI }; };
  if (m.do === 'toggle') {
    const was = players.has(TANGA_ID);
    tangaLead = tangaGoal = null; tangaJump = 0;
    if (was) { players.delete(TANGA_ID); body = null; }
    else if ([...players.values()].some(q => q.name.toLowerCase() === 'tanga')) return say('May gumagamit na ng pangalang TaNga');
    else {
      body = { id: TANGA_ID, name: 'TaNga', color: pickColor(), bot: true, s: false, c: false, rs: 0, ...front(), ...(war && { hp: 100, down: false }) };
      players.set(TANGA_ID, { ...body });
    }
    sendNames();
    return say(was ? 'Umalis si TaNga' : 'Sumali si TaNga');
  }
  if (!body) return say('I-on muna si TaNga');
  if (body.down) return say('Patay pa si TaNga, sandali lang');
  if (m.do === 'reload') {
    if (!body.gun) return say('Wala pang baril si TaNga. Pindutin ang Kuha ng baril.');
    if (body.rl || body.ammo === 10) return say(body.rl ? 'Nagre-reload na si TaNga' : 'Puno pa ang bala ni TaNga');
    body.gun = true; body.rl = Date.now() + 3000;
    return say('Nagre-reload si TaNga 🔄');
  }
  if (m.do === 'use') { // ilabas o isukbit sa likod; 2 = nakasukbit
    if (!body.gun) return say('Wala pang baril si TaNga. Pindutin ang Kuha ng baril.');
    body.gun = body.gun === 2 ? true : 2;
    if (body.gun === 2) body.rl = 0; // binitawan ang baril: kanselado ang reload
    return say(body.gun === 2 ? 'Isinukbit ni TaNga ang baril sa likod' : 'Hawak na ni TaNga ang baril');
  }
  if (m.do === 'gun') {
    if (body.buying) return say('Kumukuha pa si TaNga, sandali lang');
    if (body.gun) { body.gun = false; return say('Ibinalik ni TaNga ang baril'); }
    Object.assign(body, { buying: true, boughtAt: 0, rs: 0, c: false, y: 0 });
    tangaLead = tangaGoal = null; tangaJump = 0;
    return say('Pupunta si TaNga sa gun shop 🚶');
  }
  if (['come', 'follow', 'rest'].includes(m.do)) body.buying = false; // ibang utos: hindi na tutuloy sa gun shop
  if (m.do === 'shoot') return tangaShoot(boss, say);
  if (m.do === 'signal') {
    const c = [...wss.clients].find(x => x.id === boss), all = c?.rtts || [], ok = all.filter(v => v !== null);
    if (!ok.length) return say('Wala pang sukat. Subukan ulit pagkalipas ng ilang segundo.');
    return say(`Signal: ${c.rtt} ms (average ${Math.round(ok.reduce((a, b) => a + b) / ok.length)}, pinakamababa ${Math.min(...ok)}, pinakamataas ${Math.max(...ok)}), ${all.length - ok.length} sa ${all.length} ang na-late o nawala`);
  }
  if (m.do === 'come') { tangaLead = tangaGoal = null; tangaWait = Date.now() + 5000; Object.assign(body, front(), { rs: 0, c: false }); }
  else if (m.do === 'follow') { tangaLead = tangaLead ? null : boss; body.rs = 0; say(tangaLead ? 'Susunod si TaNga' : 'Huminto si TaNga'); }
  else if (m.do === 'wander') { tangaWander = !tangaWander; tangaGoal = null; say(tangaWander ? 'Kusang gagala si TaNga' : 'Steady lang si TaNga'); }
  else if (m.do === 'ping' && [0, 300, 1000].includes(m.v)) { tangaPing = m.v; tangaPinged = 0; say(m.v ? `Kunwaring lag ni TaNga: ${m.v} ms` : 'Wala nang kunwaring lag'); }
  else if (m.do === 'jump') { body.rs = 0; tangaJump ||= Date.now(); }
  else if (m.do === 'crouch') { body.rs = 0; body.c = !body.c; }
  else if (m.do === 'rest' && [0, 1, 2, 3].includes(m.v)) { tangaLead = tangaGoal = null; body.c = false; body.rs = m.v; }
  else if (m.do === 'emote' && (['hi', 'point', 'dance', 'lol'].includes(m.v) || (/^c:\d+$/.test(m.v) && customs.has(Number(m.v.slice(2)))))) {
    tangaWait = Date.now() + 4000; tangaGoal = null; tangaEmote(m.v);
  }
}
function tangaStep() {
  if (!body) return;
  if (![...players.values()].some(q => !q.bot)) { players.delete(TANGA_ID); body = null; return; }
  const now = Date.now(), lead = players.get(tangaLead);
  const walk = (x, z, near, step) => {
    const dx = x - body.x, dz = z - body.z, d = Math.hypot(dx, dz);
    if (d <= near + 0.01) return true; // may palugit: kung wala, puwedeng ma-stuck si TaNga sa tapat ng mesa
    const go = Math.min(d - near, step); body.x += dx / d * go; body.z += dz / d * go; body.r = Math.atan2(dx, dz);
  };
  if (body.down && body.gun) Object.assign(body, { ammo: 10, rl: 0 }); // puno ulit pag respawn
  else if (body.rl && now >= body.rl) Object.assign(body, { ammo: 10, rl: 0 });
  if (body.down) { tangaJump = body.y = 0; body.buying = false; }
  else if (body.buying) { // lakad sa harap ng Gun Table, turo, saka iaabot ang baril
    if (!body.boughtAt) {
      if (walk(-10, -2.6, 0.05, 0.25)) { body.r = Math.PI; body.boughtAt = now; tangaEmote('point'); }
    } else if (now - body.boughtAt > 1500) {
      Object.assign(body, { buying: false, gun: true, ammo: 10, rl: 0 }); tangaWait = now + 2000;
      sendPlayers(JSON.stringify({ type: 'event', text: 'May baril na si TaNga 🔫' }));
    }
  }
  else if (lead) { walk(lead.x, lead.z, 2, 0.33); body.y = lead.y || 0; }
  else if (tangaWander && !body.rs && now > tangaWait) {
    if (!tangaGoal) { tangaGoal = [Math.random() * 14 - 7, Math.random() * 9 - 2]; body.y = 0; }
    if (walk(...tangaGoal, 0.2, 0.22)) { // nakarating: tumigil sandali, minsan may ginagawa
      tangaGoal = null; tangaWait = now + 1000 + Math.random() * 3000;
      const pick = Math.random();
      if (pick < 0.3) tangaEmote(['hi', 'point', 'dance', 'lol'][Math.floor(Math.random() * 4)]);
      else if (pick < 0.45) tangaJump = now;
    }
  }
  if (tangaJump) {
    const k = (now - tangaJump) / 600;
    body.y = k < 1 ? 4.8 * k * (1 - k) : 0;
    if (k >= 1) tangaJump = 0;
  }
  if (now - tangaPinged > 2000) { tangaPinged = now; tangaMs = (tangaPing || 50) + Math.floor(Math.random() * (tangaPing ? tangaPing / 5 : 60)); }
  if (now - tangaSent >= (tangaPing || 0)) { tangaSent = now; players.set(TANGA_ID, { ...body, ...(noPing ? {} : { ping: tangaMs }) }); }
}

// Mga mensaheng Mod Menu lang ang nagpapadala
const MOD_ONLY = new Set(['night', 'mod', 'sticker', 'custom', 'customms', 'customdel', 'friend', 'relay', 'botscore', 'war', 'zone', 'tanga']);
function kick(ws, p) {
  ws.kicked = true; ws.relayToken = ws.modKey = '';
  ws.send(JSON.stringify({ type: 'kicked' }));
  leave(p.id);
  announce(`🚨 Na-kick si ${p.name}: sinubukang gamitin ang Mod Menu`);
  setTimeout(() => ws.close?.(), 100);
}
wss.on('connection', (ws, req) => {
  // local = mismong computer ng server (walang proxy sa gitna)
  ws.local = !!req && !req.headers['x-forwarded-for'] && ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress);
  const id = ws.id = nextId++;
  ws.on('error', () => {});
  ws.send(modsMessage()); // para alam agad kung naka-off ang ping
  let second = 0, count = 0;
  ws.on('message', data => {
    if (ws.kicked) return;
    // flood guard: hanggang 120 mensahe kada segundo (si Marvin exempted dahil sa bots)
    const now = Math.floor(Date.now() / 1000);
    if (now !== second) { second = now; count = 0; }
    if (++count > 120 && players.get(id)?.name.toLowerCase() !== 'marvin') return;
    if (data.length > 16384 && players.get(id)?.name.toLowerCase() !== 'marvin') return;
    let m;
    // tanggalin ang toString/valueOf: kung wala ito, isang pekeng mensahe lang ang magpapabagsak sa server
    try { m = JSON.parse(data, (k, v) => k === 'toString' || k === 'valueOf' ? undefined : v); } catch { return; }
    if (m?.type === 'ping' && !noPing && Number.isFinite(m.t)) return ws.send(JSON.stringify({ type: 'pong', t: m.t }));
    if (m?.type === 'probe') {
      if (ws.probe && m.t === ws.probe) { ws.probe = 0; ws.rtt = Date.now() - m.t; ws.rtts = [...(ws.rtts || []), ws.rtt].slice(-10); }
      return;
    }
    if (m?.type === 'join' && !players.has(id)) {
      const name = String(m.name ?? '').replace(/\s+/g, ' ').trim().slice(0, 16);
      if (!name) return;
      const taken = [...players.values()].some(q => q.name.toLowerCase() === name.toLowerCase());
      if (taken) return ws.send(JSON.stringify({ type: 'denied', name }));
      players.set(id, { id, name, color: pickColor(), x: 0, y: 0, z: 0, r: 0, ...(war && { hp: 100, down: false }) });
      ws.send(JSON.stringify({ type: 'joined', name }));
      // offline (sa browser tumatakbo) ay walang Mod Menu: nasa totoong server lang ang code
      if (!globalThis.document && name.toLowerCase() === 'marvin')
        ws.send(JSON.stringify({ type: 'modcode', path: `/mod/${ws.modKey = crypto.randomUUID()}/` }));
      ws.lastState = null;
      ws.send(videoMessage());
      ws.send(doorMessage());
      ws.send(obbyMessage());
      ws.send(botScoreMessage()); ws.send(warMessage());
      ws.send(zonesMessage());
      ws.send(basketMessage());
      ws.send(JSON.stringify({ type: 'planks', list: [...planks.values()] }));
      ws.send(skyMessage());
      ws.send(modsMessage());
      ws.send(stickerMessage());
      for (const item of customs.values()) ws.send(JSON.stringify({ type: 'custom', item }));
      sendNames();
      announce(`${name} sumali sa laro`, id);
      return;
    }
    const p = players.get(id);
    // Anti-hack: utos ng Mod Menu mula sa hindi si Marvin = kick
    if (p && p.name.toLowerCase() !== 'marvin' && MOD_ONLY.has(m?.type)) return kick(ws, p);
    if (p && m?.type === 'night' && p.name.toLowerCase() === 'marvin') {
      if (Date.now() - (ws.lastNight || 0) < 1000) return;
      ws.lastNight = Date.now();
      // Pwede pa ring pabilisin ni Marvin: lalaktaw sa simula ng pagabi o pag-umaga
      const t = skyTime(), toNight = !(t >= DUSK && t < DAWN);
      frozenAt = null; // pag pinalitan ang oras, patay na ang Always day
      setTime(toNight ? DUSK : DAWN);
      const text = toNight ? 'Pinalitan ni Marvin ang oras: GUMAGABI na! 🌙' : 'Pinalitan ni Marvin ang oras: UMUUMAGA na! ☀️';
      for (const c of wss.clients) {
        if (c.readyState !== 1 || !players.has(c.id)) continue;
        c.send(skyMessage());
        c.send(JSON.stringify({ type: 'chat', name: '📢 Anunsyo', text, color: '#ffc93c' }));
        c.send(JSON.stringify({ type: 'event', text }));
      }
      return;
    }
    if (p && m?.type === 'mod' && p.name.toLowerCase() === 'marvin') {
      if (Date.now() - (ws.lastMod || 0) < 500) return;
      let text;
      if (m.key === 'far') {
        farSound = !farSound;
        sendPlayers(modsMessage());
        text = farSound ? 'Rinig na ang music kahit malayo 📻' : 'Hihina na ulit ang music pag malayo 🔉';
      } else if (m.key === 'freeze') {
        // on = laging umaga, off = balik sa kusang pag-ikot ng araw at gabi
        if (frozenAt === null) frozenAt = 5;
        else { skyStart = Date.now() - frozenAt * 1000; frozenAt = null; }
        sendPlayers(skyMessage());
        text = frozenAt === null ? 'Umiikot na ulit ang araw at gabi ▶️' : 'Laging umaga na ☀️';
      } else if (m.key === 'noping') {
        noPing = !noPing;
        if (noPing) for (const q of players.values()) delete q.ping;
        for (const c of wss.clients) if (c.readyState === 1) c.send(modsMessage());
        text = noPing ? 'Naka-off na ang ping 📵' : 'Naka-on na ulit ang ping 📶';
      } else return;
      ws.lastMod = Date.now();
      return sendPlayers(JSON.stringify({ type: 'event', text }));
    }
    if (p && m?.type === 'sticker' && p.name.toLowerCase() === 'marvin') {
      if (m.data !== '' && !validSticker(m.data)) return ws.send(JSON.stringify({ type: 'event', text: 'Hindi tinanggap ang sticker. WebP lang, hanggang 1 MB.' }));
      if (Date.now() - (ws.lastSticker || 0) < 2000) return ws.send(JSON.stringify({ type: 'event', text: 'Sandali lang, subukan ulit.' }));
      ws.lastSticker = Date.now(); sticker = m.data; keepSticker(sticker);
      sendPlayers(stickerMessage());
      return sendPlayers(JSON.stringify({ type: 'event', text: sticker ? 'May bagong sticker sa Emote! 🎉' : 'Tinanggal ang sticker' }));
    }
    if (p && ['custom', 'customms', 'customdel'].includes(m?.type) && p.name.toLowerCase() === 'marvin') {
      const say = text => ws.send(JSON.stringify({ type: 'event', text }));
      let out;
      if (m.type === 'custom') {
        if (customs.size >= 6) return say('Puno na: 6 na costume emote lang. Magtanggal muna.');
        if (!validCustom(m)) return say('Hindi tinanggap. Tingnan ang uri at laki ng file.');
        const cid = Math.max(0, ...customs.keys()) + 1;
        const item = { cid, name: String(m.name).slice(0, 16), img: m.img, snd: m.snd, ms: clampMs(m.ms) };
        for (const [a, z] of [['vs', 've'], ['ss', 'se']])
          if (m[a] >= 0 && m[z] > m[a] && m[z] <= 600000) Object.assign(item, { [a]: Math.round(m[a]), [z]: Math.round(m[z]) });
        customs.set(cid, item);
        out = { type: 'custom', item };
        say('Naidagdag na sa emotan! 🎉');
      } else {
        const item = customs.get(m.cid);
        if (!item) return;
        if (m.type === 'customms') { item.ms = clampMs(m.ms); out = { type: 'custom', item }; }
        else { customs.delete(m.cid); out = { type: 'customdel', cid: m.cid }; }
      }
      keepCustoms();
      return sendPlayers(JSON.stringify(out));
    }
    if (p && m?.type === 'friend' && p.name.toLowerCase() === 'marvin') return friendMessage(id, m);
    if (p && m?.type === 'hit') return hitMessage(m, id, ws);
    if (p && m?.type === 'relay' && p.name.toLowerCase() === 'marvin') {
      const reply = (token, text, ask) => ws.send(JSON.stringify({ type: 'relay', token, text, ask }));
      if (!m.on) { ws.relayToken = ''; return reply('', 'Relay OFF: direkta na ulit sa YouTube'); }
      if (!ws.local) { // sa parehong computer: walang password. Sa iba: password na itinakda sa laro
        const key = typeof m.key === 'string' ? m.key : '';
        if (!key) return reply('', '', relayKey ? 'I-type ang relay password:' : 'Gumawa ng bagong relay password (6 letra pataas):');
        if (Date.now() - (ws.lastRelay || 0) < 3000) return reply('', 'Sandali lang, subukan ulit.');
        ws.lastRelay = Date.now();
        if (!relayKey && key.length < 6) return reply('', 'Masyadong maikli ang password');
        relayKey ||= key; // ang unang itinakda ang mananatili hanggang mag-restart ang server
        if (key !== relayKey) return reply('', 'Mali ang relay password');
      }
      for (const c of wss.clients) c.relayToken = ''; // isa lang sa isang pagkakataon
      ws.relayToken = crypto.randomUUID();
      return reply(ws.relayToken, 'Relay ON (experimental), ikaw lang');
    }
    if (p && m?.type === 'botscore' && typeof m.on === 'boolean' && p.name.toLowerCase() === 'marvin') {
      botScore = m.on;
      return sendPlayers(botScoreMessage());
    }
    if (p && m?.type === 'botkill') {
      if (war && botScore && !p.down && Date.now() - (ws.lastBotKill || 0) >= 200) { ws.lastBotKill = Date.now(); p.k = (p.k || 0) + 1; }
      return;
    }
    if (p && m?.type === 'war' && typeof m.on === 'boolean' && p.name.toLowerCase() === 'marvin') {
      if (m.on === war) return;
      setWar(m.on);
      return sendPlayers(JSON.stringify({ type: 'event', text: war ? "⚔️ IT'S TIME! Puwede nang magbarilan" : "🕊️ Tapos na ang It's time" }));
    }
    if (p && m?.type === 'zone' && ZONES.includes(m.key) && typeof m.on === 'boolean' && p.name.toLowerCase() === 'marvin') {
      if (m.on) zonesOff.delete(m.key); else zonesOff.add(m.key);
      return sendPlayers(zonesMessage());
    }
    if (p && m?.type === 'obby' && typeof m.on === 'boolean') {
      if (m.on === obby || Date.now() - (ws.lastObby || 0) < 1000 || distance(p, OBBY_SWITCH) > 4) return;
      ws.lastObby = Date.now(); obby = m.on;
      sendPlayers(obbyMessage());
      return sendPlayers(JSON.stringify({ type: 'event', text: `${obby ? '🟢 Naka-ON' : '🔴 Naka-OFF'} na ang Obby Challenge (${p.name})` }));
    }
    if (p && m?.type === 'door' && typeof m.open === 'boolean') {
      if (Date.now() - (ws.lastDoor || 0) < 300 || distance(p, DOOR) > 4) return;
      ws.lastDoor = Date.now(); doorForce = m.open;
      return sendPlayers(doorMessage());
    }
    if (p && m?.type === 'place' && [m.x, m.y, m.z].every(Number.isFinite)) {
      const plank = { id: nextPlank, x: m.x, y: m.y, z: m.z };
      if (Date.now() - (ws.lastPlank || 0) < 150 || distance(p, plank) > 12 ||
          Math.abs(plank.x) > 40 || Math.abs(plank.z) > 40 || plank.y < -1 || plank.y > 15 ||
          [...planks.values()].some(o => planksClash(o, plank))) return;
      if (planks.size >= MAX_PLANKS)
        return ws.send(JSON.stringify({ type: 'event', text: 'Puno na ang plank. Magbura muna.' }));
      ws.lastPlank = Date.now(); planks.set(nextPlank++, plank);
      return sendPlayers(JSON.stringify({ type: 'plank', plank, by: p.id }));
    }
    if (p && m?.type === 'remove') {
      const plank = planks.get(m.id);
      if (!plank || distance(p, plank) > 15) return;
      planks.delete(m.id);
      return sendPlayers(JSON.stringify({ type: 'unplank', id: m.id }));
    }
    if (p && m?.type === 'basket') {
      if (m.action === 'take' && basket.holder === null && distance(p, basket) < 3.5)
        Object.assign(basket, { holder: id, held: true });
      else if (m.action === 'hold' && basket.holder === id) basket.held = !basket.held;
      else if (m.action === 'drop' && basket.holder === id && [m.x, m.y, m.z].every(Number.isFinite) && distance(p, m) < 3.5)
        Object.assign(basket, { holder: null, held: false, x: m.x, y: m.y, z: m.z });
      else return;
      return sendPlayers(basketMessage());
    }
    if (p && m?.type === 'video') {
      const reply = (ok, text) => ws.send(JSON.stringify({ type: 'linked', ok, text }));
      if (Date.now() - (ws.lastVideo || 0) < 1000) return reply(false, 'Sandali lang, subukan ulit.');
      ws.lastVideo = Date.now();
      if (m.action === 'seek') {
        if (video.live || !Number.isFinite(m.at) || m.at < 0 || m.at > 36000) return;
        position = m.at; since = Date.now(); video.seek++;
        return sendPlayers(videoMessage());
      }
      if (m.action === 'set') {
        const src = embedLink(String(m.url).slice(0, 500));
        if (!src) return reply(false, 'Hindi mabasa ang link. YouTube video o Streamable lang.');
        Object.assign(video, { src, playing: true, off: false, live: /youtube\.com\/live\//i.test(String(m.url)) });
        position = 0; since = Date.now();
        video.title = String(m.title ?? '').trim().slice(0, 100) || (src.includes('youtube') ? 'YouTube video' : 'Streamable video');
        findTitle(src);
        reply(true, 'Naka-play na!');
      } else if (m.action === 'off') { // balik sa dating itsura ang screen
        position = elapsed(); since = Date.now();
        Object.assign(video, { playing: false, off: true });
      } else {
        position = elapsed(); since = Date.now();
        video.off = false;
        video.playing = !video.playing;
      }
      for (const c of wss.clients) if (c.readyState === 1 && players.has(c.id)) c.send(videoMessage());
      announce(`${p.name} ${video.off ? 'pinatay ang TV' : video.playing ? 'nag-play ng video' : 'pinatigil ang video'}`, id);
      return;
    }
    if (p && m?.type === 'finish' && Number.isFinite(m.time) && m.time > 2) {
      if (Date.now() - (ws.lastFinish || 0) < 3000) return;
      ws.lastFinish = Date.now();
      return announce(`${p.name} natapos ang obby sa ${m.time.toFixed(1)}s 🏆`, id);
    }
    // Ping ng bawat player, kasama sa state para makita ng iba
    if (p && m?.type === 'myping' && !noPing && Number.isFinite(m.ms)) return void (p.ping = Math.min(9999, Math.max(0, Math.round(m.ms))));
    if (p && m?.type === 'leave') return leave(id);
    if (p && m?.type === 'tanga' && p.name.toLowerCase() === 'marvin') return tangaCommand(id, m);
    if (p && m?.type === 'emote' && (['hi', 'point', 'dance', 'lol', 'sticker'].includes(m.emote) || (/^c:\d+$/.test(m.emote) && customs.has(Number(m.emote.slice(2)))))) {
      if (m.emote === 'sticker' && !sticker) return;
      if (Date.now() - (ws.lastEmote || 0) < 1000) return;
      ws.lastEmote = Date.now();
      const out = JSON.stringify({ type: 'emote', id, emote: m.emote });
      sendOthers(id, out); // ang nag-emote ay nag-play na sa sarili niya
      return;
    }
    // Voice chat setup messages are passed from one player to another
    if (p && m?.type === 'rtc' && m.data && players.has(m.to)) {
      for (const c of wss.clients)
        if (c.id === m.to && c.readyState === 1) c.send(JSON.stringify({ type: 'rtc', from: id, data: m.data }));
      return;
    }
    if (p && m?.type === 'chat') {
      const text = String(m.text).trim().slice(0, 100);
      if (!text || Date.now() - (ws.lastChat || 0) < 500) return;
      ws.lastChat = Date.now();
      // /morning /day /afternoon /night: ililipat ang oras (si Marvin lang)
      const times = { '/morning': [5, 'UMAGA na! 🌅'], '/day': [75, 'TANGHALI na! ☀️'], '/afternoon': [140, 'HAPON na! 🌇'], '/night': [230, 'GABI na! 🌙'] };
      const command = text.toLowerCase();
      if (Object.hasOwn(times, command)) {
        if (p.name.toLowerCase() !== 'marvin')
          return ws.send(JSON.stringify({ type: 'event', text: 'Si Marvin lang ang pwedeng magpalit ng oras.' }));
        const [at, label] = times[command];
        setTime(at);
        sendPlayers(skyMessage());
        return sendPlayers(JSON.stringify({ type: 'event', text: `Pinalitan ni Marvin ang oras: ${label}` }));
      }
      const out = JSON.stringify({ type: 'chat', id, name: p.name, color: p.color, text });
      for (const c of wss.clients) if (c.readyState === 1 && players.has(c.id)) c.send(out);
    }
    if (p && m?.type === 'move' && [m.x, m.y, m.z, m.r].every(Number.isFinite))
      Object.assign(p, { x: m.x, y: m.y, z: m.z, r: m.r, s: m.s === true, c: m.c === true, pr: m.pr === true, f: m.f === true, sl: m.sl === true, tk: m.tk === true, rs: [1, 2, 3].includes(m.rs) ? m.rs : 0, ut: m.ut === true, pl: m.pl === true, gun: [1, 2, 3, 4].includes(m.gun) ? m.gun : 0 });
    if (p && m?.type === 'shot' && !p.down && ['x', 'y', 'z'].every(k => Number.isFinite(m.to?.[k])) && Date.now() - (ws.lastTracer || 0) >= 70) {
      ws.lastTracer = Date.now();
      const out = JSON.stringify({ type: 'shot', exact: true, from: { x: p.x || 0, y: p.y || 0, z: p.z || 0 }, to: { x: m.to.x, y: m.to.y, z: m.to.z } });
      for (const c of wss.clients) if (c.readyState === 1 && c.id !== id && players.has(c.id)) c.send(out);
    }
  });
  ws.alive = true;
  ws.on('pong', () => ws.alive = true);
  ws.send(namesMessage());
  ws.on('close', () => leave(id));
});
function leave(id) {
  const gone = players.get(id);
  if (!gone) return;
  for (const c of wss.clients) if (c.id === id) c.modKey = '';
  players.delete(id);
  removePals(id);
  // Kapag umalis ang may dala, maiiwan ang basket kung nasaan siya
  if (basket.holder === id) {
    Object.assign(basket, { holder: null, held: false }, gone.y > -1.5 ? { x: gone.x, y: gone.y, z: gone.z } : BASKET_HOME);
    sendPlayers(basketMessage());
  }
  if (![...players.values()].some(q => !q.bot)) war = false;
  if (!players.size) { obby = false; doorForce = null; Object.assign(basket, BASKET_HOME); }
  if (!players.size) { position = elapsed(); video.playing = false; }
  sendNames();
  announce(`${gone.name} umalis`, id);
}
const namesMessage = () => JSON.stringify({ type: 'names', names: [...players.values()].map(p => p.name) });
function sendNames() {
  const out = namesMessage();
  for (const c of wss.clients) if (c.readyState === 1) c.send(out);
}
function announce(text, except) {
  const out = JSON.stringify({ type: 'event', text });
  for (const c of wss.clients) if (c.readyState === 1 && c.id !== except && players.has(c.id)) c.send(out);
}
// Drop dead connections (closed phones) so their names become free again
setInterval(() => {
  for (const c of wss.clients) {
    if (!c.alive) { c.terminate(); continue; }
    c.alive = false; c.ping();
  }
}, 10000);
setInterval(() => {
  if (!body || noPing) return;
  for (const c of wss.clients) {
    if (c.readyState !== 1 || !players.has(c.id)) continue;
    if (c.probe) c.rtts = [...(c.rtts || []), null].slice(-10); // walang sagot sa loob ng 2 segundo
    c.send(JSON.stringify({ type: 'probe', t: c.probe = Date.now() }));
  }
}, 2000);
setInterval(() => {
  tangaStep();
  warStep();
  const list = [...players.values()];
  if (doorForce !== null && !list.some(p => distance(p, DOOR) < 3.4)) { doorForce = null; sendPlayers(doorMessage()); }
  const round = (k, v) => typeof v === 'number' ? Math.round(v * 100) / 100 : v, now = Date.now();
  for (const c of wss.clients) {
    if (c.readyState !== 1) continue;
    const out = JSON.stringify({ type: 'state', you: c.id, players: list.filter(q => q.owner !== c.id).map(q => q.id === TANGA_ID && !noPing ? { ...q, ping: c.rtt } : q) }, round);
    // magpadala lang pag may nagbago; kada 1 segundo kahit wala
    if (out === c.lastState && now - c.sentAt < 1000) continue;
    c.lastState = out; c.sentAt = now; c.send(out);
  }
}, 66);

// I-save ang sticker sa file para hindi mawala pag ni-restart ang server
const stickerFile = path.join(root, 'sticker.txt');
readFile(stickerFile, 'utf8').then(d => { if (!sticker && validSticker(d)) sticker = d; }).catch(() => {});
keepSticker = d => writeFile(stickerFile, d).catch(error => console.log('Sticker:', error.message));

const customFile = path.join(root, 'customs.json');
readFile(customFile, 'utf8').then(loadCustoms).catch(() => {});
keepCustoms = () => writeFile(customFile, JSON.stringify([...customs.values()])).catch(error => console.log('Custom emote:', error.message));

server.listen(PORT, '0.0.0.0', () => {
  console.log(`On this computer: http://localhost:${PORT}`);
  if (process.env.RENDER) return;
  try {
    for (const n of Object.values(os.networkInterfaces()).flat())
      if (n.family === 'IPv4' && !n.internal) console.log(`Other phones (same Wi-Fi): http://${n.address}:${PORT}`);
  } catch { console.log('Check your Wi-Fi settings for this phone\'s IP address.'); }
});
