// ----- Mesa ng UTP cable: balat, color coding (T568B), pantay, RJ45 -----
import * as THREE from './three.js';

export const BENCH = { x: 7, z: -8, halfW: 1.6, halfD: 1 };
const TOP = 0.95;          // taas ng ibabaw ng mesa
const Y = 0.1;             // taas ng cable mula sa mesa
const CUT = 0.62;          // saan pinapantay ang mga wire
const SPACE = 0.095;       // pagitan ng mga wire kapag nakabuka
const STRIP_AT = 0.05;     // saan binabalatan
const HOLD_STRIP = [-0.6, -0.68], HOLD_CUT = [0.62, -0.7], HOLD_PLUG = [0.95, 0.64], HOLD_CRIMP = [-0.15, 0.68];
const PLUG_AT = 0.31;        // puwesto ng RJ45 pagkapasok ng mga wire
const TOOL_X = 0.16;         // gitna ng crimping tool, sukat mula sa gitna ng RJ45
const TILT = 0.85;           // tagilid ng pang-balat habang nakakapit sa cable

// Pagkakasunod ng T568B, pin 1 hanggang 8
const WIRES = [
  ['Puti-Orange', '#ff8a00', true], ['Orange', '#ff8a00', false],
  ['Puti-Green', '#16a34a', true], ['Blue', '#2563eb', false],
  ['Puti-Blue', '#2563eb', true], ['Green', '#16a34a', false],
  ['Puti-Brown', '#8b4a22', true], ['Brown', '#8b4a22', false]
];
const PAIRS = [[0, 1], [2, 5], [3, 4], [6, 7]];

const smooth = THREE.MathUtils.smoothstep, mix = THREE.MathUtils.lerp, clamp = THREE.MathUtils.clamp;
const lam = color => new THREE.MeshLambertMaterial({ color, emissive: color, emissiveIntensity: 0.25 });
function mesh(geo, mat, x, y, z, parent) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z); m.castShadow = m.receiveShadow = true;
  parent.add(m);
  return m;
}
const cube = (w, h, d, color, x, y, z, parent) => mesh(new THREE.BoxGeometry(w, h, d), lam(color), x, y, z, parent);
// Kahon mula x0..x1 at z0..z1
const slab = (parent, x0, x1, z0, z1, color, h = 0.07, y = 0) => cube(x1 - x0, h, z1 - z0, color, (x0 + x1) / 2, y, (z0 + z1) / 2, parent);
// Silindrong nakahiga sa kahabaan ng x
function tube(radius, from, to, color, parent, y = Y) {
  const m = mesh(new THREE.CylinderGeometry(radius, radius, to - from, 20), lam(color), (from + to) / 2, y, 0, parent);
  m.rotation.z = Math.PI / 2;
  return m;
}
function wireTexture(color, striped) {
  const c = document.createElement('canvas'); c.width = 32; c.height = 8;
  const g = c.getContext('2d');
  g.fillStyle = striped ? '#ffffff' : color; g.fillRect(0, 0, 32, 8);
  if (striped) { g.fillStyle = color; g.fillRect(0, 0, 13, 8); }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping;
  t.repeat.set(7, 1); t.magFilter = THREE.NearestFilter;
  return t;
}

// Ibinabaon ang gintong pins (k = 0 hindi pa, 1 = crimped)
const pressPins = (plug, k) => plug.children.forEach(c => {
  if (c.userData.pin) c.position.y = 0.082 - 0.022 * k;
  if (c.userData.wedge) c.visible = k > 0.5;
});

// RJ45: malinaw na plastik, gintong pins, at clip
export function makePlug() {
  const g = new THREE.Group();
  const clear = new THREE.MeshLambertMaterial({ color: '#dff4ff', emissive: '#6b8a99', transparent: true, opacity: 0.34, depthWrite: false });
  const body = mesh(new THREE.BoxGeometry(0.68, 0.15, 0.34), clear, 0, 0, 0, g);
  body.renderOrder = 2; body.castShadow = false;
  body.add(new THREE.LineSegments(new THREE.EdgesGeometry(body.geometry), new THREE.LineBasicMaterial({ color: '#5b7c8d' })));
  for (let i = 0; i < 8; i++) cube(0.12, 0.012, 0.018, '#e8b923', 0.27, 0.082, (i - 3.5) * 0.034, g).userData.pin = true;
  const clip = mesh(new THREE.BoxGeometry(0.3, 0.025, 0.12), clear, -0.1, -0.095, 0, g);
  clip.renderOrder = 2;
  const wedge = cube(0.07, 0.02, 0.3, '#3f5f70', -0.24, 0.076, 0, g); // kalso na kumakapit sa balat
  wedge.userData.wedge = true; wedge.visible = false;
  return g;
}

// RJ45 na may laman na: asul na balat at 8 wires (T568B, pin 1 hanggang 8)
function makeFilledPlug() {
  const g = makePlug(); pressPins(g, 1);
  tube(0.066, -0.42, -0.12, '#2f7de1', g, 0);
  WIRES.forEach(([, color, striped], i) => {
    const z = (i - 3.5) * 0.034;
    const points = [[-0.14, z * 0.45], [-0.04, z * 0.7], [0.06, z], [0.32, z]].map(([x, wz]) => new THREE.Vector3(x, 0, wz));
    const map = wireTexture(color, striped); map.repeat.x = 4;
    g.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 24, 0.0165, 8), new THREE.MeshBasicMaterial({ map })));
  });
  return g;
}

// Icon sa hotbar: RJ45 na may wires at asul na cable, nakahilig
export function makeCableIcon() {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d');
  const box = (fill, x, y, w, h, r) => { g.fillStyle = fill; g.beginPath(); g.roundRect ? g.roundRect(x, y, w, h, r) : g.rect(x, y, w, h); g.fill(); };
  g.translate(64, 64); g.rotate(-Math.PI / 4);
  box('#2f7de1', -82, -18, 50, 36, 8);                          // cable
  box('rgba(223,244,255,.55)', -40, -33, 100, 66, 8);           // plastik
  WIRES.forEach(([, color, striped], i) => {
    const y = -26 + i * 6.6;
    g.fillStyle = striped ? '#ffffff' : color; g.fillRect(-20, y, 66, 5.6);
    if (striped) { g.fillStyle = color; for (let x = -18; x < 44; x += 14) g.fillRect(x, y, 7, 5.6); }
    g.fillStyle = '#f5c518'; g.fillRect(46, y, 12, 4);          // gintong pin
  });
  box('#2f7de1', -44, -22, 24, 44, 5);                          // balat na pumapasok
  g.strokeStyle = '#ffffff'; g.lineWidth = 4;
  g.beginPath(); g.roundRect ? g.roundRect(-40, -33, 100, 66, 8) : g.rect(-40, -33, 100, 66); g.stroke();
  return c.toDataURL();
}

export function createBench({ scene, camera, beep, sign, onOpen, onClose, onDone }) {
  const root = new THREE.Group(); root.position.set(BENCH.x, TOP, BENCH.z); scene.add(root);

  // ----- Mesa -----
  cube(3.2, 0.12, 2, '#b97a45', 0, -0.06, 0, root);
  cube(3, 0.02, 1.84, '#2f6f62', 0, -0.004, 0, root); // cutting mat
  for (const x of [-1.45, 1.45]) for (const z of [-0.85, 0.85]) cube(0.16, 0.85, 0.16, '#8a5a3b', x, -0.52, z, root);
  // Lalagyan ng tools at ng RJ45
  const tray = (x, z, w, d) => {
    cube(w, 0.02, d, '#37474f', x, 0.012, z, root);
    for (const k of [-1, 1]) { cube(w, 0.06, 0.03, '#546e7a', x, 0.03, z + k * d / 2, root); cube(0.03, 0.06, d, '#546e7a', x + k * w / 2, 0.03, z, root); }
  };
  tray(HOLD_STRIP[0], HOLD_STRIP[1], 0.74, 0.44);
  tray(HOLD_CUT[0], HOLD_CUT[1], 1.04, 0.44);
  tray(HOLD_PLUG[0], HOLD_PLUG[1], 0.84, 0.5);
  tray(HOLD_CRIMP[0], HOLD_CRIMP[1], 1.04, 0.46);
  if (sign) { sign.position.set(BENCH.x, 2.7, BENCH.z); scene.add(sign); }

  // ----- UTP cable -----
  const BLUE = '#2f7de1';
  tube(0.09, -1.1, STRIP_AT, BLUE, root);
  const coil = mesh(new THREE.TorusGeometry(0.3, 0.09, 10, 40), lam(BLUE), -1.1, Y, 0.3, root);
  coil.rotation.x = Math.PI / 2;
  const sleeve = new THREE.Group(); root.add(sleeve); // balat na matatanggal
  const sleevePaint = lam(BLUE); sleevePaint.transparent = true;
  tube(0.092, STRIP_AT, 0.95, BLUE, sleeve).material = sleevePaint;
  const score = mesh(new THREE.TorusGeometry(0.094, 0.008, 6, 28, 0.01), new THREE.MeshBasicMaterial({ color: '#0b1026' }), STRIP_AT, Y, 0, root);
  score.rotation.y = Math.PI / 2;
  function setScore(k) {
    score.visible = k > 0;
    score.geometry.dispose();
    score.geometry = new THREE.TorusGeometry(0.094, 0.008, 6, 28, Math.max(0.01, k * Math.PI * 2));
  }

  // ----- 8 wires -----
  const wireGroup = new THREE.Group(); root.add(wireGroup);
  const wires = WIRES.map(([name, color, striped], i) => {
    const paint = new THREE.MeshBasicMaterial({ map: wireTexture(color, striped) });
    const line = new THREE.Mesh(new THREE.BufferGeometry(), paint);
    const tip = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 8), new THREE.MeshBasicMaterial({ color: '#d98b4a' }));
    wireGroup.add(line, tip);
    const pair = PAIRS.findIndex(p => p.includes(i));
    return { i, line, tip, pair, side: PAIRS[pair].indexOf(i), end: 0.8, z: 0, lift: 0 };
  });
  let order = [], fan = 0, spread = 1, picked = null;
  function drawWire(w) {
    const radius = mix(0.017, 0.036, spread), points = [];
    for (let n = 0; n <= 28; n++) {
      const x = mix(STRIP_AT - 0.03, w.end, n / 28);
      const a = x * 26 + w.side * Math.PI + w.pair;
      const tz = (w.pair - 1.5) * 0.04 + Math.cos(a) * 0.022, ty = Y + Math.sin(a) * 0.022;
      const open = smooth(x, STRIP_AT, 0.27);
      const fz = mix((w.z / SPACE) * 0.018, w.z * mix(0.36, 1, spread), open);
      points.push(new THREE.Vector3(x, mix(ty, Y + w.lift * open, fan), mix(tz, fz, fan)));
    }
    w.line.geometry.dispose();
    w.line.geometry = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 48, radius, 8);
    w.tip.position.copy(points[28]); w.tip.scale.setScalar(radius * 0.95);
  }
  const slotZ = slot => (slot - 3.5) * SPACE;
  const drawAll = () => wires.forEach(drawWire);

  // ----- Pang-balat (blocky): singsing, talim sa dulo, at panga na may ngipin sa gilid -----
  const stripper = new THREE.Group(); root.add(stripper);
  const ring = new THREE.Group(); stripper.add(ring);  // ito ang pinapaikot sa paligid ng cable
  const jawed = new THREE.Group(); ring.add(jawed);    // tumatagilid kapag nakakapit sa cable
  const YELLOW = '#ffc20e', METAL = '#cfd8dc';
  slab(jawed, -0.24, -0.09, -0.24, 0.16, YELLOW);      // katawan
  slab(jawed, -0.23, -0.11, 0.16, 0.38, YELLOW);
  slab(jawed, -0.21, -0.13, 0.38, 0.44, METAL, 0.05);  // metal na dulo na may hiwa
  slab(jawed, -0.21, -0.185, 0.44, 0.5, METAL, 0.05);
  slab(jawed, -0.155, -0.13, 0.44, 0.5, METAL, 0.05);
  slab(jawed, -0.24, 0.17, -0.36, -0.24, YELLOW);      // balikat na nagdudugtong sa panga
  slab(jawed, -0.14, -0.06, -0.33, -0.27, '#8a6400', 0.074);
  slab(jawed, -0.2, 0.05, -0.44, -0.36, YELLOW);       // singsing
  slab(jawed, -0.2, 0.05, -0.7, -0.62, YELLOW);
  slab(jawed, -0.25, -0.17, -0.63, -0.43, YELLOW);
  slab(jawed, 0.02, 0.1, -0.63, -0.43, YELLOW);
  slab(jawed, 0.09, 0.17, -0.24, 0.2, YELLOW);         // panga sa gilid
  slab(jawed, 0.11, 0.21, 0.2, 0.28, YELLOW);
  for (const z of [-0.14, -0.01, 0.12]) slab(jawed, 0.045, 0.09, z - 0.03, z + 0.03, YELLOW); // ngipin
  slab(jawed, -0.092, -0.072, -0.14, 0.2, METAL, 0.03); // talim
  const STRIP_HOME = new THREE.Vector3(HOLD_STRIP[0] - 0.05, 0.09, HOLD_STRIP[1] + 0.035);
  const STRIP_YAW = 0.2 - Math.PI / 2, STRIP_SIZE = 0.58;

  // ----- Cutter -----
  const cutter = new THREE.Group(); root.add(cutter);
  const halves = [-1, 1].map(k => {
    const h = new THREE.Group(); cutter.add(h);
    cube(0.07, 0.05, 0.82, '#b0bec5', k * 0.045, 0, 0.42, h);          // panga
    cube(0.025, 0.06, 0.8, '#eceff1', k * 0.008, 0, 0.42, h);          // talim
    const arm = cube(0.07, 0.05, 0.3, '#90a4ae', -k * 0.07, 0, -0.12, h); arm.rotation.y = k * 0.42;
    const grip = cube(0.11, 0.08, 0.42, '#e53935', -k * 0.17, 0, -0.45, h); grip.rotation.y = k * 0.14;
    h.userData.k = k;
    return h;
  });
  mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.09, 14), lam('#37474f'), 0, 0.01, 0, cutter);
  const openCutter = a => halves.forEach(h => h.rotation.y = h.userData.k * a);

  // ----- RJ45 -----
  const plug = makePlug(); root.add(plug);

  // ----- Crimping tool (blocky): ulo na may butas para sa RJ45, die, pivot, at dalawang hawakan -----
  const crimper = new THREE.Group(); root.add(crimper);
  const BLACK = '#23272e', STEEL = '#90a4ae';
  slab(crimper, -0.2, 0.52, -0.4, -0.19, BLACK, 0.15);   // ulo: nakabukas sa kaliwa, doon pumapasok ang RJ45
  slab(crimper, 0.37, 0.52, -0.19, 0.5, BLACK, 0.15);
  slab(crimper, -0.2, 0.37, 0.4, 0.5, BLACK, 0.15);
  slab(crimper, -0.2, -0.12, 0.3, 0.4, BLACK, 0.15);
  const mark8 = document.createElement('canvas'); mark8.width = 64; mark8.height = 32;
  const ink = mark8.getContext('2d'); ink.fillStyle = '#ffffff'; ink.font = 'bold 28px sans-serif'; ink.textAlign = 'center'; ink.fillText('8P', 32, 26);
  const label = new THREE.Mesh(new THREE.PlaneGeometry(0.26, 0.13).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(mark8), transparent: true }));
  label.position.set(0.16, 0.078, -0.29); crimper.add(label);
  const die = new THREE.Group(); crimper.add(die);       // itinutulak papasok sa RJ45 habang pinipisil
  slab(die, -0.08, 0.34, 0, 0.09, STEEL, 0.1);
  for (let i = 0; i < 8; i++) slab(die, -0.055 + i * 0.05, -0.028 + i * 0.05, -0.03, 0, METAL, 0.06);
  slab(crimper, 0, 0.32, 0.5, 0.88, BLACK, 0.11);        // leeg
  slab(crimper, 0.04, 0.28, 0.57, 0.65, METAL, 0.12);    // pamputol
  slab(crimper, TOOL_X - 0.05, TOOL_X + 0.05, 0.74, 0.84, METAL, 0.16); // pivot
  const handles = [-1, 1].map(k => {
    const h = new THREE.Group(); h.position.set(TOOL_X + k * 0.08, 0, 0.8); crimper.add(h);
    slab(h, -0.05, 0.05, -0.02, 0.22, STEEL, 0.08);
    slab(h, -0.075, 0.075, 0.2, 0.62, YELLOW, 0.12);     // dilaw na hawakan
    cube(0.05, 0.128, 0.36, BLACK, k * 0.055, 0, 0.42, h);
    slab(h, -0.08, 0.08, 0.62, 0.68, BLACK, 0.13);
    if (k > 0) { // ratchet
      cube(0.3, 0.025, 0.035, METAL, -0.15, 0.052, 0.15, h);
      for (let i = 0; i < 6; i++) cube(0.018, 0.02, 0.025, METAL, -0.26 + i * 0.04, 0.052, 0.18, h);
    }
    h.userData.k = k;
    return h;
  });
  function setCrimper(k) {
    die.position.z = 0.27 - 0.07 * k;
    handles.forEach(h => h.rotation.y = h.userData.k * mix(0.34, 0.055, k));
  }
  const pressPlug = k => pressPins(plug, smooth(k, 0.35, 1));
  const CRIMP_HOME = new THREE.Vector3(HOLD_CRIMP[0] - 0.29, 0.08, HOLD_CRIMP[1] + 0.09), CRIMP_SIZE = 0.55;
  const BESIDE = new THREE.Vector3(PLUG_AT + 0.75, Y, 0), SEATED = new THREE.Vector3(PLUG_AT, Y, 0);
  let crimpK = 0, seatFrom = null;
  const grips = new Map(); // mga daliring nakahawak sa crimping tool

  // Mga tulong na marka
  const glowPaint = new THREE.MeshBasicMaterial({ color: '#ffe45c', transparent: true, depthTest: false });
  const mark = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.014, 8, 40).rotateX(Math.PI / 2), glowPaint);
  mark.renderOrder = 30; root.add(mark);
  const cutLine = new THREE.Group(); root.add(cutLine);
  for (let k = 0; k < 11; k++) mesh(new THREE.BoxGeometry(0.012, 0.01, 0.045), glowPaint, CUT, Y + 0.07, (k - 5) * 0.075, cutLine).renderOrder = 30;
  const scraps = [];

  const arrows = [-1, 1].map(k => { // palatandaan kung saan pipisilin
    const a = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.17, 4), glowPaint);
    a.rotation.z = k * Math.PI / 2; a.renderOrder = 30; a.userData.k = k; root.add(a);
    return a;
  });

  // Sariling ilaw para malinaw ang kulay kahit gabi
  const lamp = new THREE.PointLight('#ffffff', 0, 6, 1.5); lamp.position.set(0.3, 1.6, 0.4); lamp.visible = false; root.add(lamp);

  const restCrimper = () => {
    crimper.position.copy(CRIMP_HOME); crimper.scale.setScalar(CRIMP_SIZE);
    crimper.rotation.set(0, Math.PI / 2, 0);
  };
  const rest = () => {
    stripper.position.copy(STRIP_HOME); stripper.scale.setScalar(STRIP_SIZE);
    stripper.rotation.set(0, STRIP_YAW, 0); ring.rotation.x = jawed.rotation.z = 0;
    cutter.position.set(HOLD_CUT[0] + 0.06, 0.07, HOLD_CUT[1]); cutter.scale.setScalar(0.6);
    cutter.rotation.set(0, Math.PI / 2, 0); openCutter(0.08);
    plug.position.set(HOLD_PLUG[0], 0.11, HOLD_PLUG[1]); plug.rotation.set(0, 0, 0);
    restCrimper();
  };
  function reset() {
    rest(); crimpK = 0; setCrimper(0); pressPlug(0); setScore(0); grips.clear();
    arrows.forEach(a => a.visible = false);
    sleeve.position.set(0, 0, 0); sleeve.rotation.set(0, 0, 0); sleeve.visible = true; sleevePaint.opacity = 1;
    wireGroup.visible = false; fan = 0; spread = 1; picked = null;
    do order = [0, 1, 2, 3, 4, 5, 6, 7].sort(() => Math.random() - 0.5);
    while (order.filter((w, s) => w === s).length > 2);
    order.forEach((w, slot) => Object.assign(wires[w], { z: slotZ(slot), lift: 0, end: 0.74 + Math.random() * 0.17 }));
    for (const s of scraps.splice(0)) { root.remove(s.m); s.m.geometry.dispose(); }
    mark.visible = cutLine.visible = false;
  }
  reset(); drawAll();

  // ----- Itsura ng mga button at gabay -----
  const style = document.createElement('style');
  style.textContent = `
    #bench { position:fixed; inset:0; z-index:12; touch-action:none; user-select:none; -webkit-user-select:none; font-family:Fredoka,"Trebuchet MS",sans-serif; color:#fff; }
    #bench[hidden], #bench [hidden] { display:none !important; }
    #benchTip { position:absolute; top:8px; left:50%; translate:-50% 0; margin:0; width:max-content; max-width:calc(100vw - 230px); padding:8px 14px; border-radius:14px; background:#1b2442ee; text-align:center; font-size:16px; line-height:1.25; pointer-events:none; }
    #benchTip small { display:block; color:#ffc93c; font-size:12px; }
    #benchExit { position:absolute; top:8px; right:8px; min-height:44px; padding:8px 12px; border:0; border-radius:12px; background:#fff; color:#1b2442; font:700 14px Fredoka,"Trebuchet MS",sans-serif; }
    #benchGuide { position:absolute; left:50%; bottom:8px; translate:-50% 0; display:grid; grid-template-columns:repeat(8,1fr); gap:4px; width:min(720px, calc(100vw - 12px)); margin:0; padding:6px; border-radius:14px; background:#1b2442ee; pointer-events:none; }
    #benchGuide span { display:grid; justify-items:center; gap:2px; padding:3px 1px; border-radius:8px; font-size:11px; line-height:1.1; text-align:center; }
    #benchGuide i { width:100%; height:12px; border-radius:4px; }
    #benchGuide span.ok { background:#ffffff2e; box-shadow:inset 0 0 0 2px #4ade80; color:#4ade80; }
    #benchGuide span.ok::after { content:"✔"; }
    #benchSection { position:absolute; right:8px; top:50%; translate:0 -50%; width:220px; margin:0; padding:6px; border-radius:14px; background:#1b2442ee; pointer-events:none; }
    #benchSection canvas { width:100%; }
    @media (orientation:portrait) { #benchSection { right:auto; top:auto; left:50%; bottom:8px; translate:-50% 0; width:min(270px, 80vw); } }
    #benchDone { position:absolute; left:50%; bottom:14px; translate:-50% 0; min-height:52px; padding:12px 34px; border:0; border-radius:14px; background:#22c55e; color:#fff; box-shadow:0 5px 0 #15803d; font:700 20px Fredoka,"Trebuchet MS",sans-serif; white-space:nowrap; }
    @media (max-width:520px) { #benchGuide { grid-template-columns:repeat(4,1fr); } #benchTip { left:8px; translate:none; max-width:calc(100vw - 130px); font-size:14px; } #benchDone { bottom:24px; } }
    body.bench :is(#hud, #corner, #bar, #hotbar, #stick, #jump, #duck, #sprint, #act, #use, #peek, #chat, #dock, .panel, #modBtn, #modMenu, #friendsList, #removeBtn, #help) { display:none !important; }
  `;
  document.head.append(style);
  const ui = document.createElement('section'); ui.id = 'bench'; ui.hidden = true;
  ui.innerHTML = `<p id="benchTip" role="status"></p><button id="benchExit" type="button">✕ Umalis</button>
    <p id="benchGuide">${WIRES.map(([name, color, striped], i) => `<span><i style="background:${striped ? `repeating-linear-gradient(60deg,#fff 0 5px,${color} 5px 10px)` : color}"></i>${i + 1}. ${name}</span>`).join('')}</p>
    <figure id="benchSection"><canvas width="440" height="300"></canvas></figure>
    <button id="benchDone" type="button">✔ Tapos na</button>`;
  document.body.append(ui);
  const [tip, exitBtn, guide, doneBtn, section] = ['benchTip', 'benchExit', 'benchGuide', 'benchDone', 'benchSection'].map(id => ui.querySelector('#' + id));

  // Tingin mula sa harap ng RJ45: bumababa ang pins at kumakagat sa 8 wires
  const paper = section.firstElementChild.getContext('2d');
  function drawSection(k) {
    const g = paper, die = mix(70, 132, k), pinTop = Math.max(108, die), bites = pinTop + 62 >= 188;
    const circle = (x, y, r, color) => { g.fillStyle = color; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); };
    g.clearRect(0, 0, 440, 300);
    g.textAlign = 'center'; g.font = '700 26px Fredoka,"Trebuchet MS",sans-serif';
    g.fillStyle = '#ffc93c'; g.fillText('Loob ng RJ45', 220, 28);
    g.fillStyle = 'rgba(207,233,255,.18)'; g.fillRect(20, 106, 400, 130);
    g.strokeStyle = '#9fd0ee'; g.lineWidth = 4; g.strokeRect(20, 106, 400, 130);
    WIRES.forEach(([, color, striped], i) => {
      const x = 52 + i * 48;
      circle(x, 188, 22, striped ? '#ffffff' : color);
      if (striped) { g.save(); g.beginPath(); g.arc(x, 188, 22, 0, Math.PI * 2); g.clip(); g.fillStyle = color; for (let n = -30; n < 30; n += 16) g.fillRect(x + n, 166, 8, 44); g.restore(); }
      circle(x, 188, 10, bites ? '#fff1a8' : '#d98b4a');
      g.fillStyle = '#f5c518'; g.fillRect(x - 4, pinTop, 8, 62);
      g.fillStyle = '#546e7a'; g.fillRect(x - 9, die - 16, 18, 16);
      g.fillStyle = '#ffffff'; g.font = '700 18px Fredoka,sans-serif'; g.fillText(i + 1, x, 230);
    });
    g.fillStyle = '#546e7a'; g.fillRect(20, die - 30, 400, 15);
    g.font = '700 24px Fredoka,"Trebuchet MS",sans-serif';
    g.fillStyle = k >= 1 ? '#4ade80' : '#ffffff';
    g.fillText(k >= 1 ? '✔ Kumagat na ang pins!' : `Diin: ${Math.round(k * 100)}%`, 220, 278);
  }

  // ----- Mga hakbang -----
  let step = 'off', clock = 0, held = null, stroke = null, strokes = 0, travel = 0, unit = 0.005;
  const STROKES = 4, NEED = 0.42, SQUEEZE = 0.22;
  const VIEWS = { // gitna x, gitna z, lapad, taas ng kailangang makita
    strip: [0, 0, 3.25, 2.05], spin: [0, -0.05, 1.7, 1.15], slide: [0.35, 0, 2.2, 1.2], colors: [0.41, 0, 1.18, 0.82],
    trim: [0.42, -0.2, 1.85, 1.35], plug: [0.5, 0.18, 1.7, 1.2], crimp: [0.15, 0.2, 2, 1.5], seat: [0.6, 0.45, 2.1, 1.95],
    squeeze: [PLUG_AT + TOOL_X, 0.52, 1.25, 1.95], click: [0.6, 0.45, 2.1, 1.95], done: [0.25, 0, 1.5, 0.9]
  };
  const TEXT = {
    pick: ['1 / 5 · Balatan', 'I-drag ang dilaw na pang-balat papunta sa UTP cable'],
    spin: ['1 / 5 · Paikutin', ''],
    slide: ['1 / 5 · Balatan', 'Hinuhubad ang balat...'],
    fan: ['2 / 5 · Color coding', 'Binubuka ang mga wire...'],
    colors: ['2 / 5 · Color coding (T568B)', 'I-drag ang wire sa tamang puwesto (1 nasa itaas). Pwede ring i-tap ang dalawa para magpalit.'],
    trim: ['3 / 5 · Pantayin', 'I-drag ang cutter sa dilaw na guhit sa dulo ng mga wire'],
    snip: ['3 / 5 · Pantayin', 'Snip!'],
    plug: ['4 / 5 · RJ45', 'I-drag ang RJ45 papunta sa dulo ng mga wire'],
    insert: ['4 / 5 · RJ45', 'Ipinapasok...'],
    crimp: ['5 / 5 · Crimp', 'I-drag ang crimping tool (dilaw ang hawakan) papunta sa RJ45'],
    seat: ['5 / 5 · Crimp', 'Ipinapasok ang RJ45 sa butas ng crimping tool...'],
    squeeze: ['5 / 5 · Crimp', '➡️⬅️ Pisilin: i-drag ang hawakan papunta sa gitna hanggang mag-click'],
    click: ['5 / 5 · Crimp', 'CLICK! Crimped na ang RJ45 ✔'],
    done: ['Tapos na! 🎉', 'May UTP cable ka na na may RJ45']
  };
  function say(title, text) { tip.innerHTML = `<small>${title}</small>${text}`; }
  function go(next) {
    step = next; clock = 0; held = null; stroke = null;
    if (TEXT[next]) say(...TEXT[next]);
    guide.hidden = !['fan', 'colors', 'trim', 'snip'].includes(next);
    doneBtn.hidden = next !== 'done';
    mark.visible = ['pick', 'plug', 'crimp'].includes(next);
    grips.clear();
    section.hidden = !['seat', 'squeeze', 'click'].includes(next);
    if (next === 'seat') drawSection(0);
    arrows.forEach(a => a.visible = next === 'squeeze');
    cutLine.visible = next === 'trim';
    if (next === 'spin') { strokes = travel = 0; spinTip(); }
    marks();
  }
  function spinTip() {
    say(TEXT.spin[0], `${strokes % 2 ? '⬆️ I-drag PATAAS' : '⬇️ I-drag PABABA'} para paikutin (${strokes}/${STROKES})`);
  }
  const correct = () => order.filter((w, s) => w === s).length;
  function marks() {
    [...guide.children].forEach((chip, s) => chip.classList.toggle('ok', order[s] === s));
    if (step === 'colors') say(`2 / 5 · Color coding (T568B) · ${correct()}/8 tama`, TEXT.colors[1]);
  }

  // ----- Camera: dahan-dahang lumalapit sa mesa -----
  let zoom = 0, active = false;
  const view = VIEWS.strip.slice(), pose = new THREE.Object3D(), probe = new THREE.PerspectiveCamera();
  function open() {
    if (active) return;
    active = true; reset(); drawAll(); view.splice(0, 4, ...VIEWS.strip);
    ui.hidden = false; document.body.classList.add('bench');
    onOpen(); go('pick'); beep(440, 660);
  }
  function close(finished) {
    if (!active) return;
    active = false; step = 'off'; held = null;
    ui.hidden = true; document.body.classList.remove('bench');
    reset(); drawAll();
    onClose();
    if (finished) onDone();
  }
  // Tinatawag pagkatapos ma-set ng laro ang camera
  function aimCamera(dt) {
    zoom = clamp(zoom + (active ? dt : -dt) / 0.7, 0, 1);
    if (sign) sign.visible = zoom < 0.15; // para hindi matakpan ang mesa
    if (!zoom) return;
    const goal = VIEWS[step] ?? VIEWS[{ pick: 'strip', fan: 'colors', snip: 'trim', insert: 'plug' }[step]] ?? view;
    for (let i = 0; i < 4; i++) view[i] += (goal[i] - view[i]) * (1 - Math.exp(-5 * dt));
    const [cx, cz, w, h] = view;
    const above = Math.max(70, tip.offsetHeight + 20);
    const below = !guide.hidden ? guide.offsetHeight + 16 : !section.hidden && innerHeight > innerWidth ? section.offsetHeight + 16 : step === 'done' ? 80 : 12;
    const perPx = Math.max(w / innerWidth, h / Math.max(120, innerHeight - above - below));
    const fov = 40, far = perPx * innerHeight / (2 * Math.tan(THREE.MathUtils.degToRad(fov / 2)));
    const tz = cz - (above - below) / 2 * perPx;
    unit = perPx;
    pose.position.set(BENCH.x + cx, TOP + Y + far, BENCH.z + tz);
    probe.position.copy(pose.position); probe.up.set(0, 0, -1); probe.lookAt(BENCH.x + cx, TOP + Y, BENCH.z + tz);
    const k = smooth(zoom, 0, 1);
    camera.position.lerp(probe.position, k);
    camera.quaternion.slerp(probe.quaternion, k);
    camera.fov = mix(camera.fov, fov, k);
    camera.updateProjectionMatrix();
  }

  // ----- Daliri / mouse -----
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  const floor = new THREE.Plane(new THREE.Vector3(0, 1, 0), -(TOP + Y)), hit = new THREE.Vector3();
  function at(e) {
    ndc.set(e.clientX / innerWidth * 2 - 1, 1 - e.clientY / innerHeight * 2);
    camera.updateMatrixWorld(); ray.setFromCamera(ndc, camera);
    if (!ray.ray.intersectPlane(floor, hit)) return { x: 0, z: 0 };
    return { x: hit.x - BENCH.x, z: hit.z - BENCH.z };
  }
  const nearTo = (p, o, rx, rz = rx) => Math.abs(p.x - o.x) < rx && Math.abs(p.z - o.z) < rz;
  const slotAt = z => clamp(Math.round(z / SPACE + 3.5), 0, 7);
  function swap(a, b) {
    if (a === b) return;
    [order[a], order[b]] = [order[b], order[a]];
    beep(520); marks();
  }
  ui.addEventListener('pointerdown', e => {
    if (e.target !== ui) return;
    if (step === 'squeeze') { // pwedeng sabay ang dalawang daliri
      e.preventDefault(); ui.setPointerCapture(e.pointerId);
      grips.set(e.pointerId, { x: e.clientX, side: at(e).x < PLUG_AT + TOOL_X ? -1 : 1 });
      return;
    }
    if (held || stroke) return;
    e.preventDefault(); ui.setPointerCapture(e.pointerId);
    const p = at(e), id = e.pointerId;
    if (step === 'pick' && nearTo(p, stripper.position, 0.42, 0.28)) {
      held = { id, tool: stripper }; stripper.scale.setScalar(1); stripper.rotation.set(0, 0, 0); beep(392);
    } else if (step === 'spin') stroke = { id, z: p.z };
    else if (step === 'colors' && p.x > -0.05 && p.x < 1.05 && Math.abs(p.z) < 0.46) {
      const slot = slotAt(p.z);
      held = { id, slot, z: p.z, x0: e.clientX, y0: e.clientY, wire: wires[order[slot]] };
    } else if (step === 'trim' && nearTo(p, cutter.position, 0.55, 0.28)) {
      held = { id, tool: cutter }; cutter.scale.setScalar(1); cutter.rotation.set(0, 0, 0); openCutter(0.2); beep(392);
    } else if (step === 'plug' && nearTo(p, plug.position, 0.46, 0.28)) { held = { id, tool: plug }; beep(392); }
    else if (step === 'crimp' && nearTo(p, { x: HOLD_CRIMP[0], z: HOLD_CRIMP[1] }, 0.55, 0.3)) {
      held = { id, tool: crimper }; crimper.scale.setScalar(1); crimper.rotation.set(0, 0, 0); beep(392);
    }
    if (held?.tool) follow(p);
  });
  function follow(p) {
    const x = clamp(p.x, -1.4, 1.4), z = clamp(p.z, -0.9, 0.9);
    if (held.tool === stripper) stripper.position.set(x, 0.3, z);
    if (held.tool === cutter) cutter.position.set(x, 0.3, z - 0.42); // panga ang sumusunod sa daliri
    if (held.tool === plug) plug.position.set(x, 0.22, z);
    if (held.tool === crimper) crimper.position.set(x, 0.3, z); // ang butas ang sumusunod sa daliri
  }
  ui.addEventListener('pointermove', e => {
    const grip = grips.get(e.pointerId);
    if (grip && step === 'squeeze') {
      const inward = (grip.x - e.clientX) * grip.side * unit;
      grip.x = e.clientX;
      if (inward <= 0) return; // ratchet: hindi bumubuka kahit bitawan
      const before = crimpK;
      crimpK = Math.min(1, crimpK + inward / SQUEEZE);
      setCrimper(crimpK); pressPlug(crimpK); drawSection(crimpK);
      if (crimpK >= 1) { beep(1500, 500); go('click'); }
      else if (Math.floor(crimpK * 5) > Math.floor(before * 5)) beep(1300);
    } else if (stroke && e.pointerId === stroke.id) {
      const p = at(e), dir = strokes % 2 ? -1 : 1; // simula sa taas pababa
      travel = clamp(travel + (p.z - stroke.z) * dir, 0, NEED);
      stroke.z = p.z;
      const k = travel / NEED;
      ring.rotation.x = Math.PI * (dir > 0 ? k : 1 - k);
      setScore((strokes + k) / STROKES);
      if (k >= 1) {
        strokes++; travel = 0; beep(300 + strokes * 90);
        if (strokes >= STROKES) { wireGroup.visible = true; drawAll(); go('slide'); } else spinTip();
      }
    } else if (held && e.pointerId === held.id) {
      const p = at(e);
      if (held.tool) follow(p); else held.z = p.z;
    }
  });
  function release(e) {
    grips.delete(e.pointerId);
    if (stroke && e.pointerId === stroke.id) stroke = null;
    if (!held || e.pointerId !== held.id) return;
    const h = held; held = null;
    const p = at(e), ok = e.type === 'pointerup';
    if (h.wire) {
      h.wire.lift = 0;
      const to = slotAt(p.z), tapped = Math.hypot(e.clientX - h.x0, e.clientY - h.y0) < 8;
      if (ok && !tapped) { picked = null; swap(h.slot, to); }
      else if (ok && picked === null) picked = h.slot;
      else if (ok) { swap(picked, h.slot); picked = null; }
      if (correct() === 8) { picked = null; beep(523, 659, 784); go('trim'); }
    } else if (h.tool === stripper) {
      if (ok && p.x > -0.55 && p.x < 0.95 && Math.abs(p.z) < 0.3) {
        stripper.position.set(STRIP_AT, Y, 0); jawed.rotation.z = -TILT; beep(494, 659); go('spin');
      } else rest();
    } else if (h.tool === cutter) {
      if (ok && Math.abs(p.x - CUT) < 0.3 && Math.abs(p.z) < 0.6) {
        cutter.position.set(CUT + 0.02, Y + 0.09, -0.47); openCutter(0.22); go('snip');
      } else rest();
    } else if (h.tool === plug) {
      if (ok && p.x > 0 && p.x < 1.25 && Math.abs(p.z) < 0.35) { plug.position.set(1.15, Y, 0); go('insert'); }
      else plug.position.set(HOLD_PLUG[0], 0.11, HOLD_PLUG[1]);
    } else if (h.tool === crimper) {
      if (ok && Math.abs(p.x - PLUG_AT) < 0.55 && Math.abs(p.z) < 0.45) {
        seatFrom = crimper.position.clone(); beep(494); go('seat');
      } else restCrimper();
    }
  }
  ui.addEventListener('pointerup', release);
  ui.addEventListener('pointercancel', release);
  exitBtn.addEventListener('click', () => close(false));
  doneBtn.addEventListener('click', () => { beep(523, 659, 784, 1047); close(true); });
  // Habang nasa mesa, hindi gumagana ang mga key ng laro (Esc = umalis)
  addEventListener('keydown', e => {
    if (!active) return;
    e.stopImmediatePropagation();
    if (e.code === 'Escape') close(false);
  }, true);

  // ----- Animation -----
  const fly = (o, from, to, k, height) => {
    o.position.lerpVectors(from, to, smooth(k, 0, 1));
    o.position.y += Math.sin(Math.PI * k) * height;
  };
  const home = (hold, y) => new THREE.Vector3(hold[0], y, hold[1]);
  const stripFrom = new THREE.Vector3(STRIP_AT, Y, 0);
  let snipped = false;
  function cutWires() {
    for (const w of wires) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w.end - CUT, 0.04, 0.04), w.line.material);
      m.position.set((w.end + CUT) / 2, Y, w.z); root.add(m);
      scraps.push({ m, vx: 0.4 + Math.random() * 0.6, vy: 0.6 + Math.random() * 0.7, vz: w.z * 1.5 });
      w.end = CUT;
    }
    drawAll(); beep(900, 300);
  }
  function update(dt) {
    lamp.intensity = zoom * 0.6; lamp.visible = zoom > 0;
    if (!active) return;
    clock += dt;
    const pulse = 1 + Math.sin(performance.now() / 180) * 0.12;
    mark.scale.setScalar(pulse);
    if (step === 'pick') mark.position.set(held ? STRIP_AT : HOLD_STRIP[0], Y + 0.05, held ? 0 : HOLD_STRIP[1]);
    if (step === 'plug') mark.position.set(held ? CUT : HOLD_PLUG[0], Y + 0.08, held ? 0 : HOLD_PLUG[1]);
    if (step === 'crimp') mark.position.set(held ? PLUG_AT : HOLD_CRIMP[0], Y + 0.08, held ? 0 : HOLD_CRIMP[1]);
    if (step === 'slide') { // hinuhubad ang balat pakanan, saka ibinabalik ang pang-balat
      const off = smooth(clock, 0.1, 1.3), drop = smooth(clock, 1.3, 1.8), back = clamp((clock - 1.1) / 0.8, 0, 1);
      sleeve.position.set(off * 0.95, -drop * 0.05, drop * 0.5);
      sleeve.rotation.y = -drop * 0.25;
      sleevePaint.opacity = 1 - drop;
      if (back > 0) {
        fly(stripper, stripFrom, STRIP_HOME, back, 0.5);
        stripper.scale.setScalar(mix(1, STRIP_SIZE, back)); stripper.rotation.y = back * STRIP_YAW;
        ring.rotation.x *= 1 - back; jawed.rotation.z = -TILT * (1 - back);
      } else stripper.position.x = STRIP_AT + off * 0.12;
      if (clock > 2) { sleeve.visible = false; rest(); go('fan'); }
    } else if (step === 'fan') {
      fan = smooth(clock, 0, 1.1); drawAll();
      if (clock > 1.15) go('colors');
    } else if (step === 'colors' || step === 'trim') {
      for (const [slot, id] of order.entries()) {
        const w = wires[id], dragging = held?.wire === w;
        const z = dragging ? clamp(held.z, -0.4, 0.4) : slotZ(slot);
        const lift = dragging || (picked === slot && step === 'colors') ? 0.09 : 0;
        if (Math.abs(w.z - z) < 0.001 && Math.abs(w.lift - lift) < 0.001) continue;
        const k = 1 - Math.exp(-(dragging ? 30 : 14) * dt);
        w.z += (z - w.z) * k; w.lift += (lift - w.lift) * k;
        drawWire(w);
      }
      if (step === 'trim' && clock < 0.2) snipped = false;
    } else if (step === 'snip') {
      openCutter(0.22 * (1 - smooth(clock, 0.25, 0.45)));
      if (!snipped && clock > 0.45) { snipped = true; cutWires(); }
      if (clock > 0.8) {
        const back = clamp((clock - 0.8) / 0.7, 0, 1);
        fly(cutter, new THREE.Vector3(CUT + 0.02, Y + 0.09, -0.47), home([HOLD_CUT[0] + 0.06, HOLD_CUT[1]], 0.07), back, 0.4);
        cutter.scale.setScalar(mix(1, 0.6, back)); cutter.rotation.y = back * Math.PI / 2; openCutter(0.08);
        if (back === 1) go('plug');
      }
    } else if (step === 'insert') { // nagdidikit ang mga wire, saka pumapasok ang RJ45
      spread = 1 - smooth(clock, 0, 0.6); if (clock < 0.75) drawAll();
      plug.position.x = mix(1.15, PLUG_AT, smooth(clock, 0.55, 1.4));
      if (clock > 1.55) { beep(700); go('crimp'); }
    } else if (step === 'seat') { // lalapit sa tabi, saka isusuot sa RJ45
      if (clock < 0.3) crimper.position.lerpVectors(seatFrom, BESIDE, smooth(clock, 0, 0.3));
      else crimper.position.lerpVectors(BESIDE, SEATED, smooth(clock, 0.35, 0.85));
      if (clock > 0.95) { beep(800); go('squeeze'); }
    } else if (step === 'squeeze') {
      const nudge = 0.04 * Math.sin(performance.now() / 160);
      for (const a of arrows) a.position.set(PLUG_AT + TOOL_X + a.userData.k * (0.56 + nudge), Y + 0.1, 1.22);
    } else if (step === 'click') { // bubuka, huhugutin, saka babalik sa lalagyan
      const open = smooth(clock, 0.6, 0.85), off = smooth(clock, 1, 1.45), back = clamp((clock - 1.45) / 0.7, 0, 1);
      setCrimper(1 - open);
      if (back > 0) {
        fly(crimper, BESIDE, CRIMP_HOME, back, 0.45);
        crimper.scale.setScalar(mix(1, CRIMP_SIZE, back)); crimper.rotation.y = back * Math.PI / 2;
      } else crimper.position.x = mix(SEATED.x, BESIDE.x, off);
      if (back === 1) go('done');
    }
    for (const s of scraps) {
      if (s.m.position.y <= 0.02) continue;
      s.vy -= 4 * dt;
      s.m.position.x += s.vx * dt; s.m.position.y = Math.max(0.02, s.m.position.y + s.vy * dt); s.m.position.z += s.vz * dt;
      s.m.rotation.z += dt * 5;
    }
  }

  return {
    open, close, update, aimCamera,
    get active() { return active; },
    get zoom() { return zoom; },
    // pang-test
    debug: () => ({ step, order: order.slice(), strokes, crimpK }),
    toPx: (x, z) => {
      const v = new THREE.Vector3(BENCH.x + x, TOP + Y, BENCH.z + z).project(camera);
      return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight];
    }
  };
}

// Ang item na hawak: nakabilot na cable na may RJ45 sa dulo
export function makeCableItem() {
  const g = new THREE.Group();
  const blue = lam('#2f7de1');
  for (let i = 0; i < 2; i++) mesh(new THREE.TorusGeometry(0.19 + i * 0.02, 0.032, 8, 28), blue, 0, -0.2, (i - 0.5) * 0.06, g).rotation.y = Math.PI / 2;
  const lead = mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.3, 8), blue, 0, -0.01, 0.17, g);
  lead.rotation.x = Math.PI / 2;
  const end = makeFilledPlug(); end.scale.setScalar(0.65); end.rotation.y = -Math.PI / 2; end.position.set(0, -0.01, 0.52); g.add(end);
  return g;
}
