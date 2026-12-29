// Mod Menu ni Marvin. Nasa server lang ito: ipinapadala lang sa pumasok bilang Marvin.
import * as THREE from '/three.js';
import { createDirector } from './director.js';
import { createBots } from './bots.js';
import { createCostumeEditor } from './costume.js';

export async function install(game) {
  const { send, post, tap, toast, setSwitch, openPanel, bounce, customs, player, pos, others, blocks, scene, zoneOff, zoneKeys } = game;
  const css = await fetch(new URL('mod.css', import.meta.url));
  if (!css.ok) throw new Error('mod.css ' + css.status);
  document.head.append(Object.assign(document.createElement('style'), { textContent: await css.text() }));

  // ----- Maliliit na gamit -----
  const button = (label, cls = '') => Object.assign(document.createElement('button'), { type: 'button', textContent: label, className: cls });
  const debugSwitch = (label, on = false) => {
    const b = button(label, 'switch');
    b.setAttribute('role', 'switch'); b.setAttribute('aria-checked', String(on));
    return b;
  };
  const sync = (b, on) => { if (b.getAttribute('aria-checked') !== String(!!on)) setSwitch(b, on); };
  const cooldown = (buttons, ms) => {
    for (const b of buttons) b.disabled = true;
    setTimeout(() => { for (const b of buttons) b.disabled = false; }, ms);
  };
  // Ang huling pinindot o binuksang menu ang nasa harap
  const stack = [];
  function toFront(menu) {
    const i = stack.indexOf(menu);
    if (i >= 0) stack.splice(i, 1);
    stack.push(menu);
    stack.forEach((m, n) => m.style.zIndex = 6 + n);
  }
  // Hawakan para mahila ang menu; naaalala ang puwesto sa device
  function draggable(menu, title, key, bar) { // bar = sariling hawakan (kung meron na)
    menu.dataset.scroll = ''; // sa loob nito, pag-angat ng daliri ang pindot (tingnan ang tap)
    if (!bar) { bar = document.createElement('span'); menu.prepend(bar); }
    bar.className = 'grab'; bar.textContent = title;
    let at = null, hold = null;
    try { const v = JSON.parse(localStorage.getItem(key)); if (Number.isFinite(v?.x) && Number.isFinite(v?.y)) at = v; } catch {}
    // Laki ng menu: hinihila sa ⤡ sa baba, naaalala sa device
    let size = null, pull = null;
    try { const v = JSON.parse(localStorage.getItem(key + 'Size')); if (Number.isFinite(v?.w) && Number.isFinite(v?.h)) size = v; } catch {}
    const grip = document.createElement('span');
    grip.className = 'resize'; grip.textContent = '⤡'; grip.title = 'Hilahin para lakihan o liitan (i-double tap para ibalik)';
    menu.append(grip);
    const fit = () => {
      if (!size || menu.hidden || !menu.offsetWidth) return;
      const w = THREE.MathUtils.clamp(size.w, 170, innerWidth - menu.offsetLeft - 8);
      const h = THREE.MathUtils.clamp(size.h, 120, innerHeight - menu.offsetTop - 8);
      menu.classList.add('sized');
      Object.assign(menu.style, { boxSizing: 'border-box', width: `${w}px`, minWidth: '0', maxWidth: 'none', height: `${h}px`, maxHeight: `${h}px` });
    };
    const place = () => {
      if (menu.hidden || !menu.offsetWidth) return;
      if (!at) return fit();
      // tanggalin muna ang lumang maxHeight para tunay na taas ang masukat (kung hindi, paliit nang paliit)
      const scrolled = menu.scrollTop;
      menu.style.maxHeight = '';
      const x = THREE.MathUtils.clamp(at.x, 0, Math.max(0, innerWidth - menu.offsetWidth));
      const y = THREE.MathUtils.clamp(at.y, 0, Math.max(0, innerHeight - Math.min(menu.offsetHeight, 160)));
      Object.assign(menu.style, { left: `${x}px`, top: `${y}px`, right: 'auto', ...(!['director', 'modMenu'].includes(menu.id) && !menu.classList.contains('toolPanel') && { width: 'max-content' }), maxWidth: 'calc(100vw - 16px)', maxHeight: `${innerHeight - y - 8}px` });
      fit();
      menu.scrollTop = scrolled;
    };
    bar.addEventListener('pointerdown', e => {
      e.preventDefault();
      hold = { id: e.pointerId, x: e.clientX - menu.offsetLeft, y: e.clientY - menu.offsetTop };
      bar.setPointerCapture(e.pointerId);
    });
    bar.addEventListener('pointermove', e => {
      if (hold?.id !== e.pointerId) return;
      at = { x: e.clientX - hold.x, y: e.clientY - hold.y };
      place();
    });
    for (const type of ['pointerup', 'pointercancel']) bar.addEventListener(type, () => {
      hold = null;
      try { if (at) localStorage.setItem(key, JSON.stringify({ x: menu.offsetLeft, y: menu.offsetTop })); } catch {}
    });
    grip.addEventListener('pointerdown', e => {
      e.preventDefault();
      at = { x: menu.offsetLeft, y: menu.offsetTop }; // pirmi ang kaliwang taas habang nag-a-adjust
      pull = { id: e.pointerId, x: e.clientX, y: e.clientY, w: menu.offsetWidth, h: menu.offsetHeight };
      grip.setPointerCapture(e.pointerId);
    });
    grip.addEventListener('pointermove', e => {
      if (pull?.id !== e.pointerId) return;
      size = { w: pull.w + e.clientX - pull.x, h: pull.h + e.clientY - pull.y };
      place();
    });
    for (const type of ['pointerup', 'pointercancel']) grip.addEventListener(type, () => {
      if (!pull) return;
      pull = null;
      if (!size) return;
      size = { w: menu.offsetWidth, h: menu.offsetHeight };
      try { localStorage.setItem(key + 'Size', JSON.stringify(size)); localStorage.setItem(key, JSON.stringify(at)); } catch {}
    });
    grip.addEventListener('dblclick', () => {
      size = null;
      menu.classList.remove('sized');
      for (const p of ['boxSizing', 'width', 'minWidth', 'maxWidth', 'height', 'maxHeight']) menu.style[p] = '';
      try { localStorage.removeItem(key + 'Size'); } catch {}
      place();
    });
    menu.addEventListener('pointerdown', () => toFront(menu), true);
    let shown = false;
    new ResizeObserver(() => { // pati pag binuksan o lumaki ang menu
      if (!shown && menu.offsetWidth) toFront(menu);
      shown = !!menu.offsetWidth;
      requestAnimationFrame(place);
    }).observe(menu);
    addEventListener('resize', place);
  }

  // ----- Camera menu -----
  let camOpen = false;
  const camBtn = debugSwitch('📷 Camera');
  const camMenu = document.createElement('div'), camShow = button('');
  camMenu.id = 'camMenu'; camShow.id = 'camShow';
  camShow.setAttribute('aria-label', 'Ibalik ang UI'); camShow.dataset.keep = '';
  camMenu.hidden = camShow.hidden = true;
  const [stopCamBtn, specterBtn, camFreezeBtn, hideBtn, camOffBtn] = ['⏸ Stop camera: Off', '👻 Specter', '❄️ Freeze', '🙈 Hide UI', '✕'].map(label => {
    const b = button(label); camMenu.append(b); return b;
  });
  camOffBtn.setAttribute('aria-label', 'Isara ang camera');
  camOffBtn.className = 'close';
  function hideUI(on) {
    if (on) { // ang pambalik ay nasa mismong dating puwesto ng camera menu
      const r = camMenu.getBoundingClientRect();
      Object.assign(camShow.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` });
      toast('Pindutin ang dating puwesto ng camera menu para ibalik ang UI');
    }
    camShow.hidden = !on;
    document.body.classList.toggle('nohud', on);
  }
  const setCamOpen = on => { camOpen = on; if (!on) { game.setCamLock(false); hideUI(false); } };
  camBtn.classList.add('opens');
  tap(camBtn, () => { bounce(camBtn, 0); setCamOpen(!camOpen); }); // nananatiling bukas ang mod menu
  tap(stopCamBtn, () => { bounce(stopCamBtn, 0); game.setCamLock(!game.camLock); });
  tap(specterBtn, () => { bounce(specterBtn, 0); game.toggleSpecter(); });
  tap(camFreezeBtn, () => { bounce(camFreezeBtn, 0); if (!game.camLock) game.setCamLock(true); game.camLock.freeze = !game.camLock.freeze; game.releaseCam(); });
  tap(hideBtn, () => hideUI(true));
  tap(camOffBtn, () => setCamOpen(false));
  tap(camShow, () => hideUI(false));
  document.body.append(camMenu, camShow);

  // ----- World at Debug na mga button -----
  const modBtn = button('🛠️'), modMenu = document.createElement('div');
  modBtn.id = 'modBtn'; modMenu.id = 'modMenu'; modMenu.hidden = modBtn.hidden = true;
  modBtn.setAttribute('aria-label', 'Mod menu');
  const nightBtn = button('🕒 Oras', 'action');
  const freezeBtn = debugSwitch('☀️ Laging araw'), farBtn = debugSwitch('📻 Rinig kahit malayo'), botBtn = debugSwitch('🤖 Bot (BaLiw)');
  const pingTagBtn = debugSwitch('🏷️ Ping sa pangalan'), noPingBtn = debugSwitch('📶 Ping', true);
  const warBtn = debugSwitch("⚔️ It's time"), botScoreBtn = debugSwitch('🎯 Target bot sa score');
  const gunBtn = debugSwitch('🔫 Gun table', true), tvDarkBtn = debugSwitch('📺 TV', true);
  const xrayBtn = debugSwitch('🩻 X-ray'), heatBtn = debugSwitch('📊 Triangle view');
  const relayBtn = debugSwitch('🔁 Server relay (YouTube)');
  const expLabel = document.createElement('strong'); expLabel.textContent = '🧪 Experimental';
  const zoneLabels = { tree: '🌳 Tree', picnic: '🧺 Picnic', pool: '🏊 Pool', house: '🏠 House', lamp: '💡 Lamp', path: '🛤️ Daan' };
  const zoneButtons = zoneKeys.map(key => {
    const b = debugSwitch(zoneLabels[key], true);
    tap(b, () => send({ type: 'zone', key, on: zoneOff.has(key) }));
    return b;
  });
  // X-ray = lumalabo ang mga pader, puno at gamit para makita ang mga player sa likod. Dito lang sa device mo.
  let xray = false, xrayTimer = 0;
  const xraySaved = new Map(), { panelMesh } = game;
  function xraySweep() {
    const skip = new Set(blocks.map(b => b.mesh)), bodies = new Set(); // solid pa rin ang lupa at mga player
    for (const body of [player, ...[...others.values()].map(o => o.body)]) body?.traverse(o => { skip.add(o); for (const m of [o.userData.solid || o.material || []].flat()) bodies.add(m); });
    scene.traverse(o => {
      if (!o.isMesh || skip.has(o) || o === panelMesh) return;
      for (const m of [o.userData.solid || o.material].flat()) {
        if (m.isShaderMaterial || bodies.has(m) || xraySaved.has(m)) continue;
        xraySaved.set(m, { transparent: m.transparent, opacity: m.opacity, depthWrite: m.depthWrite, alphaTest: m.alphaTest });
        Object.assign(m, { transparent: true, opacity: m.opacity * 0.22, depthWrite: false, alphaTest: m.alphaTest * 0.22 });
        m.needsUpdate = true;
      }
    });
  }
  function setXray(on) {
    xray = on;
    clearInterval(xrayTimer);
    if (on) { xraySweep(); xrayTimer = setInterval(xraySweep, 1000); }
    else {
      for (const [mat, saved] of xraySaved) { Object.assign(mat, saved); mat.needsUpdate = true; }
      xraySaved.clear();
    }
  }
  tap(xrayBtn, () => { if (game.heat) game.setHeat(false); setXray(!xray); });
  tap(heatBtn, () => { if (xray) setXray(false); game.setHeat(!game.heat); });
  tap(tvDarkBtn, () => game.toggleTv());
  tap(gunBtn, () => game.setGunTable(!game.gunTableOn));
  tap(pingTagBtn, () => game.togglePingTags());
  tap(botScoreBtn, () => send({ type: 'botscore', on: !game.botScore }));
  tap(warBtn, () => send({ type: 'war', on: !game.war }));
  // Experimental: YouTube -> server -> ikaw lang
  tap(relayBtn, () => {
    if (game.relayOn) return send({ type: 'relay', on: false });
    if (!confirm('⚠️ EXPERIMENTAL\n\nAng server mo ang kukuha ng YouTube video at magpapasa sa iyo.\n• Labag ito sa Terms of Service ng YouTube\n• Puwedeng ma-block ang IP ng server mo\n• Malakas sa bandwidth, mga 360p lang, walang live\n• Puwedeng biglang hindi gumana\n\nI-ON pa rin?')) return;
    send({ type: 'relay', on: true });
  });
  for (const [b, key] of [[freezeBtn, 'freeze'], [farBtn, 'far'], [noPingBtn, 'noping'], [botBtn, 'bot']])
    tap(b, () => {
      bounce(b, 0); send({ type: 'mod', key });
      if (key !== 'bot') cooldown([freezeBtn, farBtn, noPingBtn], 550); // iisang 0.5s na hintay sa server
    });
  tap(nightBtn, () => { bounce(nightBtn, 0); send({ type: 'night' }); cooldown([nightBtn], 1050); });

  // ----- Mod Menu: ulo (hawakan, isara, tabs) at isang pahina bawat tab -----
  const modHead = document.createElement('div'), modTitle = document.createElement('span'), modClose = button('✕', 'close'), modTabs = document.createElement('div');
  modHead.className = 'modhead'; modTabs.className = 'tabs';
  modClose.setAttribute('aria-label', 'Isara ang Mod Menu');
  modHead.append(modTitle, modClose, modTabs);
  modMenu.append(modHead);
  const panes = {};
  for (const [key, label, buttons] of [
    ['tools', 'Tools', [camBtn]],
    ['world', 'World', [nightBtn, freezeBtn, farBtn, pingTagBtn, noPingBtn]],
    ['debug', 'Debug', [warBtn, botScoreBtn, gunBtn, tvDarkBtn, xrayBtn, heatBtn, ...zoneButtons, botBtn, expLabel, relayBtn]],
  ]) {
    const tab = button(label), pane = panes[key] = document.createElement('div');
    tab.dataset.for = key;
    pane.className = 'pane'; pane.dataset.modPane = key; pane.append(...buttons);
    modTabs.append(tab); modMenu.append(pane);
    tap(tab, () => showTab(key));
  }
  function showTab(key) {
    for (const [k, pane] of Object.entries(panes)) pane.hidden = k !== key;
    for (const tab of modTabs.children) tab.setAttribute('aria-pressed', String(tab.dataset.for === key));
  }
  showTab('tools');
  tap(modClose, () => modMenu.hidden = true);
  draggable(modMenu, 'Mod Menu', 'modMenuAt', modTitle);
  draggable(camMenu, 'Camera', 'camMenuAt');
  document.body.append(modBtn, modMenu);
  tap(modBtn, () => { bounce(modBtn, 360); modMenu.hidden = !modMenu.hidden; if (!modMenu.hidden) openPanel(null); });
  addEventListener('keydown', e => { if (e.code === 'Escape') { hideUI(false); modMenu.hidden = true; } });

  // ----- Mga bot na pinapagalaw ng browser mo (BaLiw at "friend on") -----
  const bots = createBots({
    others, planks: game.planks, toast, emote: game.playEmote, send: post,
    colors: ['#1e88e5', '#e53935', '#43a047', '#8e24aa', '#fb8c00', '#00acc1', '#d81b60', '#fdd835', '#3949ab', '#6d4c41', '#00897b', '#212121'],
    myColor: () => game.myColor,
    add: p => { game.addOther(p); game.updatePingTags(); },
    remove(id) {
      const o = others.get(id);
      if (!o) return;
      scene.remove(o.body); others.delete(id);
    },
    chat(id, name, color, text) { game.chatBubble(id, text); game.addChat(name, text, color); },
  });

  // ----- Costume emote at AI Director -----
  const customMenu = createCostumeEditor({ send, tap, toast, modMenu, draggable, customs });
  const directorApi = game.directorApi;
  Object.assign(directorApi, { modMenu, draggable });
  Object.defineProperty(directorApi, 'botOn', { get: () => botBtn.getAttribute('aria-checked') === 'true' });
  const director = createDirector(directorApi);

  // ----- TaNga at Target bot (Tools tab): switch na may sariling panel -----
  const toolPanels = [];
  function toolButton(parent, text, action) {
    const b = button(text);
    parent.append(b); tap(b, action); return b;
  }
  function toolPanel(id, title, key, fill) {
    const panel = document.createElement('section'), head = document.createElement('p'), bar = document.createElement('span'), box = document.createElement('div');
    panel.id = id; panel.className = 'toolPanel'; panel.hidden = true; head.className = 'head'; box.className = 'toolBox';
    const toggle = debugSwitch(title);
    toggle.classList.add('opens');
    const show = on => { if (on) fill(box); panel.hidden = !on; setSwitch(toggle, on); };
    tap(toggle, () => show(panel.hidden));
    head.append(bar);
    toolButton(head, '✕', () => show(false)).setAttribute('aria-label', `Isara ang ${title}`);
    panel.append(head, box);
    panes.tools.append(toggle); document.body.append(panel);
    draggable(panel, title, key, bar);
    toolPanels.push({ panel, show });
  }
  toolPanel('tangaPanel', '🤖 TaNga', 'tangaPanelAt', box => {
    const cmd = (act, v) => () => send({ type: 'tanga', do: act, v });
    box.replaceChildren();
    for (const [text, act, v] of [['➕ Sali / Alis', 'toggle'], ['📍 Lapit dito', 'come'], ['🔫 Kuha ng baril', 'gun'], ['✋ Use gun', 'use'], ['🔄 Reload', 'reload'], ['💥 Barilin ako', 'shoot'], ['🚶 Sunod / Hinto', 'follow'], ['🎲 Kusang gala', 'wander'], ['📡 Test signal ko', 'signal'], ['🐢 Walang lag', 'ping', 0], ['🐢 Lag 300', 'ping', 300], ['🐢 Lag 1000', 'ping', 1000], ['⬆️ Talon', 'jump'], ['🦆 Yuko', 'crouch'],
      ['🌿 Upo', 'rest', 1], ['😌 Higa', 'rest', 2], ['😔 Relapse', 'rest', 3], ['🧍 Tayo', 'rest', 0], ['👋 Hi', 'emote', 'hi'], ['👉 Turo', 'emote', 'point'], ['💃 Sayaw', 'emote', 'dance'], ['😂 LOL', 'emote', 'lol']]) toolButton(box, text, cmd(act, v));
    for (const [cid, name] of customs.names()) toolButton(box, `🕺 ${name}`, cmd('emote', `c:${cid}`));
  });
  toolPanel('targetPanel', '🎯 Target bot', 'targetPanelAt', box => {
    if (box.childElementCount) return;
    toolButton(box, '🧍 Normal bot', () => bots.addTarget('normal', pos, player.rotation.y));
    toolButton(box, '🚶 Patrolling bot', () => bots.addTarget('patrol'));
    toolButton(box, '🗑️ Remove all bot', () => bots.clearTargets());
  });

  // Tinatawag bawat frame: ipakita kung Marvin, at itugma ang mga switch sa totoong lagay
  function frame() {
    const allowed = game.joined && game.name.toLowerCase() === 'marvin';
    modBtn.hidden = !allowed;
    if (!allowed) {
      modMenu.hidden = customMenu.hidden = camMenu.hidden = true;
      if (camOpen) setCamOpen(false);
      for (const p of toolPanels) if (!p.panel.hidden) p.show(false);
      return;
    }
    const lock = game.camLock;
    if (!lock && !camShow.hidden) hideUI(false);
    sync(camBtn, camOpen);
    camMenu.hidden = !camOpen;
    const stopText = `⏸ Stop camera: ${lock ? 'On' : 'Off'}`;
    if (stopCamBtn.textContent !== stopText) stopCamBtn.textContent = stopText;
    stopCamBtn.setAttribute('aria-pressed', String(!!lock));
    specterBtn.setAttribute('aria-pressed', String(!!lock?.specter));
    camFreezeBtn.setAttribute('aria-pressed', String(!!lock?.freeze));
    const night = game.nightNext ? '🕒 Oras: Gabi → gawing Umaga' : '🕒 Oras: Araw → gawing Gabi'; // ang susunod na mangyayari pag pinindot
    if (nightBtn.textContent !== night) nightBtn.textContent = night;
    for (const [b, on] of [[freezeBtn, game.frozenDay], [farBtn, game.farSound], [noPingBtn, !game.noPing], [pingTagBtn, game.pingTags],
      [warBtn, game.war], [botScoreBtn, game.botScore], [relayBtn, game.relayOn], [tvDarkBtn, !game.tvDark], [gunBtn, game.gunTableOn],
      [xrayBtn, xray], [heatBtn, game.heat]]) sync(b, on);
    zoneButtons.forEach((b, i) => sync(b, !zoneOff.has(zoneKeys[i])));
  }

  return {
    frame, bots, director, setXray,
    get xray() { return xray; },
    get uiHidden() { return !camShow.hidden; },
    close() { modMenu.hidden = true; },
    reset() { bots.clear(); sync(botBtn, false); frame(); },
    local(m) { if (m.type === 'friend') bots.friend(m); else setSwitch(botBtn, bots.toggle()); },
  };
}
