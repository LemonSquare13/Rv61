import * as THREE from './three.js';
let mod = null; // may laman lang kung binigyan ng server (tingnan ang loadMod)
import { BENCH, createBench, makeCableItem, makeCableIcon } from './cable.js';
import { OFFLINE } from './mode.js';
import { bake, mergeGeos } from './batch.js';
import { createStickers } from './sticker.js';
import { createCustomEmotes } from './custom.js';

let renderer;
try {
  renderer = new THREE.WebGLRenderer({ antialias: (() => { try { return localStorage.getItem('graphics') === 'medium'; } catch { return false; } })(), alpha: true });
} catch (error) {
  document.body.innerHTML = '<div style="position:fixed;inset:0;display:grid;place-content:center;gap:16px;padding:24px;text-align:center;background:#222;color:#fff;font:18px sans-serif"><p>Hindi mabuksan ang 3D (WebGL) sa browser na ito.<br>Subukan ang Chrome o Safari, o isara ang ibang tab.</p><button onclick="location.reload()" style="padding:12px;font:inherit">Subukan ulit</button></div>';
  throw error;
}
renderer.domElement.addEventListener('webglcontextlost', e => { e.preventDefault(); const m = document.getElementById('msg'); m.textContent = 'Naputol ang graphics. Sandali lang, o i-refresh ang page.'; m.hidden = false; });
renderer.domElement.addEventListener('webglcontextrestored', () => { document.getElementById('msg').hidden = true; });
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.shadowMap.autoUpdate = false; // ina-update kada ilang frame lang (tingnan ang render loop)
let shadowEvery = 2, shadowFrame = 0;
renderer.setPixelRatio(Math.min(devicePixelRatio, matchMedia('(pointer: coarse)').matches ? 1.5 : 2));
document.body.appendChild(renderer.domElement);
const scene = new THREE.Scene();
scene.fog = new THREE.Fog('#cdeeff', 55, 165);
const camera = new THREE.PerspectiveCamera(65, 1, 0.1, 200);
function resize() {
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize); resize();

const hemi = new THREE.HemisphereLight('#d6efff', '#8a9a5b', 1.7);
scene.add(hemi);
const sun = new THREE.DirectionalLight('#fff0d0', 2.1);
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
sun.shadow.normalBias = 0.04;
Object.assign(sun.shadow.camera, { left: -22, right: 22, top: 22, bottom: -22 });
scene.add(sun, sun.target);

// ----- Low-res na texture sa malayo (on/off sa ☰ menu) -----
// Habang lumalayo ang pixel, mas maliit na mipmap ang binabasa. Malinaw pa rin sa malapit.
const farLow = { value: 0 };
THREE.ShaderChunk.map_pars_fragment += '\nuniform float farLow;';
THREE.ShaderChunk.map_fragment = THREE.ShaderChunk.map_fragment.replace('texture2D( map, vMapUv )',
  'texture2D( map, vMapUv, farLow * 3.0 * smoothstep( 10.0, 28.0, 1.0 / gl_FragCoord.w ) )');
THREE.Material.prototype.onBeforeCompile = shader => { shader.uniforms.farLow = farLow; };
THREE.SpriteMaterial.prototype.onBeforeCompile = () => {}; // pangalan, chat, at glow: laging malinaw

// Sharp-edged canvas textures give everything the pixel-block look
function canvasTexture(w, h, paint) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  paint(c.getContext('2d'));
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
function speckle(shades, size = 8) {
  const t = canvasTexture(size, size, g => {
    for (let x = 0; x < size; x++) for (let y = 0; y < size; y++) {
      g.fillStyle = shades[Math.floor(Math.random() * shades.length)];
      g.fillRect(x, y, 1, 1);
    }
  });
  t.magFilter = THREE.NearestFilter;
  return t;
}
const grain = speckle(['#ffffff', '#f4f4f4', '#e9e9e9', '#dddddd']);

function box(w, h, d, color, x, y, z, parent = scene) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshLambertMaterial({ color, map: grain }));
  m.position.set(x, y, z);
  m.castShadow = m.receiveShadow = true;
  parent.add(m);
  return m;
}

// ----- Floating grass island -----
const blocks = [{ mesh: box(80, 1, 80, '#ffffff', 0, -0.5, 0), w: 80, d: 80 }];
// Grass is painted once when the game opens: soft light and dark patches, pixel grain, then tiny blades.
// One tile covers GRASS_TILE units (16 pixels per block) and wraps at the edges so there are no seams.
const GRASS_TILE = 16;
const grass = canvasTexture(256, 256, g => {
  const lattice = n => {
    const v = Array.from({ length: n * n }, Math.random), at = (x, y) => v[(y % n) * n + (x % n)];
    return (x, y) => {
      const fx = x * n / 256, fy = y * n / 256, ix = Math.floor(fx), iy = Math.floor(fy);
      const ease = t => t * t * (3 - 2 * t), u = ease(fx - ix), w = ease(fy - iy);
      return (at(ix, iy) * (1 - u) + at(ix + 1, iy) * u) * (1 - w) + (at(ix, iy + 1) * (1 - u) + at(ix + 1, iy + 1) * u) * w;
    };
  };
  const broad = lattice(5), fine = lattice(20);
  const shades = ['#5fa83a', '#67b23f', '#70bc45', '#79c54b', '#84ce53', '#90d65c'];
  const dot = (x, y, color) => { g.fillStyle = color; g.fillRect(x & 255, y & 255, 1, 1); };
  for (let x = 0; x < 256; x++) for (let y = 0; y < 256; y++) {
    const tone = broad(x, y) * 0.5 + fine(x, y) * 0.25 + Math.random() * 0.35;
    dot(x, y, shades[Math.max(0, Math.min(5, Math.floor((tone - 0.24) * 10)))]);
  }
  for (let i = 0; i < 2600; i++) { // blades: dark root, bright tip
    const x = Math.floor(Math.random() * 256), y = Math.floor(Math.random() * 256), lean = Math.floor(Math.random() * 3) - 1;
    dot(x, y + 2, '#4f9431'); dot(x, y + 1, '#68b53e'); dot(x + lean, y, Math.random() < 0.3 ? '#b4e872' : '#9bdc62');
  }
});
grass.magFilter = THREE.NearestFilter;
grass.anisotropy = 8; // stays sharp when seen at a low angle
grass.wrapS = grass.wrapT = THREE.RepeatWrapping;
grass.repeat.set(80 / GRASS_TILE, 80 / GRASS_TILE);
const turf = new THREE.MeshLambertMaterial({ map: grass });
const soil = new THREE.MeshLambertMaterial({ color: '#9b6b43', map: grain });
blocks[0].mesh.material = [soil, soil, turf, soil, soil, soil];
blocks[0].mesh.castShadow = false;
for (const [w, h, y, color] of [[76, 4, -3, '#8a5c39'], [66, 4, -7, '#8d8f96'], [50, 5, -11.5, '#777a82'], [28, 6, -17, '#64676f']])
  box(w, h, w, color, 0, y, 0).castShadow = false;

// Debug on/off: bawat isa may sariling grupo at mga harang (solids)
const zones = { tree: new THREE.Group(), picnic: new THREE.Group(), pool: new THREE.Group(), house: new THREE.Group(), lamp: new THREE.Group(), path: new THREE.Group() };
scene.add(...Object.values(zones));
const zoneSolids = { tree: [], picnic: [], pool: [], house: [], lamp: [], path: [] }, zoneOff = new Set(), offSolids = new Set();
// Flat decorations (no collision, so walking is unchanged)
const flat = (w, d, color, x, z, y = 0.02) => { box(w, 0.04, d, color, x, y, z).castShadow = false; };
// ----- Daanang bato (cobblestone) at sahig na tabla -----
function pixelMap(w, h, paint) {
  const t = canvasTexture(w, h, paint);
  t.magFilter = THREE.NearestFilter; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8;
  return t;
}
const cobble = pixelMap(64, 64, g => {
  g.fillStyle = '#766b59'; g.fillRect(0, 0, 64, 64);
  const rows = [[20, 14, 17, 13], [15, 21, 12, 16], [18, 16, 18, 12], [13, 19, 15, 17]];
  rows.forEach((widths, row) => {
    let x = [0, 9, 4, 13][row];
    for (const w of widths) {
      const color = ['#d8ccb2', '#c9bda3', '#e2d8c0', '#bdb29c', '#d3c2a0'][Math.floor(Math.random() * 5)];
      for (const at of [x, x - 64]) {
        const y = row * 16 + 1;
        const stone = (c, dx, dy, sw, sh) => { g.fillStyle = c; g.fillRect(at + dx + 1, y + dy, sw, sh); };
        stone(color, 1, 0, w - 4, 14); stone(color, 0, 1, w - 2, 12);
        stone('#f1eadb', 2, 1, w - 6, 1); stone('#998d77', 2, 12, w - 6, 1);
        for (let i = 0; i < 9; i++) stone('#00000018', 2 + Math.floor(Math.random() * (w - 6)), 3 + Math.floor(Math.random() * 8), 1, 1);
      }
      x += w;
    }
  });
});
function paved(w, d, x, z, base, tileW, tileD, y = 0.025) {
  const map = base.clone(); map.repeat.set(w / tileW, d / tileD); map.needsUpdate = true;
  const m = box(w, 0.04, d, '#ffffff', x, y, z);
  m.material = new THREE.MeshLambertMaterial({ map }); m.castShadow = false;
}
const pathFrom = scene.children.length;
paved(3.6, 19, 0, -2.5, cobble, 2, 2);        // pangunahing daan
paved(16.1, 1.8, 9.85, 0.2, cobble, 2, 2);    // liko papunta sa bahay (lampas sa bangko)
paved(1.8, 4.3, 17, -2.85, cobble, 2, 2);     // hanggang pinto
// Mga batong gilid ng daan
{
  const edges = [];
  const line = (x1, z1, x2, z2) => {
    const n = Math.round(Math.hypot(x2 - x1, z2 - z1) / 0.48);
    for (let i = 0; i < n; i++) edges.push([x1 + (x2 - x1) * (i + 0.5) / n, z1 + (z2 - z1) * (i + 0.5) / n, x1 === x2]);
  };
  line(-1.92, -12, -1.92, 7); line(1.92, -12, 1.92, -0.8); line(1.92, 1.2, 1.92, 7);
  line(1.92, 1.22, 18.02, 1.22); line(1.92, -0.82, 15.98, -0.82);
  line(15.98, -4.9, 15.98, -0.82); line(18.02, -4.9, 18.02, 1.22);
  const curbs = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshLambertMaterial({ map: grain }), edges.length);
  const o = new THREE.Object3D(), tones = ['#a9a296', '#948d82', '#bab3a5'].map(c => new THREE.Color(c));
  edges.forEach(([x, z, alongZ], i) => {
    const len = 0.36 + Math.random() * 0.08, tall = 0.09 + Math.random() * 0.05;
    o.position.set(x, tall / 2, z); o.scale.set(alongZ ? 0.22 : len, tall, alongZ ? len : 0.22); o.updateMatrix();
    curbs.setMatrixAt(i, o.matrix); curbs.setColorAt(i, tones[i % 3]);
  });
  curbs.castShadow = curbs.receiveShadow = true; scene.add(curbs);
}
zones.path.add(...scene.children.slice(pathFrom));
const deckMap = pixelMap(64, 64, g => {
  for (let row = 0; row < 4; row++) {
    g.fillStyle = ['#b98a58', '#ad7d4d', '#c29462', '#b28353'][row]; g.fillRect(0, row * 16, 64, 16);
    g.fillStyle = '#00000022';
    for (let i = 0; i < 14; i++) g.fillRect(Math.random() * 56 | 0, row * 16 + 2 + (Math.random() * 12 | 0), 4 + (Math.random() * 8 | 0), 1);
    g.fillStyle = '#5d3d22'; g.fillRect(0, row * 16, 64, 1); g.fillRect((row * 23 + 7) % 64, row * 16, 1, 16);
  }
});
paved(17, 4, 0, -14, deckMap, 4, 2, 0.02);

// Grass tufts and flowers, drawn in one call per kind
const plants = []; // tinatago pag Low grass
const spot = new THREE.Object3D();
function scatter(count, w, h, color, lift) {
  const m = new THREE.InstancedMesh(new THREE.BoxGeometry(w, h, w), new THREE.MeshLambertMaterial({ color }), count);
  for (let i = 0; i < count; i++) {
    let x, z;
    do { x = Math.random() * 76 - 38; z = Math.random() * 76 - 38; }
    while ((x > 8.8 && x < 18.3 && z > -5.2 && z < 1.5) || (Math.abs(x) < 9 && z > -18 && z < 9) || (x > -23 && x < -3.4 && z > 6 && z < 16.5));
    spot.position.set(x, lift, z); spot.rotation.y = Math.random() * 3; spot.updateMatrix();
    m.setMatrixAt(i, spot.matrix);
  }
  m.receiveShadow = true;
  scene.add(m);
  plants.push(m);
}
// Tufts: each is a few thin blades of different heights and greens, leaning outward
{
  const blades = new THREE.InstancedMesh(new THREE.BoxGeometry(0.07, 1, 0.07).translate(0, 0.5, 0), new THREE.MeshLambertMaterial(), 900 * 4);
  const greens = ['#4e9a30', '#5fae3a', '#74c146', '#8fd156'].map(c => new THREE.Color(c));
  for (let t = 0, n = 0; t < 900; t++) {
    let x, z;
    do { x = Math.random() * 76 - 38; z = Math.random() * 76 - 38; }
    while ((x > 8.8 && x < 18.3 && z > -5.2 && z < 1.5) || (Math.abs(x) < 9 && z > -18 && z < 9) || (x > -23 && x < -3.4 && z > 6 && z < 16.5));
    for (let k = 0; k < 4; k++, n++) {
      const turn = k * Math.PI / 2 + Math.random(), tall = 0.16 + Math.random() * 0.24;
      spot.position.set(x + Math.cos(turn) * 0.09, 0, z + Math.sin(turn) * 0.09);
      spot.rotation.set(Math.sin(turn) * 0.3, 0, -Math.cos(turn) * 0.3);
      spot.scale.set(1, tall, 1); spot.updateMatrix();
      blades.setMatrixAt(n, spot.matrix);
      blades.setColorAt(n, greens[Math.floor(Math.random() * greens.length)]);
    }
  }
  spot.rotation.set(0, 0, 0); spot.scale.set(1, 1, 1);
  blades.receiveShadow = true;
  scene.add(blades);
  plants.push(blades);
}
for (const color of ['#ffffff', '#ffd23f', '#ff6b8b', '#9d7bff']) scatter(45, 0.24, 0.2, color, 0.26);

// ----- Pixel textures ng bahay at puno (maputi, para ang kulay ng block ang lumabas) -----
function pixels(shade) {
  const t = canvasTexture(16, 16, g => {
    for (let x = 0; x < 16; x++) for (let y = 0; y < 16; y++) {
      const v = Math.round(Math.min(255, shade(x, y) + Math.random() * 14 - 7));
      g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(x, y, 1, 1);
    }
  });
  t.magFilter = THREE.NearestFilter; t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
const siding = pixels((x, y) => y % 4 === 3 ? 205 : y % 4 === 0 ? 255 : 243);
const shingles = pixels((x, y) => y % 4 === 3 ? 165 : (x + (y >> 2) * 3) % 6 === 0 ? 190 : 225 + (y % 4) * 12);
const stone = pixels((x, y) => y % 8 === 7 || (x + (y >> 3) * 4) % 8 === 7 ? 150 : 232);
const bark = pixels((x, y) => [255, 225, 180, 240, 205][(x + (y >> 3)) % 5]);
const foliage = pixels(() => [255, 255, 232, 210, 165][Math.floor(Math.random() * 5)]);
// ulit-ulitin ang texture ayon sa laki ng block para hindi banat
function skin(m, map) {
  const { width: w, height: h, depth: d } = m.geometry.parameters, uv = m.geometry.attributes.uv;
  [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]].forEach(([u, v], f) => {
    for (let i = f * 4; i < f * 4 + 4; i++) uv.setXY(i, uv.getX(i) * u, uv.getY(i) * v);
  });
  m.material.map = map;
  return m;
}

// ----- Medium graphics: mas detalyadong balat at dahon ng puno -----
const treeSkins = []; // [material, orihinal na texture]
function treeSkin(m, map) { treeSkins.push([m.material, map]); return skin(m, map); }
let barkHD;
function makeTreeHD() {
barkHD = canvasTexture(64, 64, g => {
  g.fillStyle = '#e8e1da'; g.fillRect(0, 0, 64, 64);
  for (let i = 0; i < 80; i++) { // hibla at bitak; inuulit sa taas para walang dugtong
    const x = Math.random() * 64, y = Math.random() * 64, h = 10 + Math.random() * 26, bend = Math.random() * 6 - 3;
    g.strokeStyle = ['#ffffff', '#f3e9dc', '#b3a79a', '#75695f'][i % 4]; g.lineWidth = 1 + Math.random() * 2;
    for (const dy of [0, -64]) { g.beginPath(); g.moveTo(x, y + dy); g.quadraticCurveTo(x + bend, y + dy + h / 2, x, y + dy + h); g.stroke(); }
  }
  for (const [x, y] of [[18, 20], [46, 46]]) // mata ng kahoy
    for (const [r, c] of [[7, '#8b7d70'], [4.5, '#dcd2c6'], [2, '#6b5d52']]) { g.fillStyle = c; g.beginPath(); g.ellipse(x, y, r * 0.65, r, 0, 0, 7); g.fill(); }
});
barkHD.wrapS = barkHD.wrapT = THREE.RepeatWrapping; barkHD.anisotropy = 4;
}

// ----- Trees -----
const treeSpots = [], crowns = [], leafGeo = new THREE.BoxGeometry(1, 1, 1);
const leafPaint = new THREE.MeshLambertMaterial({ vertexColors: true }); // buong kulay, walang dahon-dahon
const leafShades = ['#2b7a39', '#37943f', '#4cad47', '#6fc24e', '#a3d95c'].map(c => new THREE.Color(c));
function branch(from, to, thick) {
  const a = new THREE.Vector3(...from), b = new THREE.Vector3(...to);
  const m = treeSkin(box(thick, thick, a.distanceTo(b), '#7a4e33', 0, 0, 0), bark);
  m.position.copy(a).lerp(b, 0.5); m.lookAt(b);
}
// clumps are [x, y, z, radius] measured from the ground at the trunk
function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0; [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
function tree(x, z, height, clumps) {
  const first = scene.children.length;
  // puno na paliit paitaas, may malapad na paanan at mga guhit ng balat
  for (const [w, part, at] of [[0.95, 0.3, 0.15], [0.8, 0.4, 0.5], [0.66, 0.3, 0.85]])
    treeSkin(box(w, height * part, w, '#805235', x, height * at, z), bark);
  const bits = []; // [w, h, d, color, x, y, z]
  treeSkin(box(1.15, 0.4, 1.15, '#6b442c', x, 0.2, z), bark);
  treeSkin(box(0.55, 0.9, 0.55, '#805235', x, height + 0.4, z), bark);
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { // ugat na pababa
    treeSkin(box(dx ? 0.4 : 0.36, 0.24, dz ? 0.4 : 0.36, '#6b442c', x + dx * 0.68, 0.12, z + dz * 0.68), bark);
    bits.push([dx ? 0.34 : 0.22, 0.1, dz ? 0.34 : 0.22, '#6b442c', x + dx * 1.03, 0.05, z + dz * 1.03]);
  }
  for (const [y, side] of [[0.35, 0.1], [0.55, -0.18], [0.72, 0.14]]) // bukol sa balat
    bits.push([0.14, 0.24, 0.05, '#5a3722', x + side, height * y, z + 0.42]);
  for (let i = 0; i < 14; i++) { // damo at bulaklak sa paanan
    const a = i * 2.4, r = 0.9 + Math.random() * 0.8, px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r;
    bits.push([0.09, 0.22, 0.09, '#4f9e3a', px, 0.11, pz]);
    if (i % 3 === 0) bits.push([0.18, 0.14, 0.18, ['#ffffff', '#ffd23f', '#ff8fc7'][i % 9 / 3], px, 0.27, pz]);
  }
  const small = new THREE.InstancedMesh(leafGeo.clone(), new THREE.MeshLambertMaterial({ map: grain }), bits.length), tint = new THREE.Color();
  bits.forEach(([w, h, d, color, bx, by, bz], i) => {
    spot.position.set(bx, by, bz); spot.rotation.set(0, 0, 0); spot.scale.set(w, h, d); spot.updateMatrix();
    small.setMatrixAt(i, spot.matrix); small.setColorAt(i, tint.set(color));
  });
  small.castShadow = small.receiveShadow = true; small.computeBoundingSphere(); scene.add(small);
  spot.scale.set(1, 1, 1);
  const crown = new THREE.Group(); crown.position.set(x, height, z); scene.add(crown);
  crowns.push(crown);
  // estilong Roblox: dikit-dikit na bloke, iisang mesh (isang draw call) bawat puno
  const chunks = []; // [x, y, z, lapad, taas, shade]
  clumps.forEach(([cx, cy, cz, r], k) => {
    if (cx || cz) branch([x, height - 0.3, z], [x + cx, cy, z + cz], 0.24);
    const y = cy - height, tone = k % 2;
    chunks.push([cx, y, cz, r * 1.7, r * 1.05, 1 + tone], [cx, y + r * 0.7, cz, r * 1.15, r * 0.5, 2 + tone], [cx, y - r * 0.65, cz, r * 1.25, r * 0.35, tone]);
  });
  const leaves = new THREE.Mesh(mergeGeos(chunks.map(([bx, by, bz, w, h, shade]) => {
    spot.position.set(bx, by, bz); spot.rotation.set(0, 0, 0); spot.scale.set(w, h, w); spot.updateMatrix();
    return { geo: leafGeo, matrix: spot.matrix.clone(), color: leafShades[shade] };
  })), leafPaint);
  crown.userData.chunks = chunks;
  spot.rotation.set(0, 0, 0); spot.scale.setScalar(1);
  leaves.castShadow = leaves.receiveShadow = true;
  crown.add(leaves);
  treeSpots.push([x, z, scene.children.slice(first)]);
  return crown;
}
const TREE = { x: -13, z: -9, half: 0.6 };
const appleTree = tree(TREE.x, TREE.z, 2.8, [[0, 4.6, 0, 2.1], [-1.7, 3.7, 0.7, 1.3], [1.8, 4.1, -0.9, 1.4], [0.3, 3.5, -1.8, 1.2], [0, 5.9, 0, 1.3]]);
for (const [x, y, z] of [[-1.1, 4.1, 1.85], [0.8, 4.7, 1.95], [2.1, 4.9, 0.3], [-2.5, 3.5, 1.6], [-1.8, 5, -0.6], [2.9, 3.9, -0.6], [0.4, 3, -2.9], [0.2, 6.1, 1.25]])
{ // itulak palabas hanggang lumitaw sa labas ng mga bloke
  let ax = x, az = z;
  const ay = y - 2.8, buried = () => appleTree.userData.chunks.some(([cx, cy, cz, w, h]) => Math.abs(ax - cx) < w / 2 && Math.abs(ay - cy) < h / 2 && Math.abs(az - cz) < w / 2);
  while (buried()) { ax *= 1.04; az *= 1.04; }
  box(0.38, 0.38, 0.38, '#ff3b3b', ax, ay, az, appleTree);
}

// ----- Village -----
const solids = [[TREE.x, TREE.z, TREE.half, TREE.half]]; // x, z, half width, half depth
zoneSolids.tree.push(solids[0]);
const solid = (w, h, d, color, x, y, z) => { box(w, h, d, color, x, y, z); solids.push([x, z, w / 2, d / 2]); };
const houseSkins = [], lowRoof = [];
const houseSkin = (m, map) => { houseSkins.push([m.material, map]); return skin(m, map); };
const houseFrom = scene.children.length, houseSolidFrom = solids.length;
// House: walls with see-through windows and a door that opens
function wall(cx, cz, len, alongX, win) {
  const part = (off, w, y, h) => houseSkin(box(alongX ? w : 0.3, h, alongX ? 0.3 : w, '#f6e2b8', cx + (alongX ? off : 0), y, cz + (alongX ? 0 : off)), siding);
  solids.push([cx, cz, alongX ? len / 2 : 0.15, alongX ? 0.15 : len / 2]);
  if (!win) return part(0, len, 1.8, 3.6);
  const side = (len - 1.4) / 2;
  part(0, 1.4, 0.55, 1.1); part(0, 1.4, 3.05, 1.1);
  for (const k of [-1, 1]) part(k * (0.7 + side / 2), side, 1.8, 3.6);
  const bar = (w, h, y) => box(alongX ? w : 0.36, h, alongX ? 0.36 : w, '#7a4a2b', cx, y, cz);
  bar(1.5, 0.1, 1.1); bar(1.5, 0.1, 2.5);
}
wall(14.85, -5, 2.7, true, true); wall(19.15, -5, 2.7, true, true);
wall(17, -11, 7, true, true);
wall(13.65, -8, 5.7, false, true); wall(20.35, -8, 5.7, false, true);
houseSkin(box(1.6, 1.2, 0.3, '#f6e2b8', 17, 3, -5), siding); // above the door
for (const [w, y] of [[8, 3.9], [6, 4.5], [4, 5.1], [2, 5.7]]) {
  lowRoof.push(skin(box(w, 0.6, 7, '#d24b40', 17, y, -8), shingles));
  lowRoof.push(box(w + 0.1, 0.08, 7.1, '#8e2f2a', 17, y - 0.27, -8));
}
lowRoof.push(box(2.2, 0.14, 6.9, '#8e2f2a', 17, 6.05, -8)); // tuktok ng bubong
for (const z of [-4.48, -11.52]) // dingding sa tatsulok ng bubong
  for (const [w, y, h] of [[6.4, 3.94, 0.52], [4.4, 4.5, 0.6], [2.4, 5.1, 0.6]]) lowRoof.push(skin(box(w, h, 0.04, '#f6e2b8', 17, y, z), siding));
box(0.95, 0.95, 0.06, '#7a4a2b', 17, 4.55, -4.45); // bintana sa taas
box(0.68, 0.68, 0.06, '#ffe08a', 17, 4.55, -4.43).material.emissive.set('#6b4a10');
box(0.07, 0.68, 0.04, '#7a4a2b', 17, 4.55, -4.39); box(0.68, 0.07, 0.04, '#7a4a2b', 17, 4.55, -4.39);
houseSkin(box(0.7, 1.5, 0.7, '#b8624a', 18.7, 5.6, -9.6), stone); // chimney
box(0.9, 0.18, 0.9, '#5b5f66', 18.7, 6.4, -9.6);
// pundasyong bato, biga, at poste sa kanto
for (const [w, d, x, z] of [[2.7, 0.4, 14.85, -5], [2.7, 0.4, 19.15, -5], [7, 0.4, 17, -11], [0.38, 5.7, 13.65, -8], [0.38, 5.7, 20.35, -8]])
  houseSkin(box(w, 0.36, d, '#a7abb3', x, 0.18, z), stone);
for (const [w, d, x, z] of [[7, 0.38, 17, -5], [7, 0.38, 17, -11], [0.36, 5.7, 13.65, -8], [0.36, 5.7, 20.35, -8]])
  box(w, 0.2, d, '#8a5a36', x, 3.5, z);
for (const x of [13.65, 20.35]) for (const z of [-5, -11]) houseSkin(box(0.44, 3.62, 0.44, '#8a5a36', x, 1.81, z), bark);
box(2, 0.08, 0.6, '#b9bcc2', 17, 0.04, -4.58); // baitang sa pinto
// shutters at paso ng bulaklak sa bawat bintana: [x, z, pahalang, palabas]
for (const [cx, cz, alongX, out] of [[14.85, -5, true, 1], [19.15, -5, true, 1], [17, -11, true, -1], [13.65, -8, false, -1], [20.35, -8, false, 1]]) {
  const put = (off, depth, y, w, h, d, color) =>
    box(alongX ? w : d, h, alongX ? d : w, color, cx + (alongX ? off : depth * out), y, cz + (alongX ? depth * out : off));
  for (const k of [-1, 1]) {
    put(k * 0.73, 0, 1.8, 0.1, 1.45, 0.36, '#7a4a2b'); // hamba
    put(k * 0.99, 0.19, 1.8, 0.4, 1.4, 0.08, '#2f8f83');
    for (const y of [1.35, 1.8, 2.25]) put(k * 0.99, 0.24, y, 0.32, 0.07, 0.04, '#1f6b62');
  }
  put(0, 0.29, 0.93, 1.45, 0.22, 0.24, '#8a5a36');
  for (let i = 0; i < 7; i++) {
    put(-0.6 + i * 0.2, 0.29, 1.08, 0.17, 0.12, 0.18, '#3f9e45');
    put(-0.6 + i * 0.2, 0.31, 1.18, 0.11, 0.11, 0.11, ['#ff4d6d', '#ffd23f', '#ffffff'][i % 3]);
  }
}
flat(6.6, 5.6, '#b98a58', 17, -8, 0.04);
const door = new THREE.Group(); door.position.set(16.2, 0, -5); scene.add(door);
houseSkin(box(1.6, 2.4, 0.15, '#8d5530', 0.8, 1.2, 0, door), bark);
for (const x of [0.45, 1.05]) for (const y of [0.65, 1.7]) box(0.42, 0.8, 0.19, '#6e4024', x, y, 0, door);
box(0.15, 0.15, 0.3, '#ffc93c', 1.35, 1.2, 0, door);
const doorSolid = [17, -5, 0.8, 0.15];
// Collision for the door panel once it has swung inward, so nobody walks through it
const leafSolid = [999, -5.8, 0.08, 0.8];
solids.push(doorSolid, leafSolid);
zones.house.add(...scene.children.slice(houseFrom));
zoneSolids.house.push(...solids.slice(houseSolidFrom));
let doorOpen = false, doorAuto = false, doorForce = null, doorSwing = 1;
// Iisa lang ang basket; ang server ang may alam kung sino ang may dala
let basket = { holder: null, held: false, x: -9.4, y: 0.06, z: 8.6 };
// ----- Medium graphics: mas detalyadong bahay (walang dagdag na collision) -----
const houseHD = new THREE.Group(); zones.house.add(houseHD);
const doorHD = new THREE.Group(); door.add(doorHD);
const roofFlat = new THREE.Group(); houseHD.add(roofFlat); // patag na bubong na may iginuhit na tisa
function buildHouseHD() {
  const map64 = paint => { const t = canvasTexture(64, 64, paint); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; return t; };
  const courses = (rows, cols, mortar, tones) => map64(g => {
    g.fillStyle = mortar; g.fillRect(0, 0, 64, 64);
    const h = 64 / rows, w = 64 / cols;
    for (let r = 0; r < rows; r++) for (let c = -1; c < cols; c++) {
      const x = c * w + (r % 2) * w / 2;
      g.fillStyle = tones[(r * 3 + c + 4) % tones.length]; g.fillRect(x + 1, r * h + 1, w - 2, h - 2);
      g.fillStyle = '#ffffff90'; g.fillRect(x + 1, r * h + 1, w - 2, 1);
      g.fillStyle = '#00000025'; g.fillRect(x + 1, (r + 1) * h - 3, w - 2, 2);
    }
  });
  const boards = courses(5, 1, '#a99c88', ['#ffffff', '#f4efe6', '#faf6ee']);
  const blocksHD = courses(4, 2, '#6f6f6f', ['#ffffff', '#dcdcdc', '#c8c8c8']);
  const bricks = courses(8, 4, '#d8cfc4', ['#ffffff', '#d9b9a8', '#eed6c8']);
  const hdFor = new Map([[siding, boards], [stone, blocksHD], [bark, barkHD]]);
  for (const h of houseSkins) h.push(h[0].color.getHexString() === 'b8624a' ? bricks : hdFor.get(h[1]));

  const add = (w, h, d, color, x, y, z, parent = houseHD) => box(w, h, d, color, x, y, z, parent);
  // bubong: dalawang dalisdis na may patong-patong na tisa
  const run = 4.25, rise = 2.95, len = Math.hypot(run, rise), tilt = Math.atan2(rise, run);
  const reds = ['#d24b40', '#c4423a', '#dc5a4a', '#b93c35'].map(c => new THREE.Color(c));
  for (const k of [-1, 1]) {
    add(len, 0.12, 7, '#8e2f2a', 17 + k * run / 2, 3.65 + rise / 2 - 0.04, -8).rotation.z = -k * tilt;
    for (const z of [-4.48, -11.52]) add(len + 0.05, 0.2, 0.07, '#f4ead8', 17 + k * run / 2, 3.65 + rise / 2, z).rotation.z = -k * tilt;
    add(0.1, 0.66, 6, '#f6e2b8', 17 + k * 3.35, 3.9, -8);
    for (let z = -10.6; z < -5; z += 0.9) add(0.55, 0.12, 0.14, '#6e4a2e', 17 + k * 3.75, 3.82, z).rotation.z = -k * tilt;
  }
  const tileMap = canvasTexture(256, 256, c => {
    const w = 256 / 9, h = 256 / 16; // pahiga = hanay mula sa ibaba, pababa = tisa
    for (let row = 0; row < 9; row++) for (let i = 0; i < 16; i++) {
      const x = row * w, y = i * h;
      c.fillStyle = '#' + reds[(row * 5 + i * 3 + (i >> 2)) % 4].getHexString(); c.fillRect(x, y, w, h);
      c.globalCompositeOperation = 'multiply'; c.drawImage(grain.image, x, y, w, h); c.globalCompositeOperation = 'source-over';
      c.fillStyle = '#8e2f2a'; c.fillRect(x, y, w, 1.2); // siwang ng tisa
      c.fillStyle = '#ffffff40'; c.fillRect(x, y, 2, h); // gilid na naiilawan
      c.fillStyle = '#00000055'; c.fillRect(x + w - 4, y, 4, h); // anino ng patong sa itaas
    }
  });
  tileMap.anisotropy = 8;
  const tileMat = new THREE.MeshLambertMaterial({ map: tileMap });
  for (const k of [-1, 1]) {
    const geo = new THREE.PlaneGeometry(len + 0.1, 6.97).rotateX(-Math.PI / 2);
    if (k > 0) for (let i = 0; i < geo.attributes.uv.count; i++) geo.attributes.uv.setX(i, 1 - geo.attributes.uv.getX(i));
    const slope = new THREE.Mesh(geo, tileMat);
    slope.position.set(17 + k * run / 2, 3.65 + rise / 2 + 0.09, -8); slope.rotation.z = -k * tilt;
    slope.receiveShadow = true; roofFlat.add(slope);
  }
  for (let i = 0; i < 15; i++) add(0.36, 0.16, 0.44, i % 2 ? '#8e2f2a' : '#a5352f', 17, 6.67, -11.3 + i * 0.47);
  const shape = new THREE.Shape([[-3.5, 3.6], [3.5, 3.6], [3.5, 4.17], [0, 6.58], [-3.5, 4.17]].map(p => new THREE.Vector2(...p)));
  for (const z of [-4.52, -11.52]) {
    const gable = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: 0.04, bevelEnabled: false }), new THREE.MeshLambertMaterial({ color: '#f6e2b8', map: boards }));
    gable.position.set(17, 0, z); gable.castShadow = gable.receiveShadow = true; houseHD.add(gable);
  }
  // tsimenea
  add(0.82, 0.12, 0.82, '#8d4a39', 18.7, 6.2, -9.6);
  for (const x of [18.55, 18.85]) add(0.2, 0.3, 0.2, '#c8704f', x, 6.62, -9.6);
  // maliit na bubong sa ibabaw ng pinto
  for (const k of [-1, 1]) {
    add(1.18, 0.1, 0.8, '#c4423a', 17 + k * 0.5, 2.92, -4.48).rotation.z = -k * 0.4;
    add(0.1, 0.1, 0.62, '#6e4a2e', 17 + k * 0.92, 2.64, -4.55);
    add(0.1, 0.5, 0.1, '#6e4a2e', 17 + k * 0.92, 2.42, -4.82);
    // hamba ng pinto at parol sa gilid
    add(0.14, 2.5, 0.42, '#f4ead8', 17 + k * 0.89, 1.25, -5);
    add(0.08, 0.08, 0.3, '#2b2f36', 17 + k * 1.14, 2.14, -4.74);
    add(0.2, 0.28, 0.2, '#ffd978', 17 + k * 1.14, 1.93, -4.62).material.emissive.set('#a06a14');
    for (const y of [1.77, 2.1]) add(0.26, 0.06, 0.26, '#2b2f36', 17 + k * 1.14, y, -4.62);
  }
  add(1.92, 0.14, 0.42, '#f4ead8', 17, 2.47, -5);
  // kornisa sa ibabaw ng bintana
  for (const [x, , z, alongX] of [[14.85, 0, -5, true], [19.15, 0, -5, true], [17, 0, -11, true], [13.65, 0, -8, false], [20.35, 0, -8, false]]) add(alongX ? 1.75 : 0.46, 0.14, alongX ? 0.46 : 1.75, '#f4ead8', x, 2.62, z);
  // mga batong nakausli sa pundasyon
  for (let i = 0; i < 14; i++) {
    const x = 13.9 + i * 0.47;
    for (const z of [-4.8, -11.2]) if (z < -5 || Math.abs(x - 17) > 1) add(0.4, 0.2 + (i % 3) * 0.04, 0.08, i % 2 ? '#b9bdc4' : '#969aa2', x, 0.13, z);
  }
  // alpombra
  add(3, 0.02, 2.2, '#f4ead8', 17, 0.07, -7.3); add(2.7, 0.02, 1.9, '#b8433b', 17, 0.08, -7.3);
  // detalye ng pinto: bisagra at korona ng Pasko (sumasabay sa pagbukas)
  for (const z of [-0.11, 0.11]) {
    for (const y of [0.3, 2.22]) add(0.7, 0.08, 0.03, '#2b2f36', 0.36, y, z, doorHD);
    const wreath = new THREE.Mesh(new THREE.TorusGeometry(0.27, 0.08, 6, 14), new THREE.MeshLambertMaterial({ color: '#2f8038', map: grain }));
    wreath.position.set(0.8, 1.78, z * 1.3); doorHD.add(wreath);
    for (const [x, y] of [[-0.09, 0], [0.09, 0], [0, -0.04]]) add(0.12, 0.1, 0.07, '#e5343f', 0.8 + x, 1.5 + y, z * 1.7, doorHD);
  }
  bake(houseHD, houseHD.children.filter(o => o !== roofFlat)); bake(doorHD, [...doorHD.children]);
}
// ----- Christmas lights around the roof -----
const bulbs = [];
const bulbColors = ['#ff3b3b', '#2ee66b', '#ffd23f', '#3fa9ff', '#ff5fd2'];
const bulbGeo = new THREE.SphereGeometry(0.1, 8, 8).scale(1, 1.45, 1);
const capGeo = new THREE.CylinderGeometry(0.055, 0.055, 0.09, 6);
const wirePaint = new THREE.MeshLambertMaterial({ color: '#14532d' });
const capPaint = new THREE.MeshLambertMaterial({ color: '#1f2937' });
const lowLights = new THREE.Group(), medLights = new THREE.Group(), allLights = new THREE.Group();
scene.add(lowLights, medLights, allLights);
const eaves = new THREE.Group(); scene.add(eaves); // ilaw sa gilid ng bubong
let lightSet = eaves;
function wire(points, radius = 0.025) {
  const curve = new THREE.CatmullRomCurve3(points, false, 'catmullrom', 0.1);
  lightSet.add(new THREE.Mesh(new THREE.TubeGeometry(curve, points.length * 4, radius, 5), wirePaint));
}
function bulbLine(x1, y1, z1, x2, y2, z2, always = false) {
  const from = new THREE.Vector3(x1, y1, z1), to = new THREE.Vector3(x2, y2, z2);
  const n = Math.max(1, Math.round(from.distanceTo(to) / 0.55));
  const points = [from];
  for (let i = 0; i < n; i++) {
    // the wire sags between hooks, and each bulb hangs from the lowest point
    const low = from.clone().lerp(to, (i + 0.5) / n); low.y -= 0.12;
    points.push(low, from.clone().lerp(to, (i + 1) / n));
    const color = new THREE.Color(bulbColors[bulbs.length % bulbColors.length]);
    bulbs.push({ at: new THREE.Vector3(low.x, low.y - 0.21, low.z), color, always, set: lightSet });
  }
  wire(points);
}
// lower edge of the roof, all four sides
bulbLine(12.95, 3.65, -4.4, 21.05, 3.65, -4.4); bulbLine(21.08, 3.65, -4.42, 21.08, 3.65, -11.58);
bulbLine(21.05, 3.65, -11.6, 12.95, 3.65, -11.6); bulbLine(12.92, 3.65, -11.58, 12.92, 3.65, -4.42);
// stepped edges going up, front and back
lightSet = lowLights;
for (const z of [-4.4, -11.6]) {
  for (const [w, top] of [[8, 4.4], [6, 5], [4, 5.6]])
    for (const k of [-1, 1]) bulbLine(17 + k * w / 2, top, z, 17 + k * (w / 2 - 1), top, z);
  bulbLine(16, 6.2, z, 18, 6.2, z);
}
lightSet = allLights;
// Ilaw sa ibabaw ng TV: nakasindi pati umaga
for (let x = -7.6; x < 7.5; x += 3.8) bulbLine(x, 9.95, -15.85, x + 3.8, 9.95, -15.85, true);
lightSet = medLights;
for (const z of [-4.4, -11.6]) for (const k of [-1, 1]) bulbLine(17 + k * 4.25, 3.65, z, 17, 6.55, z);
// Soft glow around every bulb, drawn in one call
const bulbHalo = canvasTexture(64, 64, g => {
  const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.3, 'rgba(255,255,255,0.45)'); r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r; g.fillRect(0, 0, 64, 64);
});
// Isang draw call bawat set para sa lahat ng bombilya, at isa para sa lahat ng takip
const bulbGlass = new THREE.MeshBasicMaterial({ fog: false }), bulbSpot = new THREE.Matrix4(), bulbTint = new THREE.Color();
const bulbSets = [...new Set(bulbs.map(b => b.set))].map(set => {
  const own = bulbs.filter(b => b.set === set);
  const lit = new THREE.InstancedMesh(bulbGeo, bulbGlass, own.length), caps = new THREE.InstancedMesh(capGeo, capPaint, own.length);
  own.forEach((b, i) => {
    b.lit = lit; b.i = i;
    lit.setMatrixAt(i, bulbSpot.makeTranslation(b.at.x, b.at.y, b.at.z)); lit.setColorAt(i, b.color);
    caps.setMatrixAt(i, bulbSpot.makeTranslation(b.at.x, b.at.y + 0.165, b.at.z));
  });
  set.add(lit, caps);
  return lit;
});
const glowGeo = new THREE.BufferGeometry().setFromPoints(bulbs.map(b => b.at));
glowGeo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(bulbs.length * 3), 3));
const glow = new THREE.Points(glowGeo, new THREE.PointsMaterial({ size: 0.9, map: bulbHalo, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
scene.add(glow);

// ----- Parol on top of the roof -----
zones.house.add(lowLights, medLights, eaves);
const parolFrom = scene.children.length;
const parol = new THREE.Group(); parol.position.set(17, 7.75, -4.9); scene.add(parol);
const parolParts = []; // glowing pieces and their lit color
function parolPiece(geo, color, z = 0) {
  const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color, fog: false }));
  m.position.z = z; parol.add(m);
  parolParts.push({ m, color: new THREE.Color(color) });
  return m;
}
function parolStar(outer, inner, depth) {
  const shape = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const a = Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? inner : outer;
    shape[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r);
  }
  return new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false }).translate(0, 0, -depth / 2);
}
parolPiece(parolStar(1.25, 0.52, 0.2), '#ff2d2d');
parolPiece(parolStar(0.85, 0.36, 0.26), '#ffd23f');
parolPiece(parolStar(0.45, 0.2, 0.32), '#ffffff');
parolPiece(new THREE.TorusGeometry(1.3, 0.07, 8, 48), '#2ee66b');
for (const k of [-1, 1]) // buntot
  for (let i = 0; i < 6; i++)
    parolPiece(new THREE.BoxGeometry(0.34 - i * 0.03, 0.14, 0.06), i % 2 ? '#ffd23f' : '#ff5fd2').position.set(k * (0.8 + i * 0.04), -1.15 - i * 0.17, 0);
box(0.14, 1.2, 0.14, '#8a5a3b', 17, 6.55, -4.9);
const parolGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: bulbHalo, color: '#ffc457', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
parolGlow.scale.setScalar(5); parol.add(parolGlow);
zones.house.add(...scene.children.slice(parolFrom));

// Lights are off by day; they switch on as it gets dark. The pattern changes every 4 seconds
function blinkBulbs(t) {
  const power = THREE.MathUtils.smoothstep(dayMix, 0.35, 0.7);
  const mode = Math.floor(t / 4) % 4, step = Math.floor(t * 6), colors = glowGeo.attributes.color;
  bulbs.forEach((b, i) => {
    const on = mode === 0 ? (i + Math.floor(t * 2)) % 2 === 0   // salitan
      : mode === 1 ? (i - step * 2 + 100000) % 8 < 3            // habulan
      : mode === 2 ? Math.floor(t * 2.5) % 2 === 0              // sabay-sabay
      : (i * 7 + step) % 5 < 2;                                 // kislap
    const lit = b.set.visible && (b.always || !zoneOff.has('house')) ? (b.always ? 1 : power) * (on ? 1 : 0.15) : 0;
    b.lit.setColorAt(b.i, bulbTint.copy(b.color).multiplyScalar(0.4 + 0.6 * lit)); // 0.4 = unlit glass
    colors.setXYZ(i, b.color.r * lit, b.color.g * lit, b.color.b * lit);
  });
  colors.needsUpdate = true;
  for (const m of bulbSets) m.instanceColor.needsUpdate = true;
  parolGlow.visible = power > 0;
  parolGlow.material.opacity = power * (0.6 + 0.15 * Math.sin(t * 3));
  for (const p of parolParts) p.m.material.color.copy(p.color).multiplyScalar(0.55 + 0.45 * power);
}
// ----- Kahoy na may hilatsa (V = pahaba sa ibabaw, H = pahiga sa gilid) -----
const [woodV, woodH] = [true, false].map(upright => {
  const t = canvasTexture(64, 64, g => {
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, 64, 64);
    for (let i = 0; i < 110; i++) {
      g.fillStyle = ['#e4d8cc', '#d2c0ae', '#f3ece4'][i % 3];
      const a = Math.random() * 64 | 0, b = Math.random() * 56 | 0, n = 8 + (Math.random() * 24 | 0);
      upright ? g.fillRect(a, b, 1, n) : g.fillRect(b, a, n, 1);
    }
  });
  t.magFilter = THREE.NearestFilter;
  return t;
});
function lumber(w, h, d, color, x, y, z, map = woodH) {
  const m = box(w, h, d, color, x, y, z); m.material.map = map; return m;
}
// Mesa at dalawang upuan sa loob
const tableFrom = scene.children.length, tableSolidFrom = solids.length;
solids.push([17, -9.8, 0.8, 0.5]);
lumber(1.7, 0.1, 1.1, '#a86c3a', 17, 0.86, -9.8);
box(0.45, 0.02, 1.12, '#c0453b', 17, 0.92, -9.8);
for (const k of [-1, 1]) for (const n of [-1, 1]) lumber(0.12, 0.82, 0.12, '#7a4a2b', 17 + k * 0.72, 0.41, -9.8 + n * 0.42, woodV);
for (const x of [15, 19]) {
  solids.push([x, -9.6, 0.45, 0.45]);
  for (const k of [-1, 1]) {
    lumber(0.11, 0.56, 0.11, '#7a4a2b', x + k * 0.37, 0.28, -9.23, woodV);
    lumber(0.11, 1.75, 0.11, '#7a4a2b', x + k * 0.37, 0.875, -10.03, woodV);
    box(0.15, 0.08, 0.15, '#ffc93c', x + k * 0.37, 1.79, -10.03);
  }
  lumber(0.9, 0.1, 0.92, '#a86c3a', x, 0.59, -9.6, woodV);
  box(0.76, 0.08, 0.72, '#d9534f', x, 0.68, -9.54); // kutson
  lumber(0.66, 0.16, 0.07, '#b9773c', x, 1.12, -10.03);
  lumber(0.66, 0.24, 0.07, '#b9773c', x, 1.52, -10.03);
}
zones.house.add(...scene.children.slice(tableFrom));
zoneSolids.house.push(...solids.slice(tableSolidFrom));
// Pond
// Swimming pool: moving waves, tiled floor seen through the water, sky reflection
const poolFrom = scene.children.length;
const waterTime = { value: 0 }, waterNight = { value: 0 };
// Iisang magaan na tubig sa Low at Medium: 2 triangle, simpleng kulay at guhit ng liwanag
const water = new THREE.Mesh(new THREE.PlaneGeometry(10, 8).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
  uniforms: { time: waterTime, night: waterNight },
  vertexShader: `varying vec3 wp;
    void main() { vec4 p = modelMatrix * vec4(position, 1.0); wp = p.xyz; gl_Position = projectionMatrix * viewMatrix * p; }`,
  fragmentShader: `uniform float time, night; varying vec3 wp;
    void main() {
      vec2 q = wp.xz * 2.4;
      float c = sin(q.x + sin(q.y + time * 1.4)) + sin(q.y + sin(q.x - time * 1.1));
      float f = 1.0 - max(normalize(cameraPosition - wp).y, 0.0);
      float fresnel = 0.08 + 0.8 * f * f * f;
      float line = 1.0 - min(abs(c), 1.0);
      vec3 color = mix(vec3(0.08, 0.6, 0.85), vec3(0.7, 0.87, 1.0), fresnel) + line * line * line * 0.22;
      gl_FragColor = vec4(color * mix(vec3(1.0), vec3(0.2, 0.3, 0.55), night), 0.42 + fresnel * 0.5);
    }`,
  transparent: true, depthWrite: false
}));
water.position.set(-17, -0.12, 11);
scene.add(water);
for (const [w, d, x, z] of [[10.8, 0.4, -17, 6.8], [10.8, 0.4, -17, 15.2], [0.4, 8, -22.2, 11], [0.4, 8, -11.8, 11]])
  flat(w, d, '#f4f1e8', x, z, 0.12);
for (const z of [10.6, 11.4]) { // hagdan
  box(0.08, 1.7, 0.08, '#cfd8dc', -12.15, -0.1, z); box(0.08, 0.7, 0.08, '#cfd8dc', -11.75, 0.45, z);
  box(0.48, 0.08, 0.08, '#cfd8dc', -11.95, 0.78, z);
}
for (const y of [-0.65, -0.35, -0.05]) box(0.1, 0.08, 0.8, '#cfd8dc', -12.15, y, 11);

zones.pool.add(...scene.children.slice(poolFrom));
// Dig the pool: the ground becomes four pieces around a hole, plus a tiled floor and walls
scene.remove(blocks[0].mesh); blocks.length = 0;
for (const [w, d, x, z] of [[80, 47, 0, -16.5], [80, 25, 0, 27.5], [18, 8, -31, 11], [52, 8, 14, 11]]) {
  const map = grass.clone(); map.repeat.set(w / GRASS_TILE, d / GRASS_TILE); map.needsUpdate = true;
  map.offset.set((x - w / 2) / GRASS_TILE, -(z + d / 2) / GRASS_TILE); // the four pieces line up
  const mesh = box(w, 1, d, '#ffffff', x, -0.5, z);
  mesh.material = [soil, soil, new THREE.MeshLambertMaterial({ map }), soil, soil, soil];
  mesh.castShadow = false;
  blocks.push({ mesh, w, d });
}
function tiles(w, h, d, x, y, z, across, down) {
  const map = canvasTexture(32, 32, g => {
    g.fillStyle = '#e8fbff'; g.fillRect(0, 0, 32, 32);
    g.fillStyle = '#4fc3dc'; g.fillRect(1, 1, 30, 30);
  });
  map.wrapS = map.wrapT = THREE.RepeatWrapping; map.repeat.set(across, down);
  const m = box(w, h, d, '#ffffff', x, y, z);
  m.material = new THREE.MeshLambertMaterial({ map }); m.castShadow = false;
  return m;
}
const tileFrom = scene.children.length;
blocks.push({ mesh: tiles(10, 1, 8, -17, -1.45, 11, 16, 13), w: 10, d: 8 }); // floor top is -0.95
for (const z of [7.03, 14.97]) tiles(10, 0.95, 0.06, -17, -0.475, z, 16, 2);
for (const x of [-21.97, -12.03]) tiles(0.06, 0.95, 8, x, -0.475, 11, 13, 2);
zones.pool.add(...scene.children.slice(tileFrom));
// Benches and lamp posts along the path
for (const x of [-4, 4]) {
  const back = Math.sign(x), iron = '#2b343b';
  solids.push([x, -2, 0.4, 1.2]);
  // upuang tabla
  [-0.3, -0.1, 0.1, 0.3].forEach((dx, i) =>
    lumber(0.175, 0.08, 2.4, i % 2 ? '#b9773c' : '#c8864a', x + dx, 0.66, -2, woodV));
  // sandalan na may siwang
  [0.93, 1.15, 1.37].forEach((y, i) =>
    lumber(0.08, 0.17, 2.4, i % 2 ? '#c8864a' : '#b9773c', x + back * 0.4, y, -2));
  // bakal na paa, patungan ng braso at gintong dulo
  for (const z of [-3.12, -0.88]) {
    box(0.1, 0.62, 0.1, iron, x - back * 0.34, 0.31, z);
    box(0.1, 1.5, 0.1, iron, x + back * 0.47, 0.75, z);
    box(0.82, 0.08, 0.09, iron, x + back * 0.05, 0.57, z);
    box(0.09, 0.36, 0.09, iron, x - back * 0.34, 0.8, z);
    lumber(0.88, 0.08, 0.16, '#8a5a3b', x + back * 0.03, 1.0, z, woodV);
    box(0.13, 0.13, 0.18, '#d4a84b', x - back * 0.42, 1.0, z);
    box(0.15, 0.1, 0.15, '#d4a84b', x + back * 0.47, 1.54, z);
    box(0.2, 0.06, 0.2, iron, x - back * 0.34, 0.03, z);
  }
}
const glass = [];
const lampFrom = scene.children.length, lampSolidFrom = solids.length;
for (const x of [-3, 3]) for (const z of [-10, 5]) {
  solids.push([x, z, 0.125, 0.125]);
  const dark = '#263238', gold = '#d4a84b';
  box(0.6, 0.2, 0.6, dark, x, 0.1, z); box(0.4, 0.35, 0.4, dark, x, 0.37, z);
  box(0.18, 2.5, 0.18, dark, x, 1.75, z);
  for (const y of [0.6, 1.9, 2.85]) box(0.3, 0.1, 0.3, gold, x, y, z);
  for (const k of [-1, 1]) { // palamuting braso
    box(0.3, 0.07, 0.07, dark, x + k * 0.22, 2.7, z); box(0.07, 0.22, 0.07, dark, x + k * 0.36, 2.8, z);
  }
  box(0.5, 0.1, 0.5, dark, x, 3, z);
  const pane = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.55, 0.42), new THREE.MeshBasicMaterial({ fog: false }));
  pane.position.set(x, 3.32, z); scene.add(pane); glass.push(pane);
  for (const dx of [-0.23, 0.23]) for (const dz of [-0.23, 0.23]) box(0.06, 0.58, 0.06, dark, x + dx, 3.32, z + dz);
  box(0.72, 0.1, 0.72, dark, x, 3.66, z); box(0.46, 0.14, 0.46, dark, x, 3.78, z);
  box(0.14, 0.18, 0.14, gold, x, 3.93, z);
}
zones.lamp.add(...scene.children.slice(lampFrom));
zoneSolids.lamp.push(...solids.slice(lampSolidFrom));
// More trees
for (const [x, z] of [[-26, -14], [-22, 24], [24, 14], [28, -22], [8, 27], [-30, 2]]) {
  solids.push([x, z, 0.5, 0.5]);
  zoneSolids.tree.push(solids.at(-1));
  tree(x, z, 2.6, [[0, 4.2, 0, 1.9], [-1.3, 3.4, 0.5, 1.1], [1.3, 3.5, -0.6, 1.2], [0, 5.5, 0, 1.2]]);
}
// ----- Picnic blanket, basket and grill -----
const picnicFrom = scene.children.length;
const gingham = canvasTexture(14, 11, g => {
  for (let x = 0; x < 14; x++) for (let y = 0; y < 11; y++) {
    g.fillStyle = ['#fffaf0', '#f27d7d', '#c1272d'][(x % 2) + (y % 2)]; g.fillRect(x, y, 1, 1);
  }
});
gingham.magFilter = THREE.NearestFilter;
function round(top, bottom, h, color, x, y, z, sides = 16) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(top, bottom, h, sides), new THREE.MeshLambertMaterial({ color }));
  m.position.set(x, y, z); m.castShadow = m.receiveShadow = true;
  scene.add(m);
  return m;
}
// Kumot: pinong gingham na may habi, malambot na alon sa gilid at palawit
{
  const cloth = canvasTexture(224, 176, g => {
    for (let x = 0; x < 14; x++) for (let y = 0; y < 11; y++) {
      g.fillStyle = ['#fff6e6', '#ea7371', '#b8232b'][(x % 2) + (y % 2)]; g.fillRect(x * 16, y * 16, 16, 16);
    }
    g.fillStyle = 'rgba(255,255,255,0.13)';
    for (let y = 1; y < 176; y += 4) g.fillRect(0, y, 224, 1);
    g.fillStyle = 'rgba(90,20,10,0.08)';
    for (let x = 2; x < 224; x += 4) g.fillRect(x, 0, 1, 176);
    g.strokeStyle = '#fff4d6'; g.lineWidth = 7; g.strokeRect(6, 6, 212, 164);
  });
  cloth.anisotropy = 8;
  const geo = new THREE.PlaneGeometry(6.9, 5.4, 46, 36).rotateX(-Math.PI / 2), at = geo.attributes.position;
  for (let i = 0; i < at.count; i++) {
    const x = at.getX(i), z = at.getZ(i), edge = Math.max(Math.abs(x) / 3.45, Math.abs(z) / 2.7);
    at.setY(i, edge > 0.86 ? (edge - 0.86) * 0.2 * (1 + Math.sin(x * 6) * Math.sin(z * 6 + 1)) : 0);
  }
  geo.computeVertexNormals();
  const rug = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ map: cloth, side: THREE.DoubleSide }));
  rug.position.set(-7.3, 0.062, 9.8); rug.receiveShadow = true; scene.add(rug);
  for (let k = 0; k <= 34; k++) for (const n of [-1, 1]) box(0.05, 0.02, 0.22, '#fff4d6', -10.7 + k * 0.2, 0.05, 9.8 + n * 2.8);
}
// Hugis na may sariling kulay, para sa pagkain
function shape(geo, color, x, y, z, extra) {
  const m = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ color, ...extra }));
  m.position.set(x, y, z); m.castShadow = m.receiveShadow = true;
  scene.add(m);
  return m;
}
const ball = (r, color, x, y, z) => shape(new THREE.SphereGeometry(r, 14, 10), color, x, y, z);
const hoop = (r, thick, color, x, y, z) => { const m = shape(new THREE.TorusGeometry(r, thick, 8, 32), color, x, y, z); m.rotation.x = Math.PI / 2; return m; };
// mababang mesa na may tabla at puting runner
for (let k = 0; k < 5; k++) box(2.7, 0.1, 0.31, k % 2 ? '#b9773c' : '#c8864a', -7.3, 0.5, 9.16 + k * 0.32);
for (const k of [-1, 1]) for (const n of [-1, 1]) round(0.08, 0.06, 0.42, '#8a5a3b', -7.3 + k * 1.15, 0.25, 9.8 + n * 0.6, 10);
box(0.55, 0.012, 1.62, '#fff4d6', -7.55, 0.557, 9.8);
// cake: patungan, icing na tumutulo, strawberry at tatlong kandila
round(0.14, 0.2, 0.1, '#eceff1', -8.05, 0.6, 9.8); round(0.45, 0.45, 0.04, '#ffffff', -8.05, 0.67, 9.8, 28);
round(0.35, 0.35, 0.26, '#f48fb1', -8.05, 0.82, 9.8, 28); round(0.355, 0.355, 0.04, '#fff8e1', -8.05, 0.82, 9.8, 28);
round(0.36, 0.36, 0.05, '#fffdf7', -8.05, 0.975, 9.8, 28);
for (let k = 0; k < 14; k++) {
  const a = k * Math.PI / 7;
  shape(new THREE.CapsuleGeometry(0.035, 0.02 + (k * 5 % 3) * 0.035, 4, 8), '#fffdf7', -8.05 + Math.cos(a) * 0.34, 0.94 - (k * 5 % 3) * 0.017, 9.8 + Math.sin(a) * 0.34);
}
for (let k = 0; k < 6; k++) {
  const x = -8.05 + Math.cos(k * 1.047) * 0.24, z = 9.8 + Math.sin(k * 1.047) * 0.24;
  shape(new THREE.ConeGeometry(0.065, 0.13, 10), '#e53935', x, 1.065, z).rotation.x = Math.PI;
  round(0.05, 0.03, 0.02, '#43a047', x, 1.14, z, 6);
}
for (const [dx, c] of [[-0.1, '#4fc3f7'], [0, '#ffd23f'], [0.1, '#9d7bff']]) {
  round(0.018, 0.018, 0.22, c, -8.05 + dx, 1.11, 9.8, 8);
  shape(new THREE.ConeGeometry(0.028, 0.09, 8), '#ffb300', -8.05 + dx, 1.265, 9.8, { emissive: '#ff8f00' });
}
// pizza sa tabla, may crust, pepperoni, basil at hiwa
round(0.54, 0.54, 0.04, '#a86c3a', -7.1, 0.575, 9.8, 28);
round(0.46, 0.46, 0.05, '#e0a355', -7.1, 0.62, 9.8, 28); round(0.42, 0.42, 0.02, '#ffd54f', -7.1, 0.65, 9.8, 28);
hoop(0.44, 0.045, '#d18a3f', -7.1, 0.655, 9.8);
for (let k = 0; k < 4; k++) box(0.84, 0.006, 0.014, '#c9822f', -7.1, 0.662, 9.8).rotation.y = k * Math.PI / 4;
for (let k = 0; k < 8; k++) {
  const a = k * Math.PI / 4 + 0.39, r = k % 2 ? 0.29 : 0.19;
  round(0.065, 0.065, 0.02, '#b71c1c', -7.1 + Math.cos(a) * r, 0.67, 9.8 + Math.sin(a) * r, 10);
  if (k % 3 === 0) ball(0.035, '#388e3c', -7.1 + Math.cos(a + 0.7) * 0.2, 0.67, 9.8 + Math.sin(a + 0.7) * 0.2).scale.y = 0.3;
}
// babasaging pitsel na may juice, yelo at hiwa ng dalandan
const clear = { transparent: true, opacity: 0.35, depthWrite: false };
round(0.17, 0.19, 0.4, '#ffa000', -6.3, 0.77, 9.6, 20);
shape(new THREE.CylinderGeometry(0.21, 0.21, 0.6, 20, 1, true), '#e1f5fe', -6.3, 0.86, 9.6, { ...clear, side: THREE.DoubleSide });
hoop(0.21, 0.018, '#e1f5fe', -6.3, 1.16, 9.6);
shape(new THREE.TorusGeometry(0.16, 0.03, 8, 20, Math.PI), '#b3e5fc', -6.09, 0.9, 9.6).rotation.z = -Math.PI / 2;
for (const [dx, dz] of [[-0.06, 0.03], [0.07, -0.04]]) box(0.09, 0.09, 0.09, '#e1f5fe', -6.3 + dx, 1.0, 9.6 + dz).rotation.set(0.5, 0.6, 0.3);
round(0.11, 0.11, 0.035, '#ff8f00', -6.3, 1.17, 9.8, 20).rotation.x = Math.PI / 2;
for (const [x, z] of [[-6.45, 10.2], [-6.08, 10.02]]) {
  round(0.085, 0.07, 0.17, '#ffa000', x, 0.645, z);
  shape(new THREE.CylinderGeometry(0.11, 0.085, 0.28, 16, 1, true), '#e1f5fe', x, 0.7, z, { ...clear, side: THREE.DoubleSide });
  box(0.025, 0.32, 0.025, '#e53935', x + 0.04, 0.82, z).rotation.z = -0.25;
}
// cupcake
for (const [x, z, c] of [[-7.65, 9.28, '#f8bbd0'], [-7.55, 10.33, '#b39ddb'], [-7.28, 9.23, '#80deea']]) {
  round(0.11, 0.08, 0.13, '#8d6e63', x, 0.625, z, 10);
  ball(0.115, c, x, 0.71, z).scale.y = 0.7; ball(0.065, c, x, 0.79, z); ball(0.035, '#e53935', x, 0.86, z);
}
// Basket: hinabing kahoy, may tela, pagkain at hawakan. Naka-grupo para mabuhat.
const basketModel = new THREE.Group(); basketModel.position.set(-9.4, 0.06, 8.6); scene.add(basketModel);
{
  const weave = canvasTexture(64, 32, g => {
    g.fillStyle = '#7a4a24'; g.fillRect(0, 0, 64, 32);
    for (let row = 0; row < 8; row++) for (let col = -1; col < 8; col++) {
      const x = col * 8 + (row % 2) * 4;
      g.fillStyle = '#c98d4b'; g.fillRect(x + 1, row * 4, 6, 3);
      g.fillStyle = '#e6b473'; g.fillRect(x + 2, row * 4, 4, 1);
    }
  });
  weave.magFilter = THREE.NearestFilter; weave.wrapS = THREE.RepeatWrapping; weave.repeat.set(3, 1);
  const paint = (color, extra) => new THREE.MeshLambertMaterial({ color, ...extra });
  const add = (geo, mat, x, y, z) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z); m.castShadow = m.receiveShadow = true;
    basketModel.add(m);
    return m;
  };
  const ring = (radius, thick, color, y) => add(new THREE.TorusGeometry(radius, thick, 8, 40), paint(color), 0, y, 0).rotation.x = Math.PI / 2;
  const woven = paint('#ffffff', { map: weave });
  add(new THREE.CylinderGeometry(0.7, 0.52, 0.52, 28, 1, true), woven, 0, 0.28, 0);
  add(new THREE.CylinderGeometry(0.52, 0.52, 0.04, 28), paint('#8a5a3b'), 0, 0.04, 0);
  ring(0.53, 0.045, '#8a5a3b', 0.05); ring(0.62, 0.025, '#a86f3c', 0.3);
  ring(0.71, 0.065, '#a86f3c', 0.55); ring(0.715, 0.028, '#e6b473', 0.6);
  // telang gingham sa loob, may nakalawit sa harap at likod
  const cloth = paint('#ffffff', { map: gingham, side: THREE.DoubleSide });
  add(new THREE.CircleGeometry(0.68, 28), cloth, 0, 0.53, 0).rotation.x = -Math.PI / 2;
  for (const k of [-1, 1]) {
    const flap = add(new THREE.CircleGeometry(0.34, 3, -Math.PI / 2 - Math.PI / 3, Math.PI * 2 / 3), cloth, 0, 0.62, k * 0.79);
    flap.rotation.x = -k * 0.12;
  }
  // hawakan na may balot, at pulang laso
  add(new THREE.TorusGeometry(0.69, 0.055, 8, 32, Math.PI), paint('#8a5a3b'), 0, 0.56, 0);
  for (let k = 3; k <= 9; k++) {
    const a = k * Math.PI / 12;
    add(new THREE.TorusGeometry(0.063, 0.022, 6, 12), paint('#e6b473'), Math.cos(a) * 0.69, 0.56 + Math.sin(a) * 0.69, 0)
      .rotation.set(Math.PI / 2, a, 0, 'ZXY');
  }
  for (const k of [-1, 1]) {
    add(new THREE.SphereGeometry(0.11, 10, 8), paint('#e53935'), 0.66 + k * 0.09, 0.82, 0.07).scale.set(1, 0.65, 0.45);
    add(new THREE.BoxGeometry(0.05, 0.22, 0.02), paint('#e53935'), 0.66 + k * 0.06, 0.69, 0.09).rotation.z = k * 0.35;
  }
  add(new THREE.SphereGeometry(0.055, 8, 6), paint('#b71c1c'), 0.66, 0.82, 0.1);
  // tinapay (baguette) na may hiwa
  for (const [x, z, tilt] of [[-0.36, -0.12, 0.45], [-0.18, 0.22, 0.2]]) {
    const loaf = new THREE.Group(); loaf.position.set(x, 0.86, z); loaf.rotation.z = tilt; basketModel.add(loaf);
    const crust = new THREE.Mesh(new THREE.CapsuleGeometry(0.11, 0.62, 4, 10), paint('#dc9a4e')); crust.castShadow = true; loaf.add(crust);
    for (const y of [-0.05, 0.15, 0.33]) box(0.16, 0.035, 0.03, '#f6d9a0', 0, y, 0.11, loaf).rotation.z = 0.5;
  }
  // prutas
  for (const [x, z, c] of [[0.24, -0.26, '#e53935'], [0.46, 0.04, '#8bc34a'], [0.22, 0.28, '#fb8c00']]) {
    add(new THREE.SphereGeometry(0.17, 14, 10), paint(c), x, 0.7, z);
    add(new THREE.BoxGeometry(0.025, 0.09, 0.025), paint('#5d4037'), x, 0.89, z);
    add(new THREE.SphereGeometry(0.06, 8, 6), paint('#388e3c'), x + 0.07, 0.89, z).scale.set(1.3, 0.3, 0.7);
  }
  // bote ng juice
  add(new THREE.CylinderGeometry(0.11, 0.11, 0.46, 12), paint('#ff9800'), 0.02, 0.78, -0.36);
  add(new THREE.CylinderGeometry(0.05, 0.09, 0.14, 12), paint('#ffb74d'), 0.02, 1.08, -0.36);
  add(new THREE.CylinderGeometry(0.055, 0.055, 0.06, 12), paint('#ffffff'), 0.02, 1.18, -0.36);
}
// mga plato na may tatsulok na sandwich
for (const [x, z] of [[-9.1, 11], [-5.6, 11], [-5.5, 8.7]]) {
  round(0.48, 0.38, 0.05, '#ffffff', x, 0.11, z, 28); hoop(0.45, 0.018, '#4fc3f7', x, 0.14, z);
  for (const [dx, turn] of [[-0.14, 0.2], [0.17, 3.4]])
    for (const [y, h, r, c] of [[0.17, 0.07, 0.24, '#e8b86d'], [0.22, 0.03, 0.265, '#7cb342'], [0.25, 0.03, 0.245, '#e57373'], [0.28, 0.03, 0.25, '#ffd54f'], [0.33, 0.07, 0.24, '#f0c47c']])
      round(r, r, h, c, x + dx, y, z, 3).rotation.y = turn;
}
// pakwan: kalahating bilog na hiwa sa tray
round(0.95, 0.9, 0.05, '#a86c3a', -7.35, 0.1, 11.75, 28).scale.z = 0.45;
for (let k = 0; k < 3; k++) {
  const x = -7.9 + k * 0.55;
  [[0.3, '#2e7d32', 0.14], [0.265, '#e8f5e9', 0.15], [0.23, '#ef3e4a', 0.16]].forEach(([r, c, thick]) => {
    const slice = shape(new THREE.CylinderGeometry(r, r, thick, 24, 1, false, -Math.PI / 2, Math.PI), c, x, 0.43, 11.75);
    slice.rotation.x = Math.PI / 2; // bilog sa ibaba, patag sa itaas
  });
  for (const [dx, y] of [[-0.09, 0.36], [0.02, 0.29], [0.11, 0.37]]) for (const n of [-1, 1]) ball(0.02, '#212121', x + dx, y, 11.75 + n * 0.082).scale.y = 1.5;
}
// ubas sa mangkok
round(0.3, 0.18, 0.14, '#80cbc4', -5.6, 0.16, 9.35, 24);
for (let k = 0; k < 18; k++) {
  const layer = k < 10 ? 0 : k < 16 ? 1 : 2, a = k * 2.4, r = [0.19, 0.11, 0.04][layer];
  ball(0.075, k % 3 ? '#7e57c2' : '#673ab7', -5.6 + Math.cos(a) * r, 0.25 + layer * 0.09, 9.35 + Math.sin(a) * r);
}
// mga unan na may tahi at butones
for (const [x, z, c, turn] of [[-10.1, 10, '#42a5f5', 0.2], [-7.4, 7.7, '#ffca28', -0.15], [-4.6, 9.9, '#ab47bc', -0.25]]) {
  const geo = new THREE.SphereGeometry(1, 28, 18), at = geo.attributes.position;
  const puff = v => Math.sign(v) * Math.abs(v) ** 0.5;
  for (let i = 0; i < at.count; i++) at.setXYZ(i, puff(at.getX(i)) * 0.5, at.getY(i) * 0.17 * (1 - 0.35 * Math.max(Math.abs(at.getX(i)), Math.abs(at.getZ(i))) ** 3), puff(at.getZ(i)) * 0.6);
  geo.computeVertexNormals();
  shape(geo, c, x, 0.24, z).rotation.y = turn;
  ball(0.06, '#fff4d6', x, 0.41, z).scale.y = 0.45;
}
// malaking payong na may tadyang at borlas
solids.push([-10.2, 12, 0.1, 0.1]);
zoneSolids.picnic.push(solids.at(-1));
round(0.07, 0.07, 3.5, '#a86c3a', -10.2, 1.75, 12, 10);
for (let k = 0; k < 8; k++) {
  const color = k % 2 ? '#fffaf0' : '#e53935', a = (k + 0.5) * Math.PI / 4;
  shape(new THREE.ConeGeometry(2, 0.75, 4, 1, true, k * Math.PI / 4, Math.PI / 4), color, -10.2, 3.45, 12, { side: THREE.DoubleSide });
  const flap = shape(new THREE.CircleGeometry(0.76, 16, Math.PI, Math.PI), color, -10.2 + Math.sin(a) * 1.847, 3.075, 12 + Math.cos(a) * 1.847, { side: THREE.DoubleSide });
  flap.rotation.y = a; flap.scale.y = 0.32;
  const tip = k * Math.PI / 4;
  ball(0.06, '#ffca28', -10.2 + Math.sin(tip) * 2, 3.04, 12 + Math.cos(tip) * 2);
}
ball(0.11, '#ffca28', -10.2, 3.9, 12);
// bulaklak sa plorera
round(0.08, 0.13, 0.3, '#4fc3f7', -6.55, 0.7, 9.25);
for (const [dx, y, c] of [[-0.14, 1.04, '#ff6b8b'], [0.01, 1.16, '#ffffff'], [0.15, 1.02, '#9d7bff']]) {
  box(0.022, y - 0.8, 0.022, '#388e3c', -6.55 + dx / 2, (y + 0.8) / 2, 9.25).rotation.z = -dx;
  for (let k = 0; k < 6; k++) ball(0.047, c, -6.55 + dx + Math.cos(k * 1.047) * 0.065, y, 9.25 + Math.sin(k * 1.047) * 0.065).scale.y = 0.5;
  ball(0.042, '#ffd23f', -6.55 + dx, y + 0.02, 9.25);
}
const GX = -7, GZ = 13.8;
solids.push([GX, GZ, 1.3, 0.6]);
zoneSolids.picnic.push(solids.at(-1));
for (const x of [-0.75, 0.75]) for (const z of [-0.35, 0.35]) box(0.1, 0.8, 0.1, '#263238', GX + x, 0.4, GZ + z);
for (const x of [-0.75, 0.75]) for (const z of [-0.43, 0.43]) { box(0.26, 0.26, 0.07, '#15191c', GX + x, 0.13, GZ + z); box(0.09, 0.09, 0.09, '#cfd8dc', GX + x, 0.13, GZ + z); }
box(1.6, 0.06, 0.78, '#455a64', GX, 0.34, GZ); // ilalim na patungan
box(0.55, 0.4, 0.45, '#8d6e4a', GX - 0.35, 0.57, GZ); box(0.4, 0.08, 0.32, '#212121', GX - 0.35, 0.8, GZ); // sako ng uling
box(1.8, 0.12, 1, '#37474f', GX, 0.82, GZ);
for (const k of [-1, 1]) { box(1.8, 0.28, 0.08, '#c62828', GX, 1, GZ + k * 0.46); box(0.08, 0.28, 1, '#c62828', GX + k * 0.86, 1, GZ); }
box(1.86, 0.06, 0.12, '#cfd8dc', GX, 1.14, GZ + 0.49); // hawakan
for (const x of [-0.45, 0, 0.45]) box(0.09, 0.09, 0.04, '#eceff1', GX + x, 0.96, GZ + 0.515); // pihitan
const hood = new THREE.Group(); hood.position.set(GX, 1.14, GZ - 0.5); hood.rotation.x = -0.28; scene.add(hood); // nakabukas na takip
box(1.8, 0.7, 0.1, '#b71c1c', 0, 0.35, 0, hood); box(1.6, 0.16, 0.16, '#d32f2f', 0, 0.74, 0, hood); box(0.34, 0.34, 0.04, '#eceff1', 0, 0.42, 0.07, hood);
for (const k of [-1, 1]) box(0.42, 0.08, 0.8, '#b98a58', GX + k * 1.1, 1.02, GZ); // gilid na patungan
box(0.34, 0.04, 0.5, '#ffffff', GX - 1.1, 1.08, GZ);
for (const z of [-0.14, 0, 0.14]) box(0.3, 0.11, 0.11, '#ffca28', GX - 1.1, 1.15, GZ + z); // mais
box(0.22, 0.14, 0.22, '#eceff1', GX + 1.1, 1.13, GZ - 0.15); box(0.17, 0.02, 0.17, '#5d2a12', GX + 1.1, 1.21, GZ - 0.15); // sawsawan
box(0.07, 0.18, 0.07, '#e0c097', GX + 1.1, 1.29, GZ - 0.15);
const coals = Array.from({ length: 14 }, (_, i) => {
  const m = box(0.2, 0.12, 0.3, '#ff5722', GX - 0.66 + (i % 7) * 0.22, 0.93, GZ - 0.18 + Math.floor(i / 7) * 0.36);
  m.material = new THREE.MeshBasicMaterial({ color: '#ff5722' });
  return m;
});
for (let i = 0; i < 9; i++) box(0.03, 0.03, 0.96, '#b0bec5', GX - 0.72 + i * 0.18, 1.14, GZ);
for (let i = 0; i < 4; i++) { // barbecue
  const x = GX - 0.54 + i * 0.36;
  box(0.04, 0.04, 1.15, '#e0c097', x, 1.19, GZ + 0.05);
  for (let j = 0; j < 3; j++) {
    const mz = GZ - 0.25 + j * 0.21;
    box(0.19, 0.13, 0.17, j % 2 ? '#c25a22' : '#8e3514', x, 1.23, mz);
    box(0.195, 0.02, 0.035, '#3a1606', x, 1.3, mz); // sunog na guhit
  }
}
const smoke = Array.from({ length: 18 }, () => {
  const p = new THREE.Sprite(new THREE.SpriteMaterial({ map: bulbHalo, color: '#d5d8dc', transparent: true, depthWrite: false }));
  scene.add(p);
  return p;
});

zones.picnic.add(...smoke);

// ----- Low detail pag malayo: puno at picnic -----
const radiusOf = m => { m.geometry.boundingSphere || m.geometry.computeBoundingSphere(); return m.geometry.boundingSphere.radius * Math.max(m.scale.x, m.scale.y, m.scale.z); };
function lodGroup(x, z, far, roots) {
  const small = [], leaves = [];
  for (const root of roots) if (root !== basketModel) root.traverse(o => {
    if (o.isInstancedMesh) { o.userData.full ||= o.count; leaves.push(o); }
    else if (o.isSprite || o.userData.lodSmall || (o.isMesh && radiusOf(o) < 0.6)) small.push(o); // maliliit na detalye
  });
  return { x, z, far, small: shuffle(small), leaves, low: false, t: 0, dirty: true }; // t: 0 = buo, 1 = simple
}
const picnicParts = scene.children.slice(picnicFrom);
let lodList;
function updateLOD(dt) {
  lodList ||= [...treeSpots.map(([x, z, parts]) => lodGroup(x, z, 20, parts))];
  for (const g of lodList) {
    // Low: simple pag lampas 20 bloke. Medium: lampas 28, at may natitira pang dahon
    g.low = Math.hypot(camera.position.x - g.x, camera.position.z - g.z) > (lite ? g.far : 28) + (g.low ? -2 : 2);
    const goal = g.low ? 1 : 0;
    if (g.t === goal && !g.dirty) continue;
    g.dirty = false;
    g.t = g.t < goal ? Math.min(goal, g.t + dt / 1.5) : Math.max(goal, g.t - dt / 1.5); // paunti-unti, mga 2 segundo
    const gone = Math.round(g.t * g.small.length);
    g.small.forEach((o, i) => o.visible = i >= gone);
    for (const m of g.leaves) { m.count = Math.round((1 - g.t) * m.userData.full); m.visible = m.count > 0; }
  }
}

// Leaves sway in the breeze; lamp glass is pale by day and warm at night
const paneDay = new THREE.Color('#b9cdd3'), paneNight = new THREE.Color('#fff0b0');
function updateScenery(t) {
  if (!zoneOff.has('picnic')) smoke.forEach((p, i) => { // each puff rises, grows and fades, then starts again
    const life = (t * 0.28 + i / smoke.length) % 1;
    p.position.set(GX + Math.sin(i * 2.4) * 0.45 * (1 - life) + life * life * 0.9 + Math.sin(t * 1.5 + i) * 0.12 * life, 1.3 + life * 2.8, GZ + Math.cos(i * 1.7) * 0.25);
    p.scale.setScalar(0.35 + life * 1.4);
    p.material.opacity = Math.min(1, life * 6) * (1 - life) * 0.75;
  });
  if (!zoneOff.has('picnic')) coals.forEach((c, i) => c.material.color.setHSL(0.04, 1, 0.38 + 0.18 * Math.sin(t * 5 + i * 2)));
  if (!zoneOff.has('tree')) crowns.forEach((c, i) => c.rotation.set(Math.sin(t * 0.9 + i) * 0.018, 0, Math.sin(t * 1.3 + i * 2) * 0.022));
  if (!zoneOff.has('lamp')) for (const g of glass) g.material.color.copy(paneDay).lerp(paneNight, dayMix);
}

// ----- Sky, clouds and faraway islands -----
const sky = new THREE.Mesh(new THREE.SphereGeometry(180, 24, 16), new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false,
  vertexShader: 'varying vec3 dir; void main() { dir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  uniforms: { low: { value: new THREE.Vector3(0.804, 0.933, 1.0) }, high: { value: new THREE.Vector3(0.22, 0.56, 0.93) },
    med: { value: 0 }, dark: { value: 0 }, warm: { value: 0 }, sunOn: { value: 0 }, moonOn: { value: 0 },
    sunDir: { value: new THREE.Vector3(0, 1, 0) }, moonDir: { value: new THREE.Vector3(0, 1, 0) } },
  fragmentShader: `varying vec3 dir; uniform vec3 low, high, sunDir, moonDir; uniform float med, dark, warm, sunOn, moonOn;
    void main() {
      vec3 d = normalize(dir);
      float up = clamp(d.y, 0.0, 1.0);
      vec3 c = mix(low, high, pow(up, 0.55));
      if (med > 0.5) {
        // mas malalim na bughaw sa tuktok, manipis na ulap-usok sa abot-tanaw
        c = mix(c, high * vec3(0.7, 0.8, 0.95), smoothstep(0.45, 1.0, up));
        float haze = exp(-up * 11.0);
        c = mix(c, mix(low * 1.08 + 0.04, low * 1.2, dark), haze * 0.55);
        float s = max(dot(d, sunDir), 0.0), m = max(dot(d, moonDir), 0.0);
        vec3 sunTone = mix(vec3(1.0, 0.86, 0.55), vec3(1.0, 0.48, 0.2), warm);
        c += sunTone * (pow(s, 12.0) * 0.22 + pow(s, 90.0) * 0.35) * sunOn;
        c = mix(c, vec3(1.0, 0.56, 0.3), warm * haze * pow(s, 2.0) * 0.8 * sunOn);
        c += vec3(0.35, 0.47, 0.8) * (pow(m, 14.0) * 0.16 + pow(m, 120.0) * 0.25) * moonOn;
        // dithering para walang guhit-guhit sa gradient
        c += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 255.0;
      }
      gl_FragColor = vec4(c, 1.0);
    }`
}));
sky.renderOrder = -1;
scene.add(sky);
const cloudPaint = new THREE.MeshBasicMaterial({ color: '#ffffff', vertexColors: true, fog: false });
// kulay kada mukha: maputi sa ibabaw, maasul na anino sa ilalim (gilid x, x, ibabaw, ilalim, z, z)
function cloudBox(w, h, d) {
  const g = new THREE.BoxGeometry(w, h, d);
  const faces = ['#eaf4ff', '#eaf4ff', '#ffffff', '#c3daf2', '#f4f9ff', '#f4f9ff'].map(c => new THREE.Color(c));
  g.setAttribute('color', new THREE.Float32BufferAttribute(faces.flatMap(c => Array(4).fill([c.r, c.g, c.b]).flat()), 3));
  return g;
}
const puffs = [[14, 1.8, 7, 0, 0, 0], [8, 2.2, 6, -1.5, 1.7, 0.2], [4.5, 1.8, 4.5, -2.2, 3.4, 0], [5.5, 1.7, 5, 3.6, 1.3, -0.4],
  [6, 1.4, 5, 8, 0.1, 0.5], [5, 1.3, 4.5, -8, -0.1, -0.6], [3, 1.2, 3, 11.6, -0.1, 0]].map(([w, h, d, x, y, z]) => [cloudBox(w, h, d), x, y, z]);
const cloudSpot = new THREE.Matrix4();
const cloudShapes = [1, -1].map(flip => mergeGeos(puffs.map(([geo, x, y, z]) => ({ geo, matrix: cloudSpot.makeTranslation(x * flip, y, z).clone() }))));
const clouds = Array.from({ length: 14 }, (_, i) => {
  const cloud = new THREE.Mesh(cloudShapes[i % 2], cloudPaint);
  cloud.scale.setScalar(0.7 + (i % 4) * 0.18);
  const angle = i / 14 * Math.PI * 2;
  cloud.position.set(Math.cos(angle) * (65 + Math.random() * 45), 22 + Math.random() * 20, Math.sin(angle) * (65 + Math.random() * 45));
  scene.add(cloud);
  return cloud;
});
for (const [x, y, z, k] of [[-70, -6, -55, 1.4], [62, 4, -70, 1], [80, -10, 30, 1.2], [-75, 8, 40, 0.8], [15, -4, 90, 1]]) {
  const isle = new THREE.Group();
  box(14, 2, 14, '#72c04a', 0, 0, 0, isle);
  box(11, 3, 11, '#9b6b43', 0, -2.5, 0, isle);
  box(6, 4, 6, '#777a82', 0, -6, 0, isle);
  box(1, 3, 1, '#8a5a3b', 2, 2.5, -1, isle);
  box(4, 3, 4, '#3f9e45', 2, 5, -1, isle);
  isle.traverse(o => { o.castShadow = o.receiveShadow = false; });
  bake(isle, [...isle.children]);
  isle.position.set(x, y, z); isle.scale.setScalar(k);
  scene.add(isle);
}

// ----- Big video screen -----
const SCREEN = { z: -16, w: 14, h: 7.875, y: 1.4 };
const screenMid = SCREEN.y + SCREEN.h / 2;
box(SCREEN.w + 0.6, SCREEN.h + 0.6, 0.4, '#27335c', 0, screenMid, SCREEN.z - 0.25);
for (const [w, h, x, y] of [[15.2, 0.3, 0, SCREEN.y + SCREEN.h + 0.45], [15.2, 0.3, 0, SCREEN.y - 0.45], [0.3, 8.6, -7.45, screenMid], [0.3, 8.6, 7.45, screenMid]])
  box(w, h, 0.6, '#ffc93c', x, y, SCREEN.z - 0.25);
box(0.5, SCREEN.y, 0.5, '#37474f', -5, SCREEN.y / 2, SCREEN.z - 0.25);
box(0.5, SCREEN.y, 0.5, '#37474f', 5, SCREEN.y / 2, SCREEN.z - 0.25);
// ----- Pagsamahin ang mga dekorasyong hindi gumagalaw (tingnan ang batch.js) -----
// Ang mga idadagdag sa scene pagkatapos nito (obby, player, plank...) ay hindi kasama.
{
  const keep = new Set([...blocks.map(b => b.mesh), ...lowRoof]); // tinatap na lupa, at bubong na itinatago sa Medium
  const skip = m => keep.has(m) || houseSkins.some(s => s[0] === m.material);
  // puno at picnic: hiwalay ang maliliit na detalye para maitago pa rin pag malayo (updateLOD)
  for (const parts of [...treeSpots.map(t => t[2]), picnicParts]) {
    const loose = parts.filter(o => o !== basketModel);
    const done = bake(scene, loose, { skip, small: m => radiusOf(m) < 0.6, skins: treeSkins });
    parts.splice(0, parts.length, ...parts.filter(o => o === basketModel), ...done);
  }
  zones.tree.add(...treeSpots.flatMap(t => t[2]));
  const lod = new Set([...treeSpots.flatMap(t => t[2]), ...picnicParts]);
  bake(scene, scene.children.filter(o => !lod.has(o)), { skip, skins: treeSkins });
  for (const zone of [zones.house, zones.pool, zones.lamp, zones.path]) bake(zone, [...zone.children], { skip, skins: treeSkins });
}

// Default na picture ng TV: pagbati sa Pasko na may kumukutitap na ilaw at mga sticker
const tvSnow = Array.from({ length: 90 }, () => [Math.random() * 640, Math.random() * 360, 1 + Math.random() * 2]);
const tvStickers = [ // emoji, x, y, laki, tagilid
  ['🎅', 78, 92, 40, -0.2], ['🎄', 562, 90, 40, 0.18], ['⛄', 76, 268, 40, 0.15], ['🎁', 564, 270, 40, -0.16],
  ['🔔', 170, 62, 24, 0.25], ['⭐', 470, 60, 24, -0.2], ['🍬', 162, 300, 24, -0.25], ['🦌', 478, 300, 24, 0.2],
];
function drawTv(g, step) {
  const sky = g.createLinearGradient(0, 0, 0, 360);
  sky.addColorStop(0, '#0d1b4c'); sky.addColorStop(0.55, '#7a1630'); sky.addColorStop(1, '#3d0a1c');
  g.fillStyle = sky; g.fillRect(0, 0, 640, 360);
  g.fillStyle = '#ffffff';
  for (const [x, y, r] of tvSnow) { g.beginPath(); g.arc(x, (y + step * r * 2) % 360, r, 0, 7); g.fill(); }

  g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
  const words = (text, y, size, color) => {
    g.font = `700 ${size}px Fredoka, "Trebuchet MS", sans-serif`;
    g.lineWidth = size / 5; g.strokeStyle = '#3d0a1c'; g.strokeText(text, 320, y, 500);
    g.fillStyle = color; g.fillText(text, 320, y, 500);
  };
  words('MERRY', 108, 58, '#ffffff');
  words('CHRISTMAS', 166, 66, '#ffd23f');
  words('and Happy New Year!', 228, 38, '#8dffb0');
  words('▶ Lumapit at pindutin ang E', 300, 18, '#ffffff');

  for (const [icon, x, y, size, tilt] of tvStickers) {
    g.save(); g.translate(x, y); g.rotate(tilt + (step % 4 < 2 ? 0.05 : -0.05));
    g.fillStyle = '#ffffff'; g.beginPath(); g.arc(0, 0, size * 0.85, 0, 7); g.fill();
    g.lineWidth = 3; g.strokeStyle = '#ffc93c'; g.stroke();
    g.fillStyle = '#000000'; g.font = `${size}px sans-serif`; g.fillText(icon, 0, 2);
    g.restore();
  }

  // Ilaw ilaw paikot sa gilid
  const lamps = [];
  for (let x = 16; x <= 624; x += 32) lamps.push([x, 16]);
  for (let y = 49; y < 344; y += 33) lamps.push([624, y]);
  for (let x = 624; x >= 16; x -= 32) lamps.push([x, 344]);
  for (let y = 311; y > 16; y -= 33) lamps.push([16, y]);
  lamps.forEach(([x, y], i) => {
    const color = bulbColors[i % bulbColors.length], on = (i + step) % 3 !== 0;
    g.save(); g.fillStyle = color;
    if (on) { g.globalAlpha = 0.3; g.beginPath(); g.arc(x, y, 15, 0, 7); g.fill(); } // liwanag sa paligid
    g.globalAlpha = on ? 1 : 0.35; g.beginPath(); g.arc(x, y, 8, 0, 7); g.fill();
    if (on) { g.fillStyle = '#ffffff'; g.beginPath(); g.arc(x - 2, y - 2, 2.5, 0, 7); g.fill(); }
    g.restore();
  });
}
let tvStep = 0;
const idleTexture = canvasTexture(1280, 720, g => { g.scale(2, 2); drawTv(g, 0); });
setInterval(() => {
  if (aiTest || heat || videoOn || document.hidden || !tvQuad) return;
  const xs = tvQuad.map(p => p[0]), ys = tvQuad.map(p => p[1]); // wala sa screen: huwag nang iguhit
  if (Math.max(...xs) < 0 || Math.min(...xs) > innerWidth || Math.max(...ys) < 0 || Math.min(...ys) > innerHeight) return;
  if (++tvStep % 2 && lite) return;
  drawTv(idleTexture.image.getContext('2d'), tvStep);
  idleTexture.needsUpdate = true;
}, 300);
const panelMesh = new THREE.Mesh(new THREE.PlaneGeometry(SCREEN.w, SCREEN.h), new THREE.MeshBasicMaterial({ map: idleTexture, fog: false }));
panelMesh.position.set(0, screenMid, SCREEN.z);
scene.add(panelMesh);
const idleMaterial = panelMesh.material;
panelMesh.material.onBeforeCompile = () => {}; // TV: laging malinaw
const holeMaterial = new THREE.MeshBasicMaterial({ color: 0x000000, opacity: 0, blending: THREE.NoBlending, fog: false });

let audioCtx;
function beep(...notes) {
  try {
    audioCtx ??= new AudioContext(); audioCtx.resume();
    notes.forEach((f, i) => {
      const o = audioCtx.createOscillator(), g = audioCtx.createGain(), t = audioCtx.currentTime + i * 0.08;
      o.type = 'square'; o.frequency.value = f;
      g.gain.setValueAtTime(0.04, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
      o.connect(g).connect(audioCtx.destination); o.start(t); o.stop(t + 0.13);
    });
  } catch {}
}
let coyote = 0, buffer = 0, running = false, sprintOn = false;
try { sprintOn = localStorage.getItem('sprint') === '1'; } catch {}

// ----- Blocky character (feet at y = 0) -----
const player = new THREE.Group();
scene.add(player);
box(0.9, 0.9, 0.5, '#1e88e5', 0, 1.15, 0, player);
box(0.6, 0.6, 0.6, '#ffcc80', 0, 1.9, 0, player);
box(0.1, 0.1, 0.05, '#14213d', -0.13, 1.95, 0.32, player);
box(0.1, 0.1, 0.05, '#14213d', 0.13, 1.95, 0.32, player);
box(0.24, 0.06, 0.05, '#a0522d', 0, 1.76, 0.32, player);
box(0.68, 0.2, 0.68, '#4a2f22', 0, 2.24, 0, player);
box(0.68, 0.4, 0.14, '#4a2f22', 0, 1.99, -0.29, player);
box(0.92, 0.12, 0.52, '#27335c', 0, 0.74, 0, player);
function limb(x, y, color) {
  const pivot = new THREE.Group();
  pivot.position.set(x, y, 0);
  player.add(pivot);
  box(0.35, 0.75, 0.4, color, 0, -0.35, 0, pivot);
  if (y < 1) box(0.38, 0.18, 0.5, '#f2f2f2', 0, -0.63, 0.04, pivot); // shoes
  else { // sleeves share the shirt material, so they follow the player color
    const sleeve = box(0.39, 0.32, 0.44, '#1e88e5', 0, -0.1, 0, pivot);
    sleeve.material = player.children[0].material;
    sleeve.userData.shirt = true;
  }
  return pivot;
}
const limbs = [limb(-0.23, 0.72, '#37474f'), limb(0.23, 0.72, '#37474f'),
               limb(0.65, 1.55, '#ffcc80'), limb(-0.65, 1.55, '#ffcc80')];

// ----- Tindahan ng parrot (₱0) -----
const SHOP = { x: 9, z: 3 };
let myParrot = false, myFast = false;
function parrotModel() {
  const g = new THREE.Group(); scene.add(g);
  box(0.24, 0.3, 0.22, '#2ecc40', 0, 0.2, 0, g);
  box(0.22, 0.2, 0.22, '#e53935', 0, 0.44, 0.03, g);
  box(0.08, 0.09, 0.1, '#ffb300', 0, 0.42, 0.18, g);
  for (const k of [-1, 1]) {
    box(0.04, 0.05, 0.02, '#14213d', k * 0.07, 0.48, 0.145, g);
    box(0.05, 0.08, 0.05, '#ffb300', k * 0.06, 0.03, 0, g);
  }
  box(0.1, 0.34, 0.06, '#1e88e5', 0, 0.02, -0.17, g).rotation.x = 0.6;
  g.userData.wings = [-1, 1].map(k => {
    const w = new THREE.Group(); w.position.set(k * 0.13, 0.32, 0); g.add(w);
    box(0.05, 0.26, 0.18, '#1e88e5', k * 0.02, -0.12, 0, w);
    w.userData.side = k;
    return w;
  });
  return g;
}
{
  const { x, z } = SHOP;
  solid(3, 0.95, 0.6, '#8a5a3b', x, 0.475, z + 0.6);
  box(3.2, 0.1, 0.8, '#d7a86e', x, 1, z + 0.6);
  for (const dx of [-1.5, 1.5]) for (const dz of [-0.9, 0.8]) box(0.12, 3, 0.12, '#7a4a2b', x + dx, 1.5, z + dz);
  for (let i = 0; i < 7; i++) box(0.5, 0.18, 2.3, i % 2 ? '#fffaf0' : '#e53935', x - 1.5 + i * 0.5, 3.05, z);
  // Si Aling Nena, ang tindera
  solids.push([x, z - 0.4, 0.45, 0.3]);
  box(0.9, 0.9, 0.5, '#8e44ad', x, 1.15, z - 0.4);
  box(0.6, 0.6, 0.6, '#e0ac7e', x, 1.9, z - 0.4);
  box(0.68, 0.22, 0.68, '#2b1b12', x, 2.25, z - 0.4);
  box(0.3, 0.3, 0.3, '#2b1b12', x, 2.45, z - 0.6);
  for (const k of [-1, 1]) {
    box(0.1, 0.1, 0.05, '#14213d', x + k * 0.13, 1.95, z - 0.08);
    box(0.35, 0.75, 0.4, '#e0ac7e', x + k * 0.65, 1.2, z - 0.4);
    box(0.35, 0.75, 0.4, '#37474f', x + k * 0.23, 0.37, z - 0.4);
  }
  box(0.24, 0.06, 0.05, '#c0392b', x, 1.76, z - 0.08);
  parrotModel().position.set(x + 1.1, 1.05, z + 0.6); // naka-display
}
const parrots = new Map(); // player id -> parrot
const perch = new THREE.Vector3();
function placeParrot(id, body, has, fast, dt) {
  let p = parrots.get(id);
  if (!has) { if (p) { scene.remove(p.mesh); parrots.delete(id); } return; }
  if (!p) parrots.set(id, p = { mesh: parrotModel(), away: false, t: 0 });
  p.t += dt;
  body.updateWorldMatrix(true, false);
  perch.set(-0.52, body.children[0].position.y + 0.5, 0).applyMatrix4(body.matrixWorld);
  const at = p.mesh.position;
  if (fast && !p.away) { p.away = true; p.wait = 0.4; at.copy(perch); } // bumitaw sa balikat
  if (p.away) { // habang tumatakbo ka, mabagal na humahabol; pagtigil mo, bibilis
    const goal = perch.clone();
    if (fast) goal.y += 0.6 + Math.sin(p.t * 7) * 0.12;
    const dist = at.distanceTo(goal), step = 10.5 * dt; // kasing-bilis ng takbo ng player
    p.wait -= dt;
    if (!fast && dist <= step) p.away = false;
    else if (dist > 0 && !(fast && p.wait > 0)) at.lerp(goal, Math.min(1, step / dist));
  }
  if (!p.away) at.copy(perch);
  p.mesh.rotation.y = p.away ? Math.atan2(perch.x - at.x, perch.z - at.z) : body.rotation.y;
  const flap = p.away ? (1 + Math.sin(p.t * 24)) * 0.8 : 0;
  for (const w of p.mesh.userData.wings) w.rotation.z = w.userData.side * flap;
  p.mesh.visible = body.visible || p.away;
}
function updateParrots(dt) {
  placeParrot('me', player, joined && myParrot, myFast, dt);
  for (const [id, o] of others) placeParrot(id, o.body, o.t.pr, o.t.f, dt);
  for (const [id, p] of parrots) if (id !== 'me' && !others.has(id)) { scene.remove(p.mesh); parrots.delete(id); }
}
const nearShop = () => Math.hypot(pos.x - SHOP.x, pos.z - SHOP.z - 1.5) < 1.8;
const shopLabel = () => myParrot ? 'Isauli ang parrot' : 'Bumili ng parrot (₱0)';
function buyParrot() {
  myParrot = !myParrot;
  try { localStorage.setItem(parrotKey(myName), myParrot ? '1' : '0'); } catch {}
  toast(myParrot ? 'Aling Nena: Libre lang yan, ₱0! Alagaan mo ha.' : 'Aling Nena: Sige, ako muna ang mag-aalaga.');
}

// ----- Input -----
const keys = {};
let jumpPressed = false, restartPressed = false, padWas = [];
let yaw = 0, pitch = 0.4;
addEventListener('keydown', e => {
  if (e.target.tagName === 'INPUT') return;
  keys[e.code] = true;
  if (e.code === 'Space') { e.preventDefault(); if (!e.repeat) jumpPressed = true; }
  if (e.code === 'KeyR') restartPressed = true;
});
addEventListener('keyup', e => keys[e.code] = false);
addEventListener('blur', () => { for (const k in keys) keys[k] = false; endStick(); });
const $ = id => document.getElementById(id);
const stick = { x: 0, z: 0, id: null };
let look = null;
function moveStick(e) {
  const r = $('stick').getBoundingClientRect();
  let x = (e.clientX - r.left - r.width / 2) / 45, z = (e.clientY - r.top - r.height / 2) / 45;
  const len = Math.max(1, Math.hypot(x, z));
  stick.x = x / len; stick.z = z / len;
  $('knob').style.transform = `translate(${stick.x * 35}px, ${stick.z * 35}px)`;
}
function endStick(e) {
  if (e && e.pointerId !== stick.id) return;
  stick.x = stick.z = 0; stick.id = null; $('knob').style.transform = '';
}
$('stick').addEventListener('pointerdown', e => { stick.id = e.pointerId; $('stick').setPointerCapture(e.pointerId); moveStick(e); });
$('stick').addEventListener('pointermove', e => { if (e.pointerId === stick.id) moveStick(e); });
$('stick').addEventListener('pointerup', endStick);
$('stick').addEventListener('pointercancel', endStick);
$('stick').addEventListener('lostpointercapture', endStick);
$('jump').addEventListener('pointerdown', () => jumpPressed = true);
let duckHeld = false, padDuck = false, crouching = false;
// Slide: pindot ng arrow down habang tumatakbo
let slideT = -1, slideDir = 0, duckWas = false, duckTap = false;
const SLIDE = 0.8, STAND = 0.5;
// Pagtayo sa upuan
let standT = 0, standFrom = null;
// Kusang pag-upo: sitArmed para hindi agad umupo ulit pagkatayo
let sitT = 0, sitFrom = null, sitArmed = true, sitReleased = false;
// Yuko sa ere, at paglusot sa mga bintana ng bahay: [x, z, pahalang ba ang pader]
let airTuck = false, vault = null;
const WINDOWS = [[14.85, -5, true], [19.15, -5, true], [17, -11, true], [13.65, -8, false], [20.35, -8, false]];
function findVault(p, r) {
  if (zoneOff.has('house')) return null;
  for (const [cx, cz, alongX] of WINDOWS) {
    const off = alongX ? p.x - cx : p.z - cz, depth = alongX ? p.z - cz : p.x - cx;
    const facing = alongX ? Math.cos(r) : Math.sin(r);
    if (Math.abs(off) > 0.9 || Math.abs(depth) > 1.6 || facing * Math.sign(depth) > -0.4) continue;
    const out = -Math.sign(depth) * 1.05;
    return { t: 0, x: p.x, y: p.y, z: p.z, tx: alongX ? cx : cx + out, tz: alongX ? cz + out : cz };
  }
  return null;
}
const holdDuck = on => { duckHeld = on; $('duck').classList.toggle('on', on); };
$('duck').addEventListener('pointerdown', e => { e.preventDefault(); $('duck').setPointerCapture(e.pointerId); duckTap = true; holdDuck(true); });
for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) $('duck').addEventListener(t, () => holdDuck(false));
addEventListener('blur', () => holdDuck(false));
// Camera zoom: distance 0 means first person
let dist = 10;
const zoom = d => { dist = THREE.MathUtils.clamp(dist + d, 0, 20); if (d < 0 && dist < 2) dist = 0; else if (d > 0 && dist < 2) dist = 2; };
const view = renderer.domElement, touches = new Map();
const spread = () => { const [p, q] = [...touches.values()]; return Math.hypot(p.x - q.x, p.y - q.y); };
view.addEventListener('wheel', e => { e.preventDefault(); zoom(Math.sign(e.deltaY) * 1.2); }, { passive: false });
view.addEventListener('pointerdown', e => { touches.set(e.pointerId, { x: e.clientX, y: e.clientY }); view.setPointerCapture(e.pointerId); });
view.addEventListener('pointermove', e => {
  const t = touches.get(e.pointerId);
  if (!t) return;
  const before = touches.size === 2 ? spread() : 0;
  const dx = e.clientX - t.x, dy = e.clientY - t.y;
  t.x = e.clientX; t.y = e.clientY;
  if (touches.size === 2) zoom((before - spread()) * 0.05);
  else { const k = scoped ? 0.35 : 1; yaw -= dx * 0.006 * k; pitch += dy * 0.004 * k; }
});
for (const t of ['pointerup', 'pointercancel']) view.addEventListener(t, e => touches.delete(e.pointerId));

const full = $('full'), root = document.documentElement;
const goFull = root.requestFullscreen || root.webkitRequestFullscreen;
const fullMode = matchMedia('(display-mode: fullscreen), (display-mode: standalone)');
const isFull = () => !!(document.fullscreenElement || document.webkitFullscreenElement) || fullMode.matches || !!navigator.standalone;
const syncFull = () => full.hidden = isFull();
full.addEventListener('click', () => {
  full.blur();
  if (goFull) return Promise.resolve(goFull.call(root)).catch(() => {});
  // Walang full screen ang Safari sa iPhone, kaya itinuturo na lang ang Add to Home Screen
  const tip = document.createElement('li');
  tip.textContent = 'Sa iPhone: pindutin ang Share, tapos "Add to Home Screen", at doon buksan ang laro.';
  tip.addEventListener('animationend', e => { if (e.animationName === 'fade') tip.remove(); });
  tip.style.animationDelay = '0s, 6s';
  $('toasts').append(tip);
});
for (const t of ['fullscreenchange', 'webkitfullscreenchange']) document.addEventListener(t, syncFull);
fullMode.addEventListener('change', syncFull);
addEventListener('resize', syncFull);
syncFull();

// Paalala na i-rotate: sa touch device lang, at pag naka-portrait ang screen
const rotateTip = $('turn'), tall = matchMedia('(orientation: portrait)');
let stayPortrait = false;
function syncTurn() {
  // screen.orientation muna para hindi malito pag lumabas ang keyboard
  const portrait = screen.orientation ? screen.orientation.type.startsWith('portrait') : tall.matches;
  if (!portrait) stayPortrait = false;
  rotateTip.hidden = !portrait || stayPortrait || !matchMedia('(pointer: coarse)').matches;
}
$('stay').addEventListener('click', () => { stayPortrait = true; syncTurn(); });
screen.orientation?.addEventListener('change', syncTurn);
tall.addEventListener('change', syncTurn);
addEventListener('resize', syncTurn);
syncTurn();

const dead = v => Math.abs(v) > 0.18 ? v : 0;
function readInput(dt) {
  let x = (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0);
  let z = (keys.KeyS ? 1 : 0) - (keys.KeyW ? 1 : 0);
  yaw += ((keys.KeyQ ? 1 : 0) - (keys.KeyE && !near && act.hidden ? 1 : 0)) * 2.2 * dt;
  x += stick.x; z += stick.z;
  let tilt = Math.hypot(stick.x, stick.z);
  const pad = [...navigator.getGamepads()].find(Boolean);
  padDuck = !!pad?.buttons[1]?.pressed;
  if (pad) {
    x += dead(pad.axes[0]); z += dead(pad.axes[1]);
    tilt = Math.max(tilt, Math.hypot(pad.axes[0], pad.axes[1]));
    yaw -= dead(pad.axes[2] || 0) * 2.8 * dt;
    pitch += dead(pad.axes[3] || 0) * 1.8 * dt;
    const now = pad.buttons.map(b => b.pressed);
    if (now[0] && !padWas[0]) jumpPressed = true;
    if (now[9] && !padWas[9]) restartPressed = true;
    if (now[5]) zoom(-12 * dt);
    if (now[4]) zoom(12 * dt);
    padWas = now;
  }
  if (keys.KeyI) zoom(-12 * dt);
  if (keys.KeyO) zoom(12 * dt);
  pitch = THREE.MathUtils.clamp(pitch, dist && !camLock?.specter && !scoped && !(shoulder && gunOn) ? 0.05 : -1.3, 1.3);
  running = (sprintOn && tilt > 0.97) || keys.ShiftLeft || keys.ShiftRight;
  $('stick').classList.toggle('run', sprintOn && Math.hypot(stick.x, stick.z) > 0.97);
  const len = Math.max(1, Math.hypot(x, z));
  return { x: x / len, z: z / len };
}

// ----- Game state and physics -----
const pos = player.position;
let vy = 0, ground = null, joined = false, ws = null, myName = '', sent = 0, taken = [], pending = '', unread = 0, myId = 0, myColor = '', myTag = null, near = false, videoOn = false;
const hud = document.getElementById('hud'), msg = document.getElementById('msg');
function restart() { standT = sitT = restGoal = 0; myAnim.rest = 0; vault = null; checkpoint = null; pos.set(Math.random() * 8 - 4, 0, Math.random() * 8 - 4); vy = 0; yaw = 0; player.rotation.y = Math.PI; }

const R = 0.4, H = 2.2;
const overlaps = b => {
  const p = b.mesh.position, h = b.h ?? 1, top = p.y + h / 2;
  return Math.abs(pos.x - p.x) < b.w / 2 + R && Math.abs(pos.z - p.z) < b.d / 2 + R &&
         pos.y < top - 0.001 && pos.y + H > top - h;
};
// Pag tumama sa gilid: dumulas sa kahabaan imbes na huminto; pag nasa loob na, itulak palabas
function slideAlong(b, ox, oz) {
  const nx = pos.x, nz = pos.z;
  pos.x = ox; pos.z = oz;
  if (overlaps(b)) {
    if (b.id === undefined) return;
    const c = b.mesh.position, dx = ox - c.x, dz = oz - c.z, gx = b.w / 2 + R, gz = b.d / 2 + R;
    if (gx - Math.abs(dx) < gz - Math.abs(dz)) pos.x = c.x + (Math.sign(dx) || 1) * gx;
    else pos.z = c.z + (Math.sign(dz) || 1) * gz;
    return;
  }
  pos.x = nx;
  if (!overlaps(b)) return;
  pos.x = ox; pos.z = nz;
  if (overlaps(b)) pos.z = oz;
}
// Smooth Roblox-style animation: every pose eases toward its target
const SWING = 0.3; // segundo ng pag-ugoy ng kamay pag naglagay ng block
const swingArc = a => Math.sin((1 - (a.swing || 0)) * Math.PI); // 0 -> 1 -> 0
const ease = (speed, dt) => 1 - Math.exp(-speed * dt);
function turn(body, goal, dt) {
  const diff = Math.atan2(Math.sin(goal - body.rotation.y), Math.cos(goal - body.rotation.y));
  body.rotation.y += diff * ease(14, dt);
}
function animate(body, a, dt, moving, airborne, duck) {
  const parts = body.children.filter(c => c.isGroup);
  a.time += dt;
  a.swing = Math.max(0, (a.swing || 0) - dt / SWING);
  a.run += ((moving ? 1 : 0) - a.run) * ease(10, dt);
  a.air += ((airborne ? 1 : 0) - a.air) * ease(12, dt);
  if (a.run > 0.01) a.phase += dt * 11;
  const s = Math.sin(a.phase) * a.run;
  const breathe = Math.sin(a.time * 2) * 0.05 * (1 - a.run);
  const pose = [
    [s * 0.75, -0.35, 0], [-s * 0.75, 0.25, 0],
    [s * 0.75 + breathe, -2.9, 0.06], [-s * 0.75 - breathe, -2.9, -0.06]
  ];
  parts.forEach((part, i) => {
    const [ground, air, side] = pose[i];
    part.rotation.x = THREE.MathUtils.lerp(ground, air, a.air);
    part.rotation.z = side * (1 + breathe * 4);
  });
  // Emotes blend in and out on top of the normal pose (two easing steps make an S-curve)
  a.emoteT = Math.max(0, a.emoteT - dt);
  a.lift += ((a.emoteT > 0 ? 1 : 0) - a.lift) * ease(22, dt);
  a.w += (a.lift - a.w) * ease(22, dt);
  a.point += ((a.emote === 'point' ? 1 : 0) - a.point) * ease(20, dt);
  if (a.w > 0.001 && a.emote !== 'dance' && a.emote !== 'lol') {
    const arm = parts[2], mix = THREE.MathUtils.lerp;
    const wave = Math.sin(a.time * 15) * 0.4 * (1 - a.point);
    arm.rotation.x = mix(arm.rotation.x, -Math.PI / 2 * a.point, a.w);
    arm.rotation.z = mix(arm.rotation.z, mix(2.6, 0, a.point) + wave, a.w);
  }
  if (a.emote === 'dance' && a.w > 0.001) {
    const beat = Math.sin(a.time * 9);
    for (const [i, side] of [[2, 1], [3, -1]]) {
      parts[i].rotation.x *= 1 - a.w;
      parts[i].rotation.z = a.w * (side * 2.4 + beat * 0.5);
    }
  }
  if (a.bubble) {
    if (a.bubble.userData.face) { // tumatalbog at umuugoy habang tumatawa
      const pop = 1.5 * a.w * (1 + Math.sin(a.time * 18) * 0.07);
      a.bubble.scale.set(pop, pop, 1);
      a.bubble.material.rotation = Math.sin(a.time * 9) * 0.18;
    } else a.bubble.scale.set(2 * a.w, 0.5 * a.w, 1);
    if (!a.emoteT && a.w < 0.02) { body.remove(a.bubble); a.bubble = null; }
  }
  const bob = (Math.abs(Math.cos(a.phase)) * 0.08 * a.run + breathe * 0.3) * (1 - a.air);
  for (const c of body.children) {
    if (!c.isMesh) continue;
    c.userData.y ??= c.position.y;
    c.position.y = c.userData.y + bob;
  }
  body.rotation.x = 0.05 * a.run * (1 - a.air);
  // Yuko: nakayuko ang katawan mula balakang, tuwid at nakatapak pa rin ang mga paa
  a.duck += ((duck ? 1 : 0) - a.duck) * ease(16, dt);
  const HIP = 0.72, drop = 0.22 * a.duck, lean = 0.45 * a.duck;
  const cos = Math.cos(lean), sin = Math.sin(lean);
  const bend = (o, y, z) => {
    o.position.y = HIP - drop + (y - HIP) * cos - z * sin;
    o.position.z = (y - HIP) * sin + z * cos;
  };
  parts.forEach((part, i) => {
    part.userData.y ??= part.position.y;
    if (i < 2) { // binti: umiikli para bumaba ang balakang, hindi umaangat ang paa
      part.position.y = HIP - drop;
      part.scale.y = 1 - drop / HIP;
    } else { // braso: sumasama sa pagyuko ng katawan
      bend(part, part.userData.y, 0);
      part.rotation.x += lean * 0.4;
      // Pag nakataas (Hi at sayaw), ipasok at ibaba nang konti ang balikat para hindi lumutang ang braso
      const up = THREE.MathUtils.clamp((Math.abs(part.rotation.z) - 0.5) / 1.7, 0, 1);
      part.position.x = (i === 2 ? 1 : -1) * (0.65 - 0.14 * up);
      part.position.y -= 0.08 * up;
    }
  });
  for (const c of body.children) {
    if (!c.isMesh) continue;
    c.userData.z ??= c.position.z;
    bend(c, c.position.y, c.userData.z);
    c.rotation.x = lean;
  }
  if (a.emote === 'lol' && a.w > 0.001) { // hawak ang tiyan, nakatingala, umaalog sa tawa
    const shake = Math.sin(a.time * 18), w = Math.min(1, a.w);
    poseUpper(body, 0.03 + Math.abs(shake) * 0.05, -0.22 + shake * 0.09, w, [-0.85, -0.85]);
    parts.slice(2, 4).forEach((arm, i) => arm.rotation.z = THREE.MathUtils.lerp(arm.rotation.z, (i ? 1 : -1) * 0.5, w));
  }
}
// Iginagalaw ang katawan, ulo at braso mula sa balakang, hinahalo ng k (0 hanggang 1)
function poseUpper(body, drop, lean, k, arms) {
  const HIP = 0.72, cos = Math.cos(lean), sin = Math.sin(lean), mix = THREE.MathUtils.lerp;
  const bend = (o, y, z) => {
    o.position.y = mix(o.position.y, HIP - drop + (y - HIP) * cos - z * sin, k);
    o.position.z = mix(o.position.z, (y - HIP) * sin + z * cos, k);
  };
  body.children.filter(c => c.isGroup).slice(2, 4).forEach((arm, i) => {
    bend(arm, arm.userData.y, 0);
    arm.rotation.x = mix(arm.rotation.x, arms[i], k);
  });
  for (const c of body.children) {
    if (!c.isMesh) continue;
    bend(c, c.userData.y, c.userData.z);
    c.rotation.x = mix(c.rotation.x, lean, k);
  }
}
// Slide: nakasandal paatras, isang binti unat at isa bahagyang taas, isang braso nakatukod
function slidePose(body, a, dt, on) {
  a.slide += ((on ? 1 : 0) - a.slide) * ease(on ? 20 : 10, dt);
  const k = a.slide, mix = THREE.MathUtils.lerp;
  body.rotation.z = -0.16 * k;
  if (k < 0.001) return;
  body.children.filter(c => c.isGroup).slice(0, 2).forEach((leg, i) => {
    leg.position.y = mix(leg.position.y, 0.26, k);
    leg.scale.y = mix(leg.scale.y, 1, k);
    leg.rotation.x = mix(leg.rotation.x, i ? -1.15 : -1.48, k);
  });
  poseUpper(body, 0.46, -0.72, k, [-1.2, 0.95]);
  body.rotation.x *= 1 - k;
  if (on && (a.puff -= dt) <= 0) { a.puff = 0.035; dust(body.position); }
}
// Yuko sa ere: nakabaluktot paharap, nakataas ang mga binti, nakaunat ang mga braso
function tuckPose(body, a, dt, on) {
  a.tuck += ((on ? 1 : 0) - a.tuck) * ease(on ? 20 : 12, dt);
  const k = a.tuck, mix = THREE.MathUtils.lerp;
  if (k < 0.001) return;
  body.children.filter(c => c.isGroup).slice(0, 2).forEach(leg => {
    leg.position.y = mix(leg.position.y, 0.95, k);
    leg.scale.y = mix(leg.scale.y, 0.8, k);
    leg.rotation.x = mix(leg.rotation.x, -1.4, k);
  });
  poseUpper(body, -0.23, 1.2, k, [-1.6, -1.6]);
  body.rotation.x *= 1 - k;
}
// Alikabok sa likod habang nag-slide
const dustGeo = new THREE.BoxGeometry(0.16, 0.16, 0.16), dusts = [];
let dustNext = 0;
for (let i = 0; i < 40; i++) {
  const m = new THREE.Mesh(dustGeo, new THREE.MeshBasicMaterial({ color: '#e8dfc8', transparent: true, depthWrite: false }));
  m.visible = false; scene.add(m); dusts.push({ m, life: 0 });
}
function dust(at) {
  const d = dusts[dustNext++ % dusts.length];
  d.life = 0.45;
  d.m.position.set(at.x + Math.random() * 0.7 - 0.35, at.y + 0.08, at.z + Math.random() * 0.7 - 0.35);
  d.m.visible = true;
}
function updateDust(dt) {
  for (const d of dusts) {
    if (!d.m.visible) continue;
    d.life -= dt;
    d.m.visible = d.life > 0;
    d.m.position.y += 0.8 * dt;
    d.m.scale.setScalar(1 + (0.45 - d.life) * 3);
    d.m.material.opacity = Math.max(0, d.life * 1.6);
  }
}
// Tunog na "shhh" ng slide
function whoosh() {
  try {
    audioCtx ??= new AudioContext(); audioCtx.resume();
    const n = audioCtx.sampleRate * 0.5, buf = audioCtx.createBuffer(1, n, audioCtx.sampleRate), data = buf.getChannelData(0);
    for (let i = 0; i < n; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / n);
    const src = audioCtx.createBufferSource(), filter = audioCtx.createBiquadFilter(), gain = audioCtx.createGain();
    src.buffer = buf; filter.type = 'lowpass'; filter.frequency.value = 900; gain.gain.value = 0.18;
    src.connect(filter).connect(gain).connect(audioCtx.destination); src.start();
  } catch {}
}
// Upo sa damo (1) at higa (2). Ang a.rest ay dahan-dahang pumupunta sa goal, kaya dumadaan sa upo ang higa at tayo
let restGoal = 0, restReleased = false;
const elbowGeo = new THREE.BoxGeometry(1, 1, 1), Z = new THREE.Vector3(0, 0, 1);
function makeElbows(body) { // nakabaluktot na braso: kamay sa likod ng ulo. Object3D para hindi maisama sa mga limb
  const holder = new THREE.Object3D(); holder.name = 'elbows';
  for (const k of [1, -1]) {
    const shoulder = new THREE.Vector3(k * 0.62, 0.3, -0.8), elbow = new THREE.Vector3(k * 0.82, 0.16, -1.32), hand = new THREE.Vector3(k * 0.24, 0.14, -1.45);
    for (const [from, to] of [[shoulder, elbow], [elbow, hand]]) {
      const m = new THREE.Mesh(elbowGeo), dir = to.clone().sub(from);
      m.position.copy(from).add(to).multiplyScalar(0.5);
      m.quaternion.setFromUnitVectors(Z, dir.clone().normalize());
      m.scale.set(0.28, 0.28, dir.length() + 0.14);
      holder.add(m);
    }
  }
  body.add(holder);
  return holder;
}
// Relapse (3): nakaupo, nakataas ang tuhod, yakap ang mga ito, at nakayuko. May sariling binti at braso dahil walang tuhod ang karaniwan
function makeSlump(body) {
  const holder = new THREE.Object3D(); holder.name = 'slump';
  const bar = (from, to, thick, part) => {
    const a = new THREE.Vector3(...from), b = new THREE.Vector3(...to), m = new THREE.Mesh(elbowGeo), dir = b.clone().sub(a);
    m.position.copy(a).add(b).multiplyScalar(0.5);
    m.quaternion.setFromUnitVectors(Z, dir.clone().normalize());
    m.scale.set(thick, thick, dir.length() + 0.1);
    m.castShadow = true; m.userData.part = part;
    holder.add(m);
  };
  for (const k of [1, -1]) { // k = 1 ang braso 0 at binti 1
    const leg = k > 0 ? 1 : 0, arm = k > 0 ? 0 : 1;
    bar([k * 0.23, 0.2, 0], [k * 0.23, 0.72, 0.55], 0.36, ['leg', leg, 0]);
    bar([k * 0.23, 0.72, 0.55], [k * 0.23, 0.14, 0.82], 0.33, ['leg', leg, 0]);
    bar([k * 0.23, 0.09, 0.78], [k * 0.23, 0.09, 1.08], 0.2, ['leg', leg, 1]);
    bar([k * 0.6, 1, 0.26], [k * 0.58, 0.62, 0.55], 0.3, ['arm', arm, 1]); // manggas
    bar([k * 0.58, 0.62, 0.55], [k * 0.08, 0.56, 0.97], 0.26, ['arm', arm, 0]); // bisig
  }
  body.add(holder);
  return holder;
}
function restPose(body, a, dt, goal) {
  const sad = goal === 3;
  if (sad) goal = 1; // parehong taas ng upo
  a.rest += THREE.MathUtils.clamp(goal - a.rest, -dt / 0.3, dt / 0.3);
  const limbsOf = body.children.filter(c => c.isGroup), arms = limbsOf.slice(2, 4);
  let elbows = body.getObjectByName('elbows');
  const behind = a.rest > 1.8;
  a.slump = THREE.MathUtils.clamp(a.slump + (sad ? dt : -dt) / 0.3, 0, 1);
  const curled = a.slump > 0.5;
  arms.forEach(arm => arm.visible = !behind && !curled);
  limbsOf.slice(0, 2).forEach(leg => leg.visible = !curled);
  let slump = body.getObjectByName('slump');
  if (curled) slump ??= makeSlump(body);
  if (slump) {
    slump.visible = curled;
    if (curled) for (const m of slump.children) { // kapareho ng kulay ng damit, balat, pantalon, at sapatos
      const [type, i, piece] = m.userData.part;
      m.material = limbsOf[type === 'leg' ? i : 2 + i].children[piece].material;
    }
  }
  if (behind) elbows ??= makeElbows(body);
  if (elbows) {
    elbows.visible = behind;
    // bawat braso: [taas (manggas), bisig (balat)]
    if (behind) elbows.children.forEach((m, i) => {
      const [skin, sleeve] = [arms[i >> 1].children[0], arms[i >> 1].children[1]];
      m.material = i % 2 ? skin.material : sleeve.material;
    });
  }
  if (a.rest < 0.001) return;
  const S = THREE.MathUtils.smoothstep, mix = THREE.MathUtils.lerp;
  const u = S(a.rest, 0, 1), v = S(a.rest - 1, 0, 1), bend = Math.sin(Math.PI * Math.min(1, a.rest));
  limbsOf.slice(0, 2).forEach((leg, i) => {
    leg.position.y = mix(leg.position.y, mix(0.22, 0.24, v), u);
    leg.scale.y = mix(leg.scale.y, 1, u);
    leg.rotation.x = mix(leg.rotation.x, mix(-1.45, i ? -1.66 : -1.57, v), u);
    leg.rotation.z = mix(leg.rotation.z, (i ? 1 : -1) * 0.04, u);
  });
  const breathe = Math.sin(a.time * 1.6) * 0.015 * v;
  poseUpper(body, mix(0.5, 0.45, v) - breathe, mix(0, -Math.PI / 2, v) + bend * 0.6, u, [mix(-0.52, 1.3, v), mix(-0.52, 1.3, v)]);
  arms.forEach((arm, i) => arm.rotation.z = mix(arm.rotation.z, (i ? 1 : -1) * mix(-0.06, 0.7, v), u));
  body.rotation.x *= 1 - u;
  if (a.slump > 0) { // sandal paharap, tapos yuko ang ulo na may mahinang hikbi
    const s = S(a.slump, 0, 1), HIP = 0.72, NECK = 1.6, drop = 0.5, lean = 0.35;
    poseUpper(body, drop, lean, s, [0, 0]);
    const bow = lean + 0.75 + Math.sin(a.time * 2.2) * 0.035;
    const neckY = HIP - drop + (NECK - HIP) * Math.cos(lean), neckZ = (NECK - HIP) * Math.sin(lean);
    for (const c of body.children) {
      if (!c.isMesh || c.userData.y < 1.7) continue; // ulo, mukha, at buhok lang
      const up = c.userData.y - NECK, out = c.userData.z;
      c.position.y = mix(c.position.y, neckY + up * Math.cos(bow) - out * Math.sin(bow), s);
      c.position.z = mix(c.position.z, neckZ + up * Math.sin(bow) + out * Math.cos(bow), s);
      c.rotation.x = mix(c.rotation.x, bow, s);
    }
  }
}
const newAnim = () => ({ slump: 0, rest: 0, tuck: 0, sit: 0, puff: 0, slide: 0, time: 0, phase: 0, run: 0, air: 0, emoteT: 0, lift: 0, w: 0, point: 0, duck: 0, emote: '', bubble: null });
const myAnim = newAnim();
const shirt = player.children[0];
player.rotation.order = 'YXZ';

// ----- Mesa ng UTP cable at ang item na UTP na may RJ45 -----
let haveCable = false, cableOn = false;
solids.push([BENCH.x, BENCH.z, BENCH.halfW, BENCH.halfD]);
const bench = createBench({
  scene, camera, beep, sign: nameTag('🔌 CABLE TABLE', '#2563eb'),
  onOpen() {
    for (const k in keys) keys[k] = false;
    endStick(); openPanel(null); setChat(false); touches.clear();
    plankOn = false; pickPlank(null); vault = null; restGoal = 0; slideT = 0;
    if (mine() && basket.held) send({ type: 'basket', action: 'hold' });
    cableOn = false;
  },
  onClose() { camera.fov = baseFov; camera.updateProjectionMatrix(); },
  onDone() {
    haveCable = cableOn = true;
    toast('Nakuha mo: UTP cable na may RJ45! (6 para itago o ilabas)');
  }
});
const cableSlot = $('cableSlot');
Object.assign(cableSlot.querySelector('span'), { textContent: '' }).style.cssText =
  `display:inline-block;width:46px;height:46px;vertical-align:middle;background:url(${makeCableIcon()}) 0 0/100% 100%`;
function toggleCable() {
  if (!joined) return;
  if (!haveCable) return toast('Wala ka pang UTP cable. Gumawa muna sa Cable Table.');
  cableOn = !cableOn;
  if (cableOn) { plankOn = false; if (mine() && basket.held) send({ type: 'basket', action: 'hold' }); }
}
tap(cableSlot, toggleCable);
addEventListener('keydown', e => { if (e.code === 'Digit6' && !e.repeat && e.target.tagName !== 'INPUT') toggleCable(); });
const cableItems = new Map(); // player id -> hawak na cable
function placeCable(id, body, has) {
  let item = cableItems.get(id);
  if (!has) { if (item) { scene.remove(item); cableItems.delete(id); } return; }
  if (!item) { cableItems.set(id, item = makeCableItem()); scene.add(item); }
  const arm = body.children.filter(c => c.isGroup)[2];
  arm.rotation.x = -0.55;
  arm.updateWorldMatrix(true, false);
  item.position.set(0, -0.72, 0.02).applyMatrix4(arm.matrixWorld);
  item.rotation.y = body.rotation.y;
  item.visible = body.visible;
}
function updateCable() {
  if (plankOn || (mine() && basket.held)) cableOn = false; // isa lang ang hawak
  cableSlot.classList.toggle('full', haveCable);
  cableSlot.classList.toggle('on', cableOn);
  cableSlot.setAttribute('aria-pressed', cableOn);
  placeCable('me', player, joined && cableOn);
  for (const [id, o] of others) placeCable(id, o.body, o.t.ut);
  for (const id of cableItems.keys()) if (id !== 'me' && !others.has(id)) placeCable(id, null, false);
}

// ----- Gun table: mesa, tindero, baril na may scope. May damage sa target bot lang -----
const GUN = { x: -10, z: -4 };
const gunSolid = [GUN.x, GUN.z, 2.4, 0.5], gunMan = [GUN.x, GUN.z - 0.9, 0.45, 0.3];
let gunTableOn = false, haveGun = false, gunOn = false, scoped = false, gunWait = 0, gunKick = 0, tracerT = 0;
const MAG = 10, RELOAD = 3; // 10 bala, 3 segundong reload
let war = false, myHp = 100, myDown = false, myFront = false, myDownAt = 0; // "It's time"
let ammo = MAG, reloading = 0, gunDown = 0; // gunDown 0..1: baril na nakababa sa tabi pag nakahiga
let gunDraw = 0; // 0 = nakasukbit sa likod, 1 = nasa kamay
let haveKnife = false, knifeOn = false, knifeDraw = 0, stabT = 0, stabHit = false; // stabT: natitirang oras ng saksak
const STAB = 0.42, KNIFE_RANGE = 2.5; // abot mula gitna ng katawan hanggang gitna ng kalaban
const DRAW = 0.28; // segundo ng paglabas o pagsukbit
let reloadAt = 0; // nakaraang punto ng reload animation, para isang beses lang ang bawat tunog
let shoulder = false, shoulderT = 0, scopeT = 0; // shoulder = over-the-shoulder na tanaw; *T = animation 0..1
const gunTable = new THREE.Group(); gunTable.visible = false; scene.add(gunTable);
function knifeModel(parent) { // hawakan sa gitna, talim papunta sa -z
  const m = new THREE.Group();
  const part = (w, h, d, color, y, z) => box(w, h, d, color, 0, y, z, m);
  part(0.07, 0.09, 0.2, '#3a2a1c', 0, 0.02); // hawakan
  part(0.08, 0.17, 0.04, '#111418', 0, -0.1); // harang
  part(0.03, 0.09, 0.3, '#cfd8dc', 0, -0.27); // talim
  part(0.03, 0.05, 0.1, '#eceff1', -0.015, -0.46); // dulo
  parent.add(m);
  return m;
}
// AK-47: maitim na bakal, mapulang kahoy, kurbadong magazine (hiwalay ang magazine sa hawak para sa reload)
function akModel(parent, mag = true) {
  const m = new THREE.Group();
  const part = (w, h, d, color, y, z) => box(w, h, d, color, 0, y, z, m);
  part(0.12, 0.15, 0.48, '#23272e', 0, -0.05); // katawan
  part(0.14, 0.13, 0.3, '#9b2f1f', -0.01, -0.44); // handguard na mapulang kahoy
  part(0.05, 0.05, 0.42, '#15181d', 0.01, -0.78); // tubo
  part(0.04, 0.05, 0.34, '#15181d', 0.085, -0.45); // gas tube
  part(0.03, 0.11, 0.04, '#15181d', 0.08, -0.94); // front sight
  part(0.1, 0.22, 0.1, '#7a2318', -0.17, 0.1); // hawakan
  part(0.1, 0.13, 0.22, '#9b2f1f', -0.03, 0.3); part(0.11, 0.18, 0.18, '#b03a25', -0.07, 0.47); // puluhan
  part(0.04, 0.05, 0.12, '#111418', 0.1, 0);
  if (mag) { part(0.09, 0.16, 0.12, '#c2541f', -0.14, -0.21); part(0.09, 0.14, 0.11, '#a8431a', -0.27, -0.26); }
  parent.add(m);
  return m;
}
function gunModel(parent) {
  const m = new THREE.Group();
  const part = (w, h, d, color, y, z) => box(w, h, d, color, 0, y, z, m);
  part(0.12, 0.16, 0.6, '#2f3640', 0, -0.1); // katawan
  part(0.07, 0.07, 0.45, '#1b1f27', 0.03, -0.6); // tubo
  part(0.1, 0.24, 0.12, '#6e4a2e', -0.18, 0.08); // hawakan
  part(0.1, 0.14, 0.26, '#6e4a2e', -0.04, 0.3); // puluhan
  part(0.08, 0.08, 0.3, '#111418', 0.14, -0.1); // scope
  part(0.04, 0.05, 0.04, '#111418', 0.08, -0.1);
  parent.add(m);
  return m;
}
{
  const { x, z } = GUN, b = (w, h, d, c, px, py, pz) => box(w, h, d, c, px, py, pz, gunTable);
  b(4.8, 0.1, 1, '#d7a86e', x, 0.95, z);
  for (const dx of [-2.25, 2.25]) for (const dz of [-0.35, 0.35]) b(0.14, 0.9, 0.14, '#7a4a2b', x + dx, 0.45, z + dz);
  { const m = gunModel(gunTable); m.position.set(x - 1.55, 1.07, z); m.rotation.set(0, Math.PI / 2, Math.PI / 2); }
  { const k = knifeModel(gunTable); k.position.set(x + 1.6, 1.04, z); k.rotation.set(0, Math.PI / 2, Math.PI / 2); k.scale.setScalar(1.4); }
  // Ang tindero
  b(0.9, 0.9, 0.5, '#4b6b3a', x, 1.15, z - 0.9);
  b(0.6, 0.6, 0.6, '#c99066', x, 1.9, z - 0.9);
  b(0.68, 0.22, 0.68, '#33402a', x, 2.25, z - 0.9);
  for (const k of [-1, 1]) {
    b(0.1, 0.1, 0.05, '#14213d', x + k * 0.13, 1.95, z - 0.58);
    b(0.35, 0.75, 0.4, '#c99066', x + k * 0.65, 1.2, z - 0.9);
    b(0.35, 0.75, 0.4, '#37474f', x + k * 0.23, 0.37, z - 0.9);
  }
  const sign = nameTag('🔫 GUN 🔪 KNIFE', '#7f1d1d'); sign.position.set(x, 2.9, z - 0.9); gunTable.add(sign);
}
const myGun = gunModel(scene); myGun.visible = false;
const plainParts = [...myGun.children], akParts = akModel(myGun, false); akParts.visible = false;
const clip = new THREE.Group(); myGun.add(clip); clip.position.set(0, -0.15, -0.22); // magazine ng palaso
box(0.09, 0.18, 0.14, '#3b4252', 0, 0, 0, clip);
for (const z of [-0.04, 0, 0.04]) box(0.03, 0.04, 0.03, '#ffc93c', 0, 0.1, z, clip);
const plainClip = [...clip.children], akClip = new THREE.Group(); clip.add(akClip); akClip.visible = false;
box(0.09, 0.17, 0.12, '#c2541f', 0, 0.01, 0.01, akClip); box(0.09, 0.15, 0.11, '#a8431a', 0, -0.12, -0.04, akClip);
const tracer = box(0.03, 0.03, 1, '#ffe066', 0, 0, 0); tracer.material = new THREE.MeshBasicMaterial({ color: '#ffe066' }); tracer.visible = false;
const holes = Array.from({ length: 12 }, () => {
  const m = box(0.09, 0.09, 0.09, '#14213d', 0, 0, 0); m.visible = false; return m;
});
let holeNext = 0;
const pops = []; // lumulutang na numero ng damage, nawawala agad
function damagePop(at, head, ak) {
  const s = nameTag(head ? `-${ak ? 30 : 50} HEAD` : `-${ak ? 12 : 25}`, head ? '#b91c1c' : '#a16207');
  s.scale.set(1, 0.25, 1); s.position.copy(at); s.material.depthTest = false; scene.add(s);
  pops.push({ s, t: 0.6 });
}
const scopeView = Object.assign(document.createElement('div'), { id: 'scopeView', hidden: true });
const aimDot = Object.assign(document.createElement('div'), { id: 'aimDot', hidden: true });
const scopeBtn = Object.assign(document.createElement('button'), { id: 'gunScope', type: 'button', textContent: '🔭', hidden: true });
const fireBtn = Object.assign(document.createElement('button'), { id: 'gunFire', type: 'button', textContent: '🔥', hidden: true });
scopeBtn.setAttribute('aria-label', 'Scope'); fireBtn.setAttribute('aria-label', 'Putok');
const shoulderBtn = Object.assign(document.createElement('button'), { id: 'gunShoulder', type: 'button', textContent: '🎯', hidden: true });
shoulderBtn.setAttribute('aria-label', 'Tanaw sa likod ng balikat');
const reloadBtn = Object.assign(document.createElement('button'), { id: 'gunReload', type: 'button', hidden: true });
const scopeFireBtn = Object.assign(document.createElement('button'), { id: 'gunScopeFire', type: 'button', textContent: '🎯🔥', hidden: true });
reloadBtn.setAttribute('aria-label', 'Reload'); scopeFireBtn.setAttribute('aria-label', 'Scope, puputok pag binitawan');
document.body.append(scopeView, aimDot, scopeBtn, fireBtn, shoulderBtn, reloadBtn, scopeFireBtn);
function takeGun() {
  gotGun = !gotGun; swapWeapon(false);
  haveGun = gotGun; scoped = false; gunOn = false;
  if (gotGun) holdGun();
  else if (gotAk) { swapWeapon(true); haveGun = true; }
  toast(haveGun ? '🔫 Nasa slot na ang baril (7 para itago o ilabas)' : 'Ibinalik ang baril');
}
function holdGun() {
  gunOn = true; knifeOn = false; cableOn = false; plankOn = false; pickPlank(null);
  if (mine() && basket.held) send({ type: 'basket', action: 'hold' });
}
const gunSlot = Object.assign(document.createElement('button'), { id: 'gunSlot', type: 'button', className: 'slot', innerHTML: '<span>🔫</span>', hidden: true });
gunSlot.setAttribute('aria-label', 'Baril');
$('hotbar').append(gunSlot);
function toggleGun() {
  if (!joined || !gotGun) return toast('Kumuha muna ng baril sa Gun Table.');
  if (gunOn && !isAk) gunOn = scoped = false; else { swapWeapon(false); holdGun(); }
}
// AK-47 (Debug): sariling slot; hiwalay ang bala ng bawat baril
let gotGun = false, gotAk = false, isAk = false, akMode = false, spareAmmo = 30, trigger = false;
const magSize = () => isAk ? 30 : MAG;
function swapWeapon(toAk) {
  if (isAk === toAk) return;
  isAk = toAk; [ammo, spareAmmo] = [spareAmmo, ammo];
  reloading = gunDraw = 0; scoped = trigger = false;
  for (const o of plainParts) if (o !== clip && o !== gunArms) o.visible = !toAk;
  for (const o of plainClip) o.visible = !toAk;
  akParts.visible = akClip.visible = toAk;
}
const akSlot = Object.assign(document.createElement('button'), { id: 'akSlot', type: 'button', className: 'slot', innerHTML: '<span><svg viewBox="0 0 48 24" width="42" height="21" aria-hidden="true"><path fill="#b03a25" d="M1 9l12-2v6L3 18zM27 7h10v6H27zM16 13l5 0-2 8-5-1z"/><path fill="#dfe3ea" d="M13 7h14v6H13zM37 9h10v2H37zM43 5h2v4h-2z"/><path fill="#e0702a" d="M22 13h6q0 6 5 9l-5 2q-6-4-6-11z"/></svg></span>', hidden: true });
akSlot.setAttribute('aria-label', 'AK-47');
$('hotbar').append(akSlot);
tap(akSlot, () => {
  if (!joined || !gotAk) return;
  if (gunOn && isAk) return void (gunOn = scoped = trigger = false);
  swapWeapon(true); haveGun = true; holdGun();
});
const akOnTable = akModel(gunTable); akOnTable.position.set(GUN.x, 1.09, GUN.z); akOnTable.rotation.set(0, Math.PI / 2, Math.PI / 2); akOnTable.visible = false;
function setAk(on) {
  akMode = akOnTable.visible = on;
  if (!on && gotAk) { gotAk = false; swapWeapon(false); haveGun = gotGun; gunOn = false; }
}
function takeAk() {
  gotAk = !gotAk; scoped = false; gunOn = false;
  swapWeapon(gotAk); haveGun = gotAk || gotGun;
  if (gotAk) holdGun();
  toast(gotAk ? '🔫 Nasa slot na ang AK-47' : 'Ibinalik ang AK-47');
}
tap(gunSlot, toggleGun);
addEventListener('keydown', e => { if (e.code === 'Digit7' && !e.repeat && e.target.tagName !== 'INPUT' && gunTableOn) toggleGun(); });
// Mga braso sa first person: dalawang kamay ang hawak, parang crossbow
const gunArms = new THREE.Group();
for (const [from, to] of [[[0.02, -0.22, 0.12], [0.2, -0.45, 0.42]], [[-0.05, -0.17, -0.25], [-0.42, -0.45, 0.12]]]) {
  const a = new THREE.Vector3(...from), b = new THREE.Vector3(...to);
  const arm = box(0.11, 0.11, a.distanceTo(b), '#e0ac7e', 0, 0, 0, gunArms);
  arm.position.lerpVectors(a, b, 0.5); arm.lookAt(b);
}
myGun.add(gunArms);
// hindi nagiging itim ang hawak na baril pag gabi
myGun.traverse(o => { if (o.isMesh) o.material.emissive.copy(o.material.color).multiplyScalar(0.35); });
const gunLast = new THREE.Vector3();
let gunStep = 0, gunBob = 0, armsPosed = false;
const ARM_DOWN = new THREE.Vector3(0, -1, 0);
// Puwesto sa likod (ayon sa katawan): pahilis, tubo pataas sa kanang balikat
const BACK_DIR = new THREE.Vector3(0.6, 0.8, 0), BACK_AT = BACK_DIR.clone().multiplyScalar(-0.2).setZ(-0.34);
const BACK_TURN = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(
  new THREE.Vector3(0, 0, 1), new THREE.Vector3(-0.8, 0.6, 0), BACK_DIR.clone().negate()));
const backSpot = new THREE.Vector3(), backTurn = new THREE.Quaternion(), armTurn = new THREE.Quaternion();
function setGunTable(on) {
  gunTableOn = on; gunTable.visible = on;
  for (const s of [gunSolid, gunMan]) {
    const i = solids.indexOf(s);
    if (on && i < 0) solids.push(s); else if (!on && i >= 0) solids.splice(i, 1);
  }
  if (!on) { haveGun = gotGun = gotAk = gunOn = scoped = haveKnife = knifeOn = false; swapWeapon(false); }
}
bake(gunTable, gunTable.children.filter(o => o !== akOnTable)); // hiwalay ang AK para ma-on/off
setGunTable(true); // parte na ng laro; pwedeng i-off sa Debug
const gunBusy = () => myDown || bench.active || mod?.director.running || restGoal === 2 || gunDown > 0 || (camLock?.specter && !camLock.hold);
const gunRay = new THREE.Raycaster(), muzzle = new THREE.Vector3(), aimAt = new THREE.Vector3(), aimDir = new THREE.Vector3();
function shoot() {
  if (!gunOn || gunBusy() || gunWait > 0 || reloading > 0) return;
  endEmote(); // gagamitin ang baril: tapos na ang emote
  if (gunDraw < 1) return; // hinuhugot pa mula sa likod
  if (!ammo) { gunWait = 0.4; beep(90); return toast('Ubos na ang bala. Pindutin ang Reload.'); }
  ammo--; gunWait = isAk ? 0.11 : 0.18; gunKick = isAk ? 0.07 : 0.12; tracerT = 0.07;
  const first = (!player.visible || scoped || shoulderT > 0.5) && !camLock; // sa gitna ng screen ang tama
  camera.updateMatrixWorld();
  gunRay.near = 0;
  if (first && player.visible) gunRay.near = Math.max(0, camera.position.distanceTo(pos) - 0.5); // huwag tamaan ang nasa likod mo
  if (first) gunRay.setFromCamera(new THREE.Vector2(0, 0), camera);
  else {
    if (!seat) player.rotation.y = yaw + Math.PI;
    gunRay.setFromCamera(new THREE.Vector2(0, 0), camera); // para sa mga sprite
    gunRay.set(aimAt.set(pos.x, pos.y + 1.4, pos.z), aimDir.set(-Math.sin(yaw), 0, -Math.cos(yaw)));
  }
  gunRay.far = 60;
  const mineOrHidden = o => { for (; o; o = o.parent) if (!o.visible || o === player || o === myGun || o === myKnife || o === tracer || o === foeTracer) return true; return false; };
  // kaninong katawan ang tinamaan (undefined pag pader, lupa o gamit)
  const ownerOf = o => { while (o.parent && o.parent !== scene) o = o.parent; return [...others.values()].find(p => p.body === o); };
  const hit = gunRay.intersectObjects(scene.children, true).find(h => h.object.isMesh && !mineOrHidden(h.object) && !ownerOf(h.object)?.t.down);
  aimAt.copy(hit ? hit.point : gunRay.ray.at(60, aimDir));
  muzzle.set(0, 0.03, -0.85).applyQuaternion(myGun.quaternion).add(myGun.position);
  tracer.position.lerpVectors(muzzle, aimAt, 0.5); tracer.scale.z = muzzle.distanceTo(aimAt); tracer.lookAt(aimAt); tracer.visible = true;
  const victim = hit && ownerOf(hit.object);
  if (victim?.t.hp !== undefined) { // target bot: damage, walang butas na maiiwan sa ere
    const head = victim.body.worldToLocal(hit.point.clone()).y > 1.6;
    const d = gunRay.ray.direction, len = Math.hypot(d.x, d.z) || 1, dx = d.x / len, dz = d.z / len; // palayo sa bumaril
    // target bot (may hp pero hindi si TaNga at hindi totoong player): bilangin ang huling tama
    const isBot = victim.t.id !== -1000 && (victim.t.id < 0 || victim.t.bot);
    if (botScore && isBot && victim.t.hp > 0 && victim.t.hp <= (isAk ? head ? 30 : 12 : head ? 50 : 25) && performance.now() - (victim.countedAt || 0) > 2000) {
      victim.countedAt = performance.now(); send({ type: 'botkill' });
    }
    if (victim.t.id < 0 && victim.t.id !== -1000) botHit(victim.t.name, head, dx, dz, isAk); // sa akin ang bot
    else send({ type: 'hit', id: victim.t.id, head, dx, dz, ak: isAk }); // sa may-ari ng bot, padaan sa server
    damagePop(hit.point, head, isAk); beep(900, 1200);
  } else if (hit && !victim) { // butas sa pader o gamit lang, hindi sa tao
    const m = holes[holeNext++ % holes.length]; m.position.copy(hit.point); m.visible = true; m.userData.left = 6;
  }
  if (war || victim) send({ type: 'shot', to: { x: aimAt.x, y: aimAt.y, z: aimAt.z } }); // makita ng iba ang bala
  beep(140, 90);
}
const botHit = (name, head, dx, dz, ak) => mod?.bots.hit(name, head, dx, dz, ak);
// Putok ni TaNga: guhit ng bala mula sa kanya papunta sa target
const foeTracer = box(0.04, 0.04, 1, '#ff5722', 0, 0, 0); foeTracer.material = new THREE.MeshBasicMaterial({ color: '#ff5722' }); foeTracer.visible = false;
let foeTimer = 0;
function foeShot({ from, to, exact }) { // exact: eksaktong tinamaan ang "to" (putok ng player)
  const a = new THREE.Vector3(from.x, from.y + 1.4, from.z), b = new THREE.Vector3(to.x, to.y + (exact ? 0 : 1.3), to.z);
  foeTracer.position.lerpVectors(a, b, 0.5); foeTracer.scale.z = a.distanceTo(b); foeTracer.lookAt(b); foeTracer.visible = true;
  clearTimeout(foeTimer); foeTimer = setTimeout(() => foeTracer.visible = false, 350);
  beep(140, 90);
}
// Pulang arrow na nakaturo kung saan galing ang tumama sa iyo
const hurtArrow = Object.assign(document.createElement('div'), { hidden: true });
hurtArrow.style.cssText = 'position:fixed;left:50%;top:50%;width:0;height:0;z-index:6;pointer-events:none';
hurtArrow.innerHTML = '<i style="position:absolute;left:-22px;top:-120px;border:22px solid transparent;border-top:0;border-bottom:34px solid #ef4444;filter:drop-shadow(0 0 6px #000)"></i>';
document.body.append(hurtArrow);
let hurtUntil = 0, hurtFrom = null;
function showHurt(from) {
  const running = !hurtArrow.hidden;
  hurtFrom = from; hurtUntil = performance.now() + 2000; hurtArrow.hidden = false;
  if (!running) turnHurt();
}
function turnHurt() { // sumusunod habang umiikot ka
  if (performance.now() > hurtUntil) return void (hurtArrow.hidden = true);
  const f = camera.getWorldDirection(new THREE.Vector3()), x = hurtFrom.x - pos.x, z = hurtFrom.z - pos.z;
  hurtArrow.style.transform = `rotate(${Math.atan2(z * f.x - x * f.z, x * f.x + z * f.z)}rad)`;
  requestAnimationFrame(turnHurt);
}
// Sariling health bar habang It's time
const hpHud = Object.assign(document.createElement('div'), { hidden: true });
// Nasa taas ng mga slot (kasama nila kahit ilipat sa Edit layout); ang ❤️ ay nasa gilid ng bar
hpHud.style.cssText = 'position:absolute;left:0;bottom:calc(100% + 8px);align-items:center;gap:8px;width:max-content;padding:5px 10px;border-radius:12px;background:#14213dee;color:#fff;font:700 13px Fredoka,sans-serif;white-space:nowrap;pointer-events:none';
hpHud.id = 'hpHud';
hpHud.innerHTML = '<span></span><b style="display:block;width:110px;height:10px;border-radius:5px;background:#ffffff33"><i style="display:block;height:10px;border-radius:5px"></i></b>';
document.head.append(Object.assign(document.createElement('style'), { textContent: '#hpHud:not([hidden]) { display:flex; } body:has(#hpHud:not([hidden])) #dropBtn { bottom:calc(122px + env(safe-area-inset-bottom, 0px)); }' }));
$('hotbar').append(hpHud);
// Kill / Death / Assist: sa kanan, kapantay ng health bar
const kdaHud = Object.assign(document.createElement('div'), { id: 'kdaHud', hidden: true });
kdaHud.style.cssText = 'position:absolute;right:0;bottom:calc(100% + 8px);padding:5px 10px;border-radius:12px;background:#14213dee;color:#fff;font:700 13px Fredoka,sans-serif;white-space:nowrap;pointer-events:auto;cursor:pointer';
$('hotbar').append(kdaHud);
hpHud.style.border = kdaHud.style.border = '0'; // para walang natitirang gilid pag 0% ang background
// Scoreboard: pindutin ang score. Players at si TaNga lang, pinakamaraming kill sa taas
let myStats = {}, scoreTimer = 0;
const scoreBoard = Object.assign(document.createElement('div'), { id: 'scoreBoard', hidden: true });
scoreBoard.style.cssText = 'position:fixed;left:50%;top:50%;translate:-50% -50%;z-index:25;border:0;color-scheme:dark;width:min(360px,92vw);max-height:70vh;overflow:auto;padding:12px;border-radius:14px;background:#14213df2;color:#fff;font:700 14px Fredoka,sans-serif';
document.body.append(scoreBoard);
function closeScore() { scoreBoard.hidden = true; clearInterval(scoreTimer); }
function paintScore() {
  if (kdaHud.hidden) return closeScore();
  const rows = [{ name: myName, k: myStats.k, d: myStats.d, a: myStats.a, me: true },
    ...[...others.values()].map(o => o.t).filter(t => !t.bot || t.id === -1000)]
    .sort((x, y) => (y.k || 0) - (x.k || 0) || (x.d || 0) - (y.d || 0) || (y.a || 0) - (x.a || 0));
  const row = (cells, color) => {
    const r = document.createElement('div');
    r.style.cssText = `position:static;margin:0;border:0;display:grid;grid-template-columns:1fr 44px 44px 44px;gap:4px;padding:6px 8px;border-radius:8px;text-align:center;background:${color}`;
    cells.forEach((text, i) => r.append(Object.assign(document.createElement('span'), { textContent: text, style: i ? '' : 'text-align:left;overflow:hidden;text-overflow:ellipsis;white-space:nowrap' })));
    return r;
  };
  const close = Object.assign(document.createElement('button'), { type: 'button', textContent: '✕ Isara' });
  close.style.cssText = 'display:block;margin:8px auto 0;min-height:40px;padding:6px 18px;border:0;border-radius:10px;background:#fff;color:#14213d;font:inherit';
  close.onclick = closeScore;
  scoreBoard.replaceChildren(row(['🏆 Scoreboard', 'K', 'D', 'A'], 'transparent'),
    ...rows.map((p, i) => row([`${i + 1}. ${p.name}`, p.k || 0, p.d || 0, p.a || 0], p.me ? '#2563eb' : '#ffffff14')), close);
}
kdaHud.addEventListener('click', () => {
  if (document.body.classList.contains('editLayout')) return;
  if (!scoreBoard.hidden) return closeScore();
  scoreBoard.hidden = false; paintScore();
  scoreTimer = setInterval(() => { if (!scoreBoard.matches(':active')) paintScore(); }, 700);
});
function setMyHealth(p) {
  const down = !!p.down;
  if (down && !myDown) { myDownAt = performance.now(); myFront = !!p.front; scoped = false; reloading = 0; endEmote(); }
  if (!down && myDown) { // respawn
    player.rotation.x = 0;
    if (p.hp !== undefined) { seat = null; myAnim.sit = 0; restart(); ammo = magSize(); spareAmmo = isAk ? MAG : 30; }
  }
  if (down !== myDown) {
    clearInterval(respawnTimer);
    respawnBox.hidden = !down;
    if (down) { paintRespawn(); respawnTimer = setInterval(paintRespawn, 200); }
  }
  myDown = down; myHp = p.hp ?? 100;
  hpHud.hidden = kdaHud.hidden = p.hp === undefined;
  myStats = p;
  if (kdaHud.hidden) closeScore();
  const kda = `⚔️ K ${p.k || 0}  💀 D ${p.d || 0}  🤝 A ${p.a || 0}`;
  if (kdaHud.textContent !== kda) kdaHud.textContent = kda;
  hpHud.firstChild.textContent = down ? '💀 Natumba ka!' : `❤️ ${myHp}`;
  Object.assign(hpHud.lastChild.firstChild.style, { width: `${myHp}%`, background: myHp > 50 ? '#22c55e' : myHp > 25 ? '#eab308' : '#ef4444' });
}
// Countdown pag patay: kusang babalik pagkalipas ng 5 segundo
const respawnBox = Object.assign(document.createElement('div'), { hidden: true });
respawnBox.style.cssText = 'position:fixed;left:50%;top:55%;transform:translate(-50%,-50%);z-index:6;min-width:180px;padding:14px 24px;border:2px solid #fff;border-radius:16px;background:#b91c1c;color:#fff;font:700 18px Fredoka,sans-serif;text-align:center;pointer-events:none';
document.body.append(respawnBox);
let respawnTimer = 0;
function paintRespawn() {
  const left = Math.ceil((5000 - (performance.now() - myDownAt)) / 1000);
  respawnBox.textContent = left > 0 ? `⏳ Respawn sa ${left}...` : '🔄 Bumabalik...';
}
// Baril na hawak ni TaNga: nasa harap ng dibdib at kapit ng dalawang kamay; nawawala pag natumba o nag-e-emote
// Bala ni TaNga sa taas ng ulo; iginuguhit lang ulit pag nagbago ang text
function ammoTag(o) {
  if (o.t.id !== -1000) return;
  if (!o.t.rl) o.tagRl = 0; else o.tagRl ||= performance.now();
  const text = !o.t.gun || o.t.down ? '' : o.t.rl ? `⏳ Reload ${Math.max(1, Math.ceil(RELOAD - (performance.now() - o.tagRl) / 1000))}` : `🔫 ${o.t.ammo ?? MAG}/${MAG}`;
  if (text !== (o.ammoText || '')) {
    if (o.ammoSprite) { o.body.remove(o.ammoSprite); o.ammoSprite.material.map.dispose(); o.ammoSprite.material.dispose(); o.ammoSprite = null; }
    o.ammoText = text;
    if (text) { o.ammoSprite = nameTag(text, o.t.rl || o.t.ammo <= 3 ? '#b91c1c' : '#14213d'); o.ammoSprite.scale.multiplyScalar(0.75); o.body.add(o.ammoSprite); }
  }
  if (o.ammoSprite) o.ammoSprite.position.y = o.hpBar?.visible ? o.hpBar.position.y + 0.38 : o.pingTag ? 3.65 : 3.2;
}
function botGun(o) {
  ammoTag(o);
  if (o.gun && !o.t.gun) o.gun.visible = false;
  if (o.gun && o.t.gun && o.isAk !== o.t.gun > 2) { o.body.remove(o.gun); o.gun = null; } // nagpalit ng baril
  if (o.t.gun && !o.gun) {
    o.isAk = o.t.gun > 2;
    // Object3D (hindi Group) ang lalagyan: ang mga Group sa katawan ay binibilang na braso at binti
    o.gun = new THREE.Object3D(); o.body.add(o.gun); (o.isAk ? akModel(o.gun, false) : gunModel(o.gun));
    o.clip = new THREE.Object3D(); o.gun.add(o.clip); box(0.09, o.isAk ? 0.26 : 0.18, 0.13, o.isAk ? '#c2541f' : '#3b4252', 0, o.isAk ? -0.04 : 0, 0, o.clip);
    o.gun.position.set(0.06, 1.35, 0.42); o.gun.rotation.y = Math.PI;
    o.gun.traverse(m => { if (m.isMesh) m.material.emissive.copy(m.material.color).multiplyScalar(0.35); });
  }
  if (!o.gun) return;
  // Parehong mechanics ng sariling baril sa updateGun: likod <-> kamay, at sa lupa sa tabi pag nakahiga
  const now = performance.now(), dt = Math.min(0.1, (now - (o.drawAt || now)) / 1000), ease = THREE.MathUtils.smoothstep;
  o.drawAt = now;
  const lying = o.t.rs === 2 || o.anim.rest > 1.2 && o.t.rs !== 3;
  o.gunDown = THREE.MathUtils.clamp((o.gunDown || 0) + (lying ? dt : -dt) / 0.45, 0, 1);
  const emoting = o.anim.emoteT > 0 || o.anim.w > 0.3 || o.anim.stow > 0;
  o.draw = THREE.MathUtils.clamp((o.draw || 0) + (o.t.gun !== 2 && o.t.gun !== 4 && !emoting ? dt : -dt) / DRAW, 0, 1);
  o.gun.visible = !o.t.down;
  const speed = dt > 0 && o.gunLast ? Math.min(12, Math.hypot(o.body.position.x - o.gunLast.x, o.body.position.z - o.gunLast.z) / dt) : 0;
  (o.gunLast ||= new THREE.Vector3()).copy(o.body.position);
  o.gunStep = (o.gunStep || 0) + dt * (speed > 0.5 ? 5 + speed * 0.8 : 0);
  o.gunBob = (o.gunBob || 0) + ((speed > 0.5 ? 1 : 0) - (o.gunBob || 0)) * Math.min(1, dt * 8);
  const arms = o.body.children.filter(x => x.isGroup).slice(2, 4), side = Math.sign(arms[0].position.x) || 1;
  const bounce = Math.abs(Math.cos(o.gunStep)) * 0.09 * o.gunBob, down = ease(o.gunDown, 0, 1), out = Math.max(ease(o.draw, 0, 1), down);
  o.gun.position.set(side * 0.06, arms[0].position.y - 0.32 + bounce, 0.42).lerp(new THREE.Vector3(side * 1.15, 0.08, -0.2), down);
  o.gun.rotation.set(bounce * 0.8, Math.PI, 0);
  if (out < 1) { // nasa likod (sumusunod sa katawan) o dumadaan sa gilid ng kanang balikat
    const torso = o.body.children[0], arc = Math.sin(Math.PI * out);
    torso.updateMatrix();
    o.gun.position.lerpVectors(BACK_AT.clone().applyMatrix4(torso.matrix), o.gun.position, out);
    o.gun.position.x += side * 0.7 * arc; o.gun.position.y += 0.3 * arc;
    o.gun.quaternion.slerpQuaternions(torso.quaternion.clone().multiply(BACK_TURN), o.gun.quaternion, out);
  }
  o.gun.rotateZ(Math.PI / 2 * down); // nakatagilid sa lupa
  // Parehong reload animation ng player: kiling, hulog ang magazine, salpak ng bago, hila, balik
  if (!o.t.rl) o.rlAt = 0; else o.rlAt ||= now;
  const rt = o.rlAt && o.draw === 1 && !down ? Math.min(1, (now - o.rlAt) / (RELOAD * 1000)) : 0;
  const bump = (a, b) => rt > a && rt < b ? Math.sin(Math.PI * (rt - a) / (b - a)) : 0;
  const tilt = ease(rt, 0, 0.14) * (1 - ease(rt, 0.86, 1)), pull = ease(rt, 0.15, 0.35) * (1 - ease(rt, 0.48, 0.68));
  o.clip.position.set(0, -0.15, -0.22); o.clip.rotation.x = 0; o.clip.visible = true;
  if (rt) {
    o.gun.rotateZ(tilt * 0.65); o.gun.rotateX(-tilt * 0.4 + bump(0.66, 0.74) * 0.22);
    o.gun.translateY(tilt * 0.05); o.gun.translateZ(bump(0.72, 0.86) * 0.11);
    if (rt < 0.45) { const k = ease(rt, 0.15, 0.4); o.clip.position.y -= k * k * 0.8; o.clip.rotation.x = k * 1.4; o.clip.visible = k < 0.95; }
    else { const k = 1 - ease(rt, 0.45, 0.68); o.clip.position.y -= k * 0.45; o.clip.position.z += k * 0.08; }
  }
  const reach = [ease(o.draw, 0, 0.35), ease(o.draw, 0.6, 1)];
  if (o.t.down || o.gunDown > 0.6 || !reach[0]) { // malaya ang mga kamay
    if (o.armsPosed) for (const arm of arms) { arm.rotation.y = 0; arm.scale.y = 1; }
    o.armsPosed = false;
    return;
  }
  o.gun.updateMatrix();
  [[0, -0.17, 0.08], [0, -0.1, -0.16]].forEach((grip, i) => {
    if (!reach[i]) return;
    const arm = arms[i], to = new THREE.Vector3(...grip).applyMatrix4(o.gun.matrix).sub(arm.position);
    if (i) to.y -= pull * 0.28;
    const far = to.length();
    arm.quaternion.slerp(armTurn.setFromUnitVectors(ARM_DOWN, to.divideScalar(far)), reach[i]);
    arm.scale.y = THREE.MathUtils.lerp(1, THREE.MathUtils.clamp(far / 0.75, 0.85, 1.25), reach[i]);
  });
  o.armsPosed = true;
}
// Tumutumba ang sarili mong katawan
function myDeathPose() {
  if (!myDown) return;
  const k = Math.min(1, (performance.now() - myDownAt) / 400);
  player.rotation.order = 'YXZ';
  player.rotation.x = (myFront ? 1 : -1) * Math.PI / 2 * k * k;
}
const endEmote = () => { myAnim.emoteT = myAnim.stow = 0; };
function reload() {
  if (!gunOn || gunBusy() || reloading > 0 || ammo === magSize()) return;
  reloading = RELOAD; beep(300, 200);
}
function updateGun(dt) {
  const lying = restGoal === 2 || myAnim.rest > 1.2;
  gunDown = haveGun ? THREE.MathUtils.clamp(gunDown + (lying ? dt : -dt) / 0.45, 0, 1) : 0;
  // Nakasukbit sa likod pag hindi hawak o habang nag-e-emote; hinuhugot pag gagamitin na
  myAnim.stow = Math.max(0, (myAnim.stow || 0) - dt); // costume emote
  const emoting = myAnim.emoteT > 0 || myAnim.w > 0.3 || myAnim.stow > 0;
  gunDraw = !haveGun ? 0 : scoped ? 1 : THREE.MathUtils.clamp(gunDraw + (gunOn && !emoting ? dt : -dt) / DRAW, 0, 1);
  if (!ammo) reload(); // auto reload pag ubos
  if (reloading > 0) {
    if (!gunOn) reloading = 0; // binitawan ang baril: kanselado
    else if (gunDraw === 1 && (reloading -= dt) <= 0) { reloading = 0; ammo = magSize(); beep(500, 800); }
  }
  const label = reloading ? `⏳ ${Math.ceil(reloading)}` : `🔄 ${ammo}/${magSize()}`;
  if (reloadBtn.textContent !== label) reloadBtn.textContent = label;
  freeArms();
  gunWait -= dt; gunKick = Math.max(0, gunKick - dt); tracerT -= dt;
  const speed = dt > 0 ? Math.min(12, Math.hypot(pos.x - gunLast.x, pos.z - gunLast.z) / dt) : 0;
  gunLast.copy(pos);
  gunStep += dt * (speed > 0.5 ? 5 + speed * 0.8 : 0);
  gunBob += ((speed > 0.5 ? 1 : 0) - gunBob) * Math.min(1, dt * 8);
  if (tracerT <= 0) tracer.visible = false;
  for (const m of holes) if (m.visible && (m.userData.left -= dt) <= 0) m.visible = false;
  for (let i = pops.length - 1; i >= 0; i--) {
    const p = pops[i];
    p.s.position.y += dt * 1.2;
    if ((p.t -= dt) > 0) continue;
    scene.remove(p.s); p.s.material.map.dispose(); p.s.material.dispose(); pops.splice(i, 1);
  }
  if (gunOn && (plankOn || cableOn || (mine() && basket.held))) gunOn = false; // isa lang ang hawak
  gunSlot.hidden = !gunTableOn;
  gunSlot.classList.toggle('full', gotGun);
  gunSlot.classList.toggle('on', gunOn && !isAk);
  gunSlot.setAttribute('aria-pressed', gunOn && !isAk);
  akSlot.hidden = !gotAk;
  akSlot.classList.add('full');
  akSlot.classList.toggle('on', gunOn && isAk);
  akSlot.setAttribute('aria-pressed', gunOn && isAk);
  if (!gunOn) trigger = false;
  else if (trigger && isAk) shoot(); // AK: sunod-sunod habang nakadiin
  const show = joined && gunOn && !gunBusy();
  if (!show || camLock) scoped = false;
  fireBtn.hidden = reloadBtn.hidden = !show; scopeBtn.hidden = scopeFireBtn.hidden = !show || !!camLock;
  scopeFireBtn.setAttribute('aria-pressed', String(scoped && (scopeHold?.btn ?? lockBtn) === scopeFireBtn));
  scopeBtn.setAttribute('aria-pressed', String(scoped));
  const zoomK = THREE.MathUtils.smoothstep(scopeT, 0, 1);
  scopeView.hidden = scopeT <= 0;
  scopeView.style.opacity = zoomK; scopeView.style.scale = 1.6 - 0.6 * zoomK; // sumasara ang lente papasok
  aimDot.hidden = !show || scoped || (player.visible && shoulderT < 0.5) || !!camLock;
  shoulderBtn.hidden = !show || !!camLock || !dist || !(player.visible || scopeT > 0); // wala sa first person
  shoulderBtn.setAttribute('aria-pressed', String(shoulder));
  // Third person: kita rin sa likod. First person: habang nasa kamay o gumagalaw lang
  myGun.visible = joined && haveGun && scopeT < 0.5 && !bench.active && (player.visible || gunDraw > 0 || gunDown > 0);
  gunArms.visible = !player.visible && !camLock && !gunDown;
  clip.visible = true; clip.position.set(0, -0.15, -0.22); clip.rotation.x = 0;
  if (!myGun.visible) return;
  // Reload: kiling, hulog ang lumang magazine, salpak ng bago, hila ng tali, balik
  const rt = reloading && gunDraw === 1 ? 1 - reloading / RELOAD : 0, smooth = THREE.MathUtils.smoothstep;
  const bump = (a, b) => rt > a && rt < b ? Math.sin(Math.PI * (rt - a) / (b - a)) : 0;
  const tilt = smooth(rt, 0, 0.14) * (1 - smooth(rt, 0.86, 1)), pull = smooth(rt, 0.15, 0.35) * (1 - smooth(rt, 0.48, 0.68));
  const passed = at => reloadAt < at && rt >= at;
  if (passed(0.17)) beep(220);
  if (passed(0.68)) beep(420, 620);
  if (passed(0.79)) beep(760);
  reloadAt = rt;
  const load = () => {
    if (!rt) return;
    myGun.rotateZ(tilt * 0.65); myGun.rotateX(-tilt * 0.4 + bump(0.66, 0.74) * 0.22); // alog pag salpak
    myGun.translateY(tilt * 0.05); myGun.translateZ(bump(0.72, 0.86) * 0.11); // hila paatras
    if (rt < 0.45) { // lumang magazine: nahuhulog
      const k = smooth(rt, 0.15, 0.4);
      clip.position.y -= k * k * 0.8; clip.rotation.x = k * 1.4; clip.visible = k < 0.95;
    } else { // bago: umaakyat mula sa baba
      const k = 1 - smooth(rt, 0.45, 0.68);
      clip.position.y -= k * 0.45; clip.position.z += k * 0.08;
    }
  };
  if (!player.visible && !camLock && !gunDown) { // first person
    camera.updateMatrixWorld();
    // nasa kanang gilid, nakatutok papasok sa gitna (hawak-crossbow)
    const side = Math.min(0.34, 0.2 * camera.aspect); // hindi lalampas sa screen pag patayo ang phone
    camera.localToWorld(myGun.position.set(side + Math.sin(gunStep) * 0.022 * gunBob,
      -0.2 + Math.abs(Math.cos(gunStep)) * 0.035 * gunBob + gunKick * 0.25, -0.62 + gunKick));
    myGun.quaternion.copy(camera.quaternion);
    myGun.rotateY(0.2); myGun.rotateX(0.06 + gunKick * 1.2); myGun.rotateZ(0.12);
    load();
    const away = 1 - THREE.MathUtils.smoothstep(gunDraw, 0, 1); // pababa at paatras, papunta sa likod
    if (away && !gunDown) {
      myGun.position.add(aimDir.set(0.22, -0.55, 0.4).multiplyScalar(away).applyQuaternion(camera.quaternion));
      myGun.rotateX(away * 1.1); myGun.rotateZ(-away * 0.6);
    }
  } else {
    // third person: nasa harap ng dibdib ang baril, tumatalbog, at kapit ng dalawang kamay
    const arms = player.children.filter(c => c.isGroup).slice(2), side = Math.sign(arms[0].position.x) || 1;
    const bounce = Math.abs(Math.cos(gunStep)) * 0.09 * gunBob;
    const at = new THREE.Vector3(side * 0.06, arms[0].position.y - 0.32 + bounce + gunKick * 0.4, 0.42 - gunKick);
    const down = THREE.MathUtils.smoothstep(gunDown, 0, 1);
    at.lerp(new THREE.Vector3(side * 1.15, 0.08, -0.2), down); // sa lupa, sa tabi niya
    player.updateWorldMatrix(true, false);
    player.localToWorld(myGun.position.copy(at));
    player.getWorldQuaternion(myGun.quaternion);
    myGun.rotateY(Math.PI); myGun.rotateX(gunKick * 1.5 + bounce * 0.8);
    load();
    const out = Math.max(THREE.MathUtils.smoothstep(gunDraw, 0, 1), down); // 0 = likod, 1 = harap (o nasa lupa)
    if (out < 1) { // dadaan sa gilid ng kanang balikat
      const torso = player.children[0], arc = Math.sin(Math.PI * out);
      torso.updateWorldMatrix(false, false);
      torso.localToWorld(backSpot.copy(BACK_AT));
      myGun.position.lerpVectors(backSpot, myGun.position, out);
      myGun.position.add(aimDir.set(side * 0.7 * arc, 0.3 * arc, 0).applyQuaternion(player.quaternion));
      myGun.quaternion.slerpQuaternions(torso.getWorldQuaternion(backTurn).multiply(BACK_TURN), myGun.quaternion, out);
    }
    myGun.rotateZ(Math.PI / 2 * down); // nakatagilid sa lupa
    if (gunDown > 0.6) return; // nabitawan na, malaya na ang mga kamay
    // kanang kamay sa hawakan, kaliwa sa ilalim ng tubo (z pabaliktad dahil nakaharap ang baril sa +z ng katawan)
    // Sa paghugot at pagsukbit, ang kanang kamay ang nagdadala; huli sumasama ang kaliwa
    const reach = [THREE.MathUtils.smoothstep(gunDraw, 0, 0.35), THREE.MathUtils.smoothstep(gunDraw, 0.6, 1)];
    myGun.updateWorldMatrix(false, false);
    [[0, -0.17, 0.08], [0, -0.1, -0.16]].forEach((grip, i) => {
      if (!reach[i]) return;
      const arm = arms[i], to = player.worldToLocal(myGun.localToWorld(new THREE.Vector3(...grip)));
      if (i) to.y -= pull * 0.28;
      const far = to.sub(arm.position).length();
      arm.quaternion.slerp(armTurn.setFromUnitVectors(ARM_DOWN, to.divideScalar(far)), reach[i]);
      arm.scale.y = THREE.MathUtils.lerp(1, THREE.MathUtils.clamp(far / 0.75, 0.85, 1.25), reach[i]); // konting unat para umabot
    });
    armsPosed = true;
  }
}
// ibalik sa dati ang mga braso pag wala nang hawak
function freeArms() {
  if (!armsPosed) return;
  armsPosed = false;
  for (const arm of player.children.filter(c => c.isGroup).slice(2)) { arm.rotation.y = 0; arm.scale.y = 1; }
}
// ----- Kutsilyo: nakasukbit sa likod, hinuhugot, pang-malapitan lang -----
const myKnife = knifeModel(scene); myKnife.visible = false;
const knifeArm = box(0.11, 0.11, 0.5, '#e0ac7e', 0.1, -0.12, 0.3, myKnife); knifeArm.rotation.set(0.42, 0.34, 0); // braso sa first person
myKnife.traverse(o => { if (o.isMesh) o.material.emissive.copy(o.material.color).multiplyScalar(0.35); });
const stabBtn = Object.assign(document.createElement('button'), { id: 'knifeStab', type: 'button', textContent: '🗡️', hidden: true });
stabBtn.setAttribute('aria-label', 'Hiwa');
document.body.append(stabBtn);
const knifeSlot = Object.assign(document.createElement('button'), { id: 'knifeSlot', type: 'button', className: 'slot', innerHTML: '<span>🔪</span>', hidden: true });
knifeSlot.setAttribute('aria-label', 'Kutsilyo');
$('hotbar').append(knifeSlot);
function holdKnife() {
  knifeOn = true; gunOn = scoped = false; cableOn = false; plankOn = false; pickPlank(null);
  if (mine() && basket.held) send({ type: 'basket', action: 'hold' });
}
function takeKnife() {
  haveKnife = !haveKnife; knifeOn = false; stabT = 0;
  if (haveKnife) holdKnife();
  toast(haveKnife ? '🔪 Nasa slot na ang kutsilyo (8 para itago o ilabas, R para humiwa)' : 'Ibinalik ang kutsilyo');
}
function toggleKnife() {
  if (!joined || !haveKnife) return toast('Kumuha muna ng kutsilyo sa mesa.');
  if (knifeOn) knifeOn = false; else holdKnife();
}
// Mga puwesto ng kutsilyo: [oras 0..1, x, y, z, rx (taas ng talim), ry, rz (hilig)]
const SLASH_FP = [ // first person (ayon sa camera): nakataas sa kanan, hiwa pababang pakaliwa
  [0, 1, -0.17, -0.55, 1.15, 0.3, 0.3], [0.2, 1.4, -0.02, -0.5, 1.45, 0.3, -0.7], [0.36, 0.1, -0.11, -0.72, 0.55, 0.4, 0.5],
  [0.5, -0.5, -0.29, -0.68, -0.1, 0.5, 1.4], [0.64, -0.8, -0.38, -0.6, -0.3, 0.6, 1.8], [1, 1, -0.17, -0.55, 1.15, 0.3, 0.3]];
const SLASH_TP = [ // third person (ayon sa katawan; y mula sa balikat)
  [0, 0.55, -0.25, 0.6, 1.3, 0.2, 0.25], [0.2, 0.85, 0.15, 0.35, 1.7, 0.2, -0.6], [0.36, 0.35, -0.1, 0.75, 0.6, 0.4, 0.5],
  [0.5, 0.1, -0.4, 0.65, -0.1, 0.5, 1.4], [0.64, 0, -0.5, 0.55, -0.4, 0.6, 1.8], [1, 0.55, -0.25, 0.6, 1.3, 0.2, 0.25]];
function slashAt(keys, k) {
  const i = Math.max(1, keys.findIndex(f => f[0] >= k)), a = keys[i - 1], b = keys[i];
  const t = THREE.MathUtils.smoothstep(k, a[0], b[0]);
  return a.map((v, j) => THREE.MathUtils.lerp(v, b[j], t));
}
const knifeTurn = new THREE.Quaternion(), knifeEuler = new THREE.Euler(0, 0, 0, 'ZXY');
// Puting guhit ng hiwa (hindi tinatamaan ng bala)
const slashFx = new THREE.Mesh(new THREE.RingGeometry(0.2, 0.27, 20, 1, 0.25, 2.3),
  new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false }));
slashFx.raycast = () => {}; slashFx.visible = false; scene.add(slashFx);
function stab() {
  if (!knifeOn || gunBusy() || stabT > 0) return;
  endEmote();
  if (knifeDraw < 1) return;
  stabT = STAB; stabHit = false; beep(260, 120);
  if (!seat && !camLock) { // humarap sa kalaban kung may abot
    const near = knifeTarget();
    player.rotation.y = near ? Math.atan2(near.o.body.position.x - pos.x, near.o.body.position.z - pos.z) : yaw + Math.PI;
  }
}
// Pinakamalapit na kalaban sa harap, abot ng kutsilyo at walang pader sa pagitan
// Sapat na ang nakaharap ang camera O ang katawan (kalahating bilog); pag dikit na, kahit saang gilid
function knifeTarget() {
  const fx = -Math.sin(yaw), fz = -Math.cos(yaw), bx = Math.sin(player.rotation.y), bz = Math.cos(player.rotation.y);
  return [...others.values()].filter(o => o.t.hp !== undefined && !o.t.down).map(o => {
    const p = o.body.position, dx = p.x - pos.x, dz = p.z - pos.z;
    return { o, d: Math.hypot(dx, dz), ahead: dx * fx + dz * fz > 0 || dx * bx + dz * bz > 0, dy: Math.abs(p.y - pos.y) };
  }).filter(c => c.d <= KNIFE_RANGE && (c.ahead || c.d < 1.2) && c.dy < 1.4).sort((a, b) => a.d - b.d)[0];
}
function knifeStrike() {
  const fx = -Math.sin(yaw), fz = -Math.cos(yaw), from = new THREE.Vector3(pos.x, pos.y + 1.1, pos.z);
  const near = knifeTarget();
  if (!near) return;
  const victim = near.o, to = victim.body.position.clone(); to.y += 1.1;
  camera.updateMatrixWorld(); gunRay.setFromCamera(new THREE.Vector2(0, 0), camera); // para sa mga sprite
  const blocked = [0.5, 1.1, 1.8].every(h => {
    const end = victim.body.position.clone(); end.y += h;
    gunRay.set(from, end.clone().sub(from).normalize()); gunRay.near = 0; gunRay.far = from.distanceTo(end);
    return gunRay.intersectObjects(scene.children, true).some(hit => {
      if (!hit.object.isMesh) return false;
      for (let o = hit.object; o; o = o.parent) if (!o.visible || o === player || o === myGun || o === myKnife || o === victim.body) return false;
      return true;
    });
  });
  if (blocked) return;
  const dx = near.d ? (victim.body.position.x - pos.x) / near.d : fx, dz = near.d ? (victim.body.position.z - pos.z) / near.d : fz;
  if (victim.t.id < 0 && victim.t.id !== -1000) botHit(victim.t.name, false, dx, dz);
  else send({ type: 'hit', id: victim.t.id, head: false, dx, dz });
  damagePop(to, false); beep(700, 300);
}
function updateKnife(dt) {
  if (knifeOn && (gunOn || plankOn || cableOn || (mine() && basket.held))) knifeOn = false; // isa lang ang hawak
  const emoting = myAnim.emoteT > 0 || myAnim.w > 0.3 || myAnim.stow > 0;
  knifeDraw = !haveKnife ? 0 : THREE.MathUtils.clamp(knifeDraw + (knifeOn && !emoting && !gunBusy() ? dt : -dt) / DRAW, 0, 1);
  if (knifeDraw < 1) stabT = 0;
  let k = 0; // 0 = nakahanda, 0..1 = humihiwa
  if (stabT > 0) {
    stabT = Math.max(0, stabT - dt);
    k = 1 - stabT / STAB;
    if (k >= 0.4 && !stabHit) { stabHit = true; knifeStrike(); }
  }
  knifeSlot.hidden = !gunTableOn;
  knifeSlot.classList.toggle('full', haveKnife);
  knifeSlot.classList.toggle('on', knifeOn);
  knifeSlot.setAttribute('aria-pressed', knifeOn);
  stabBtn.hidden = !(joined && knifeOn && !gunBusy());
  myKnife.visible = joined && haveKnife && scopeT < 0.5 && !bench.active && (player.visible || knifeDraw > 0);
  const first = !player.visible && !camLock;
  knifeArm.visible = first;
  slashFx.visible = myKnife.visible && k > 0.24 && k < 0.7;
  if (!myKnife.visible) return;
  const out = THREE.MathUtils.smoothstep(knifeDraw, 0, 1); // 0 = likod, 1 = kamay
  if (first) {
    camera.updateMatrixWorld();
    const side = Math.min(0.3, 0.18 * camera.aspect);
    const [, x, y, z, rx, ry, rz] = slashAt(SLASH_FP, k);
    camera.localToWorld(myKnife.position.set(side * x + (1 - out) * 0.22, y - (1 - out) * 0.55, z + (1 - out) * 0.3));
    myKnife.quaternion.copy(camera.quaternion).multiply(knifeTurn.setFromEuler(knifeEuler.set(rx - (1 - out) * 1.6, ry, rz)));
    if (slashFx.visible) {
      camera.localToWorld(slashFx.position.set(0, -0.14, -0.7));
      slashFx.quaternion.copy(camera.quaternion); slashFx.scale.setScalar(Math.min(1, camera.aspect));
      slashFx.material.opacity = 0.75 * Math.sin(Math.PI * (k - 0.24) / 0.46);
    }
    return;
  }
  const arms = player.children.filter(c => c.isGroup).slice(2), arm = arms[0], side = Math.sign(arm.position.x) || 1;
  const torso = player.children[0];
  player.updateWorldMatrix(true, false); torso.updateWorldMatrix(false, false);
  const [, x, y, z, rx, ry, rz] = slashAt(SLASH_TP, k);
  player.localToWorld(myKnife.position.set(side * x, arm.position.y + y, z));
  player.getWorldQuaternion(myKnife.quaternion);
  myKnife.rotateY(Math.PI);
  myKnife.quaternion.multiply(knifeTurn.setFromEuler(knifeEuler.set(rx, -side * ry, -side * rz)));
  if (slashFx.visible) {
    player.localToWorld(slashFx.position.set(side * 0.15, arm.position.y - 0.2, 0.9));
    player.getWorldQuaternion(slashFx.quaternion); slashFx.rotateY(Math.PI); slashFx.scale.setScalar(2.2);
    slashFx.material.opacity = 0.75 * Math.sin(Math.PI * (k - 0.24) / 0.46);
  }
  if (out < 1) { // sukbitan sa ibabang likod, talim pababa
    const arc = Math.sin(Math.PI * out);
    torso.localToWorld(backSpot.set(side * 0.12, -0.2, -0.45));
    myKnife.position.lerpVectors(backSpot, myKnife.position, out);
    myKnife.position.add(aimDir.set(side * 0.6 * arc, 0, 0).applyQuaternion(player.quaternion));
    torso.getWorldQuaternion(backTurn).multiply(armTurn.setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0)));
    myKnife.quaternion.slerpQuaternions(backTurn, myKnife.quaternion, out);
  }
  // kanang kamay ang humuhugot, sumasaksak, at nagsusukbit
  const reach = knifeOn ? THREE.MathUtils.smoothstep(knifeDraw, 0, 0.3) : THREE.MathUtils.smoothstep(knifeDraw, 0, 0.6);
  if (!reach) return;
  myKnife.updateWorldMatrix(false, false);
  const grip = player.worldToLocal(myKnife.localToWorld(new THREE.Vector3(0, 0, 0.02)));
  const far = grip.sub(arm.position).length();
  arm.quaternion.slerp(armTurn.setFromUnitVectors(ARM_DOWN, grip.divideScalar(far)), reach);
  arm.scale.y = THREE.MathUtils.lerp(1, THREE.MathUtils.clamp(far / 0.75, 0.85, 1.25), reach);
  armsPosed = true;
}
tap(knifeSlot, toggleKnife);
tap(stabBtn, stab);
addEventListener('keydown', e => {
  if (e.repeat || e.target.tagName === 'INPUT') return;
  if (e.code === 'Digit8' && gunTableOn) toggleKnife();
  if (e.code === 'KeyR') stab();
});

tap(fireBtn, shoot);
fireBtn.addEventListener('pointerdown', () => trigger = true);
for (const t of ['pointerup', 'pointercancel', 'lostpointercapture', 'pointerleave']) fireBtn.addEventListener(t, () => trigger = false);
addEventListener('blur', () => trigger = false);
// Scope: isang tap = mananatiling naka-scope; long press = habang nakadiin lang. Ang 🎯🔥 ay pumuputok pa pag binitawan. Puwedeng ihila ang daliri para umasinta.
let scopeHold = null, lockBtn = null; // lockBtn: button na nag-iwan ng scope na naka-ON
const scopeOff = () => { scopeHold = null; scoped = false; };
for (const btn of [scopeBtn, scopeFireBtn]) {
  btn.addEventListener('pointerdown', e => {
    e.preventDefault();
    if (scopeHold || document.body.classList.contains('editLayout') || !gunOn || gunBusy() || camLock) return;
    scopeHold = { btn, id: e.pointerId, x: e.clientX, y: e.clientY, at: performance.now(), was: scoped, moved: 0 };
    btn.setPointerCapture(e.pointerId);
    scoped = true; watching = null; endEmote();
  });
  btn.addEventListener('pointermove', e => {
    if (scopeHold?.id !== e.pointerId) return;
    yaw -= (e.clientX - scopeHold.x) * 0.0021; pitch += (e.clientY - scopeHold.y) * 0.0014;
    scopeHold.moved += Math.hypot(e.clientX - scopeHold.x, e.clientY - scopeHold.y);
    scopeHold.x = e.clientX; scopeHold.y = e.clientY;
  });
  for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) btn.addEventListener(t, e => {
    if (scopeHold?.id !== e.pointerId) return;
    const tapped = t === 'pointerup' && !scopeHold.was && scopeHold.moved < 12 && performance.now() - scopeHold.at < 250;
    if (tapped && scoped) { lockBtn = btn; scopeHold = null; return; } // tap: manatili hanggang sa susunod na pindot
    if (t === 'pointerup' && btn === scopeFireBtn && scoped) shoot(); // bitaw = putok; cancel = walang putok
    scopeOff();
  });
  btn.addEventListener('contextmenu', e => e.preventDefault()); // walang menu pag long press
}
addEventListener('blur', scopeOff);
tap(reloadBtn, () => { endEmote(); reload(); });
tap(shoulderBtn, () => { shoulder = !shoulder; watching = null; });

// ----- Sit and door (button or F) -----
const SEATS = [[15, -9.6, 0], [19, -9.6, 0]];
for (const x of [-4, 4]) for (const z of [-2.6, -1.4]) SEATS.push([x, z, -Math.sign(x) * Math.PI / 2]);
let seat = null;
const act = document.createElement('button');
act.id = 'act'; act.type = 'button'; act.hidden = true;
document.body.appendChild(act);
function promptText(button, label) {
  if (button.dataset.label === label) return;
  button.dataset.label = label;
  button.innerHTML = `<b>E</b><span>${label}</span>`;
}
// Keep a prompt on top of its object, but never outside the screen
function screenSpot(x, y, z) {
  const p = toScreen(x, y, z) || [innerWidth / 2, innerHeight * 0.6];
  return [THREE.MathUtils.clamp(p[0], 70, innerWidth - 70), THREE.MathUtils.clamp(p[1], 90, innerHeight - 230)];
}
function placePrompt(button, x, y, z) {
  const [px, py] = screenSpot(x, y, z);
  button.style.left = `${px}px`;
  button.style.top = `${py}px`;
}

// ----- Ang itsura ng E ay nasa 3D: ibabaw ng mundo pero LIKOD ng character -----
// (ang HTML button ay invisible na lang, pang-pindot)
const FADE_FAR = 3.5; // gaano kalayo pa bago tuluyang mawala
function makePrompt() {
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, depthTest: false, depthWrite: false, sizeAttenuation: false, fog: false, toneMapped: false }));
  sprite.renderOrder = 20; sprite.visible = false; scene.add(sprite);
  return { sprite, k: 0, label: '', w: 0, at: null };
}
const actHint = makePrompt(), tvHint = makePrompt();
function paintPrompt(h, label) {
  if (h.label === label) return;
  h.label = label;
  const c = document.createElement('canvas'), g = c.getContext('2d'), font = px => `700 ${px}px Fredoka,"Trebuchet MS",sans-serif`;
  g.font = font(18);
  h.w = Math.ceil(g.measureText(label).width) + 72;
  c.width = h.w * 3; c.height = 56 * 3; g.scale(3, 3);
  g.fillStyle = 'rgba(27,36,66,.93)'; g.beginPath(); g.roundRect(0, 0, h.w, 56, 14); g.fill();
  g.strokeStyle = '#fff'; g.lineWidth = 2; g.beginPath(); g.roundRect(8, 10, 36, 36, 8); g.stroke();
  g.fillStyle = '#fff'; g.textBaseline = 'middle';
  g.textAlign = 'center'; g.font = font(20); g.fillText('E', 26, 29);
  g.textAlign = 'left'; g.font = font(18); g.fillText(label, 54, 29);
  const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.minFilter = THREE.LinearFilter; map.generateMipmaps = false;
  h.sprite.material.map?.dispose(); h.sprite.material.map = map; h.sprite.material.needsUpdate = true;
}
const closeness = (d, range) => THREE.MathUtils.clamp(1 - (d - range) / FADE_FAR, 0, 1);
// Pinakamalapit na bagay kahit wala pa sa abot, para unti-unting lumitaw ang E
function actNear() {
  if (!act.hidden) return { goal: 1, label: act.dataset.label, at: null };
  const list = zoneOff.has('house') ? [] : [[17, 1.6, -5, 2.4, doorOpen ? 'Isara ang pinto' : 'Buksan ang pinto']];
  list.push([SHOP.x, 1.6, SHOP.z + 1.1, 1.8, shopLabel()]);
  if (gunTableOn) list.push([GUN.x - 1.55, 1.7, GUN.z + 0.6, 2.2, gotGun ? 'Ibalik ang baril' : 'Kunin ang baril'],
    [GUN.x + 1.6, 1.7, GUN.z + 0.6, 2.2, haveKnife ? 'Ibalik ang kutsilyo' : 'Kunin ang kutsilyo']);
  if (gunTableOn && akMode) list.push([GUN.x, 2.1, GUN.z + 0.6, 2.2, gotAk ? 'Ibalik ang AK' : 'Kunin ang AK']);
  list.push([BENCH.x, 1.7, BENCH.z + 0.6, 2.7, 'Gumawa ng UTP cable']);
  if (basket.holder === null && !zoneOff.has('picnic')) list.push([basket.x, basket.y + 1.5, basket.z, 1.8, 'Kunin ang basket']);
  let best = { goal: 0 };
  for (const [x, y, z, range, label] of list) {
    const goal = joined && toScreen(x, y, z) ? closeness(Math.hypot(pos.x - x, pos.z - z), range) : 0;
    if (goal > best.goal) best = { goal, label, at: [x, y, z] };
  }
  return best;
}
function tvNear() {
  if (!use.hidden) return { goal: 1, label: use.dataset.label, at: null };
  const dx = Math.max(0, Math.abs(pos.x) - 7), dz = Math.max(0, SCREEN.z - pos.z, pos.z - SCREEN.z - 8);
  const at = [0, SCREEN.y + 0.3, SCREEN.z];
  return { goal: joined && toScreen(...at) ? closeness(Math.hypot(dx, dz), 0) : 0, label: 'TV', at };
}
function drawPrompt(h, button, { goal, label, at }, dt) {
  h.k += (goal - h.k) * ease(9, dt); // fade na animation
  h.sprite.visible = h.k > 0.02;
  if (goal > 0) {
    paintPrompt(h, label);
    // habang pwedeng pindutin, sundan ang button; kung hindi, sa mismong bagay
    h.at = at ? screenSpot(...at) : [parseFloat(button.style.left), parseFloat(button.style.top)];
  }
  if (!h.sprite.visible || !h.at) return;
  // lumiliit kasabay ng mundo pag naka-zoom out ang camera
  const zoomScale = THREE.MathUtils.clamp(5 / camera.position.distanceTo(pos), 0.55, 1);
  const size = 0.7 * zoomScale * (0.45 + 0.55 * h.k) * 2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) / innerHeight;
  h.sprite.scale.set(h.w * size, 56 * size, 1);
  h.sprite.position.set(h.at[0] / innerWidth * 2 - 1, 1 - h.at[1] / innerHeight * 2, 0.5).unproject(camera);
  h.sprite.material.opacity = h.k;
}
// Upuang nadidikitan ng player (mga bangko sa x = ±4 ay mas makitid ang puwesto)
const touchSeat = () => SEATS.find(([x, z]) => !(z === -9.6 && zoneOff.has('house')) && Math.abs(pos.x - x) < 0.95 && Math.abs(pos.z - z) < (Math.abs(x) === 4 ? 0.6 : 0.95) &&
  ![...others.values()].some(o => o.t.s && Math.hypot(o.t.x - x, o.t.z - z) < 0.3));
function stand() {
  const [x, z, r] = seat; seat = null; sitT = 0; sitArmed = false;
  standFrom = { x, z, tx: x + Math.sin(r) * 1.1, tz: z + Math.cos(r) * 1.1 }; standT = STAND; vy = 0;
}
// Ano ang pinakamalapit na magagawa: kunin ang basket, pinto, o umupo
function target() {
  if (ground?.balcony) return { kind: 'tele', label: 'Teleport pababa', at: ground.tele };
  if (Math.hypot(pos.x - OBBY_SWITCH.x, pos.z - OBBY_SWITCH.z) < 2.5 && pos.y < 2)
    return { kind: 'obby', label: obbyOn ? 'I-OFF ang Obby' : 'I-ON ang Obby', at: [OBBY_SWITCH.x, 1.7, OBBY_SWITCH.z] };
  if (!zoneOff.has('picnic') && basket.holder === null && Math.hypot(pos.x - basket.x, pos.z - basket.z) < 1.8 && Math.abs(pos.y - basket.y) < 1.5)
    return { kind: 'basket', label: 'Kunin ang basket', at: [basket.x, basket.y + 1.5, basket.z] };
  if (!zoneOff.has('house') && Math.hypot(pos.x - 17, pos.z + 5) < 2.4)
    return { kind: 'door', label: doorOpen ? 'Isara ang pinto' : 'Buksan ang pinto', at: [17, 1.6, -5] };
  if (Math.hypot(pos.x - BENCH.x, pos.z - BENCH.z) < 2.7)
    return { kind: 'bench', label: 'Gumawa ng UTP cable', at: [BENCH.x, 1.7, BENCH.z + 0.6] };
  if (gunTableOn && Math.abs(pos.x - GUN.x) < 3 && Math.abs(pos.z - GUN.z) < 2.2 && pos.y < 2)
    return akMode && Math.abs(pos.x - GUN.x) < 0.8 ? { kind: 'ak', label: gotAk ? 'Ibalik ang AK' : 'Kunin ang AK', at: [GUN.x, 1.7, GUN.z + 0.6] }
      : pos.x > GUN.x
      ? { kind: 'knife', label: haveKnife ? 'Ibalik ang kutsilyo' : 'Kunin ang kutsilyo', at: [GUN.x + 1.6, 1.7, GUN.z + 0.6] }
      : { kind: 'gun', label: gotGun ? 'Ibalik ang baril' : 'Kunin ang baril', at: [GUN.x - 1.55, 1.7, GUN.z + 0.6] };
  if (nearShop()) return { kind: 'shop', label: shopLabel(), at: [SHOP.x, 1.6, SHOP.z + 1.1] };
  return null;
}
function doAct() {
  if (!joined) return;
  if (seat) return stand();
  const t = target();
  if (t?.kind === 'gun') return takeGun();
  if (t?.kind === 'ak') return takeAk();
  if (t?.kind === 'knife') return takeKnife();
  if (t?.kind === 'tele') teleportDown();
  else if (t?.kind === 'obby') send({ type: 'obby', on: !obbyOn });
  else if (t?.kind === 'bench') bench.open();
  else if (t?.kind === 'shop') buyParrot();
  else if (t?.kind === 'door') send({ type: 'door', open: !doorOpen });
  else if (t?.kind === 'basket') plankOn = false, send({ type: 'basket', action: 'take' });
}
tap(act, doAct);
addEventListener('keydown', e => { if (e.code === 'KeyF' && !e.repeat && e.target.tagName !== 'INPUT') doAct(); });

// ----- Hotbar at pagbuhat ng basket -----
const hotbar = $('hotbar'), slot = $('slot'), dropBtn = $('dropBtn');
const mine = () => joined && basket.holder === myId;
function toggleHold() {
  if (!joined) return;
  if (mine()) { if (!basket.held) plankOn = false; send({ type: 'basket', action: 'hold' }); }
  else toast('Wala ka pang dala. Lapitan ang basket at pindutin ang E.');
}
function dropBasket() {
  if (!mine() || !basket.held) return;
  if (!ground && !seat) return toast('Tumapak muna sa lupa bago ibaba');
  let x = pos.x + Math.sin(player.rotation.y) * 1.1, z = pos.z + Math.cos(player.rotation.y) * 1.1;
  const floor = () => Math.max(-Infinity, ...blocks
    .filter(b => Math.abs(x - b.mesh.position.x) < b.w / 2 && Math.abs(z - b.mesh.position.z) < b.d / 2)
    .map(b => b.mesh.position.y + (b.h ?? 1) / 2).filter(top => top <= pos.y + 0.6));
  let y = floor();
  if (y === -Infinity || solids.some(([sx, sz, hw, hd]) => Math.abs(x - sx) < hw + 0.3 && Math.abs(z - sz) < hd + 0.3)) {
    x = pos.x; z = pos.z; y = floor();
  }
  if (y === -Infinity) y = 0;
  if (!zoneOff.has('picnic') && y === 0 && Math.abs(x + 7.3) < 1.3 && Math.abs(z - 9.8) < 0.75) y = 0.56; // sa ibabaw ng mesa
  else if (y === 0 && Math.abs(x + 7.3) < 3.3 && Math.abs(z - 9.8) < 2.55) y = 0.06; // sa picnic blanket
  send({ type: 'basket', action: 'drop', x, y, z });
}
tap(slot, toggleHold);
tap(dropBtn, dropBasket);
addEventListener('keydown', e => {
  if (e.repeat || e.target.tagName === 'INPUT') return;
  if (e.code === 'Digit4') toggleHold();
  if (e.code === 'KeyG') dropBasket();
});
// ----- Plank block na parang Minecraft: 1x1x1 na cube, naka-grid -----
const wood = canvasTexture(16, 16, g => {
  for (let row = 0; row < 4; row++) {
    const y = row * 4;
    g.fillStyle = ['#b8945f', '#af8a55', '#bc9862', '#a9854f'][row]; g.fillRect(0, y, 16, 4);
    g.fillStyle = '#c9a971'; g.fillRect((row * 5 + 1) % 10, y, 5, 1); g.fillRect((row * 7 + 8) % 13, y + 1, 3, 1);
    g.fillStyle = '#967443'; g.fillRect((row * 9 + 4) % 12, y + 2, 4, 1);
    g.fillStyle = '#6b5030'; g.fillRect(0, y + 3, 16, 1); g.fillRect([11, 3, 13, 6][row], y, 1, 3);
  }
});
wood.magFilter = THREE.NearestFilter;
const woodPaint = new THREE.MeshLambertMaterial({ map: wood });
const planks = new Map(), plankGeo = new THREE.BoxGeometry(1, 1, 1);
let plankOn = false;
// Maliit na plank sa kanang kamay ng may hawak
function holdPlank(body, a, has) {
  const arm = body.children.filter(c => c.isGroup)[2];
  if (a.swing > 0) { arm.rotation.x -= 1.3 * swingArc(a); arm.rotation.z -= 0.25 * swingArc(a); } // hampas paharap, gaya sa Minecraft
  let item = body.userData.plank;
  if (!item) {
    if (!has) return;
    item = body.userData.plank = new THREE.Mesh(plankGeo, woodPaint);
    item.scale.setScalar(0.42); item.position.set(0, -0.8, 0.22); item.castShadow = true;
    arm.add(item);
  }
  item.visible = has;
  if (has && a.rest < 0.001) arm.rotation.x -= 0.5 * (1 - Math.min(1, a.w)); // bahagyang nakaangat
}
function addPlank({ id, x, y, z }) {
  if (planks.has(id)) return;
  const mesh = new THREE.Mesh(plankGeo, woodPaint);
  mesh.position.set(x, y, z); mesh.castShadow = mesh.receiveShadow = true; scene.add(mesh);
  const block = { mesh, w: 1, d: 1, h: 1, id };
  blocks.push(block); planks.set(id, block);
}
function removePlank(id) {
  const block = planks.get(id);
  if (!block) return;
  scene.remove(block.mesh);
  blocks.splice(blocks.indexOf(block), 1); planks.delete(id);
}
function setPlanks(list) { for (const id of [...planks.keys()]) removePlank(id); list.forEach(addPlank); }

const ray = new THREE.Raycaster(), tapAt = new THREE.Vector2();
function aim(px, py) {
  tapAt.set(px / innerWidth * 2 - 1, 1 - py / innerHeight * 2);
  ray.setFromCamera(tapAt, camera);
  scene.updateMatrixWorld();
  const hit = ray.intersectObjects(blocks.map(b => b.mesh), false)[0];
  return hit && { ...hit, block: blocks.find(b => b.mesh === hit.object) };
}
// Ghost plank: preview muna bago ilagay
const ghostPaint = new THREE.MeshBasicMaterial({ map: wood, transparent: true, opacity: 0.55, depthWrite: false });
const ghost = new THREE.Mesh(plankGeo, ghostPaint);
ghost.add(new THREE.LineSegments(new THREE.EdgesGeometry(ghost.geometry), new THREE.LineBasicMaterial({ color: '#ffffff', depthTest: false, transparent: true, opacity: 0.45 })));
ghost.renderOrder = ghost.children[0].renderOrder = 22; // natatakpan ng katawan ang loob, guhit lang ang tumatagos
ghost.scale.setScalar(1.01); // iwas kutitap kapag kapantay ng lupa o tubig
ghost.visible = false; scene.add(ghost);
const pickedPaint = new THREE.MeshLambertMaterial({ map: wood, color: '#ff9d8a', emissive: '#5a1200' });
const buildBar = $('buildBar'), placeBtn = $('placeBtn'), removeBtn = $('removeBtn');
let pin = null, picked = null, plan = null;
const cell = v => Math.floor(v) + 0.5; // gitna ng 1x1 na kahon sa grid
const overPool = (x, z) => !zoneOff.has('pool') && x > -22 && x < -12 && z > 7 && z < 15;
const onMe = (x, z) => Math.abs(pos.x - x) < 0.5 + R && Math.abs(pos.z - z) < 0.5 + R;
const sameSpot = (b, x, z) => Math.abs(x - b.mesh.position.x) < (1 + b.w) / 2 - 0.01 && Math.abs(z - b.mesh.position.z) < (1 + b.d) / 2 - 0.01;
// Kung saan ilalagay kapag tinap: katabi ng mukha ng block na tinamaan
function pinAt(px, py) {
  const hit = aim(px, py);
  const { origin, direction } = ray.ray;
  const t = -origin.y / direction.y, wx = origin.x + direction.x * t, wz = origin.z + direction.z * t;
  let x, y, z;
  if (t > 0 && overPool(wx, wz) && (!hit || t < hit.distance)) { x = cell(wx); y = -0.5; z = cell(wz); }
  else {
    if (!hit) return;
    const n = hit.face.normal, p = hit.point, c = hit.block.mesh.position, h = hit.block.h ?? 1;
    x = cell(p.x + n.x * 0.01); z = cell(p.z + n.z * 0.01);
    y = n.y > 0.5 ? c.y + h / 2 + 0.5 : cell(p.y + n.y * 0.01);
  }
  pin = { x, y, z, keep: Math.max(3.5, Math.hypot(x - pos.x, z - pos.z) + 1.5) };
}
// Kung walang tinap: sa harap mo, at pumapatong sa nandoon
function inFront() {
  const sin = Math.sin(player.rotation.y), cos = Math.cos(player.rotation.y);
  let x, z, away = 1.2;
  do { x = cell(pos.x + sin * away); z = cell(pos.z + cos * away); away += 0.25; } while (onMe(x, z) && away < 3);
  const tops = blocks.filter(b => sameSpot(b, x, z)).map(b => ({ top: b.mesh.position.y + (b.h ?? 1) / 2, max: pos.y + (b.id === undefined ? 1.3 : 3.5) })).filter(o => o.top <= o.max).map(o => o.top);
  let top = Math.max(-Infinity, ...tops);
  if (overPool(x, z) && top < 0) top = -1; // pantay sa tubig
  return { x, z, y: (top === -Infinity ? 0 : top) + 0.5 };
}
// Harap lang (kaliwa hanggang kanan) ang puwede; may kalahating block na palugit sa mismong gilid
function behindMe(x, z) {
  if (x === cell(pos.x) && z === cell(pos.z)) return false; // sa ilalim o ibabaw mo mismo
  return (x - pos.x) * Math.sin(player.rotation.y) + (z - pos.z) * Math.cos(player.rotation.y) < -0.5;
}
function blocked({ x, y, z }) {
  if (behindMe(x, z)) return 'Bawal maglagay sa likod, humarap ka muna';
  if (Math.hypot(x - pos.x, z - pos.z) > 10) return 'Masyadong malayo, lumapit ka pa';
  if (onMe(x, z) && y + 0.5 > pos.y + 0.3 && y - 0.5 < pos.y + H) return 'Nakaharang ka, umatras ng konti';
  if ([...planks.values()].some(b => sameSpot(b, x, z) && Math.abs(y - b.mesh.position.y) < 0.99)) return 'May plank na diyan';
  return '';
}
function confirmPlank() {
  if (!joined || !plankOn || !plan) return;
  const why = blocked(plan);
  if (why) return toast(why);
  send({ type: 'place', x: plan.x, y: plan.y, z: plan.z });
  myAnim.swing = 1;
  pin = null;
}
function pickPlank(id) {
  if (planks.has(picked)) planks.get(picked).mesh.material = woodPaint;
  picked = id;
  if (planks.has(id)) planks.get(id).mesh.material = pickedPaint;
}
function removePicked() {
  if (picked !== null) send({ type: 'remove', id: picked });
  pickPlank(null);
}
const emptyHanded = () => !plankOn && !(mine() && basket.held);
function updatePlanks() {
  const building = joined && plankOn;
  buildBar.hidden = !building;
  ghost.visible = building;
  if (building) {
    if (pin && Math.hypot(pos.x - pin.x, pos.z - pin.z) > pin.keep) pin = null;
    plan = pin || inFront();
    ghost.position.set(plan.x, plan.y, plan.z);
    ghostPaint.color.set(blocked(plan) ? '#ff5a5a' : '#9dff9d');
  } else plan = pin = null;
  const block = planks.get(picked);
  if (!joined || !emptyHanded() || !block || Math.hypot(pos.x - block.mesh.position.x, pos.z - block.mesh.position.z) > 14) pickPlank(null);
  removeBtn.hidden = picked === null;
  if (!removeBtn.hidden) placePrompt(removeBtn, block.mesh.position.x, block.mesh.position.y + 0.8, block.mesh.position.z);
}
// Tap: sa plank = lalabas ang ✖, sa lupa = ililipat ang ghost
let tapStart = null;
view.addEventListener('pointerdown', e => tapStart = touches.size > 1 ? null : { id: e.pointerId, x: e.clientX, y: e.clientY, t: e.timeStamp });
view.addEventListener('pointerup', e => {
  const start = tapStart; tapStart = null;
  if (!joined || !start || start.id !== e.pointerId || e.timeStamp - start.t > 500 || Math.hypot(e.clientX - start.x, e.clientY - start.y) > 12) return;
  if (near && onTv(e.clientX, e.clientY)) return;
  const id = aim(e.clientX, e.clientY)?.block.id ?? null;
  if (emptyHanded()) return pickPlank(id); // ✖ lang pag walang hawak
  if (plankOn) pinAt(e.clientX, e.clientY);
});
tap(placeBtn, confirmPlank);
tap(removeBtn, removePicked);
addEventListener('keydown', e => {
  if (e.repeat || e.target.tagName === 'INPUT') return;
  if (e.code === 'KeyV') confirmPlank();
  if (e.code === 'KeyX') removePicked();
});
const plankSlot = $('plankSlot');
// Icon sa hotbar: 3D (isometric) na block gaya sa Minecraft, gamit ang texture ng block
const cubeIcon = document.createElement('canvas'); cubeIcon.width = cubeIcon.height = 128;
const ink = cubeIcon.getContext('2d'); ink.imageSmoothingEnabled = false;
// Bawat mukha: [transform ng 16x16 texture, dilim ng anino]
for (const [matrix, shade] of [
  [[56, -28, 56, 28, 8, 32], 0],    // ibabaw
  [[56, 28, 0, 64, 8, 32], 0.22],   // kaliwa
  [[56, -28, 0, 64, 64, 60], 0.42], // kanan
]) {
  ink.setTransform(...matrix.map((n, i) => i < 4 ? n / 16 : n));
  ink.drawImage(wood.image, 0, 0);
  ink.fillStyle = `rgba(0,0,0,${shade})`; ink.fillRect(0, 0, 16, 16);
}
Object.assign(plankSlot.querySelector('span'), { textContent: '' }).style.cssText =
  `display:inline-block;width:42px;height:42px;vertical-align:middle;background:url(${cubeIcon.toDataURL()}) 0 0/100% 100%`;
function togglePlank() {
  if (!joined) return;
  plankOn = !plankOn;
  pin = null;
  if (!plankOn) return;
  if (mine() && basket.held) send({ type: 'basket', action: 'hold' }); // isa lang ang hawak
  toast('✔ para ilagay. Ibaba ang plank (5) para makapagbura.');
}
tap(plankSlot, togglePlank);
// Sprint: naka-on = takbo pag sagad ang joystick, naka-off = lakad lang
const sprintBtn = $('sprint');
function showSprint() { sprintBtn.classList.toggle('on', sprintOn); sprintBtn.setAttribute('aria-pressed', sprintOn); }
showSprint();
tap(sprintBtn, () => { sprintOn = !sprintOn; showSprint(); try { localStorage.setItem('sprint', sprintOn ? '1' : '0'); } catch {} });
addEventListener('keydown', e => { if (e.code === 'Digit5' && !e.repeat && e.target.tagName !== 'INPUT') togglePlank(); });

const hand = new THREE.Vector3();
function updateBasket() {
  hotbar.hidden = !joined;
  const have = mine();
  slot.classList.toggle('full', have);
  slot.classList.toggle('on', have && basket.held);
  slot.setAttribute('aria-pressed', have && basket.held);
  dropBtn.hidden = !(have && basket.held);
  plankSlot.classList.toggle('on', plankOn);
  plankSlot.setAttribute('aria-pressed', plankOn);
  if (basket.holder === null) {
    basketModel.visible = true;
    basketModel.scale.setScalar(1);
    basketModel.position.set(basket.x, basket.y, basket.z);
    basketModel.rotation.y = 0;
    return;
  }
  const body = have ? player : others.get(basket.holder)?.body;
  basketModel.visible = !!body && basket.held && body.visible;
  if (!basketModel.visible) return;
  const arm = body.children.filter(c => c.isGroup)[3]; // kaliwang kamay, para libre ang kanan sa Hi at Turo
  arm.rotation.x = -0.25; arm.rotation.z = -0.32;
  arm.updateWorldMatrix(true, false);
  hand.set(0, -0.72, 0).applyMatrix4(arm.matrixWorld);
  const size = 0.55;
  basketModel.scale.setScalar(size);
  basketModel.position.set(hand.x, Math.max(body.position.y + 0.02, hand.y - 1.25 * size), hand.z);
  basketModel.rotation.y = body.rotation.y;
}
function sitPose(body, a, dt, sitting) {
  a.sit = THREE.MathUtils.clamp(a.sit + (sitting ? dt : -dt) / STAND, 0, 1);
  if (!a.sit) return;
  const t = 1 - a.sit, open = 1 - THREE.MathUtils.smoothstep(t, 0.25, 1), bump = Math.sin(Math.PI * t);
  body.children.filter(c => c.isGroup).slice(0, 2).forEach(leg => {
    leg.rotation.x = THREE.MathUtils.lerp(leg.rotation.x, -Math.PI / 2, open);
  });
  if (bump > 0.001) poseUpper(body, 0.08 * bump, 0.6 * bump, Math.min(1, bump * 2), [-0.9, -0.9]);
}

// ----- Night mode and Marvin's mod menu -----
const starAt = [];
for (let i = 0; i < 350; i++) {
  const a = Math.random() * Math.PI * 2, u = 0.1 + Math.random() * 0.9, r = Math.sqrt(1 - u * u);
  starAt.push(Math.cos(a) * r * 170, u * 170, Math.sin(a) * r * 170);
}
const starGeo = new THREE.BufferGeometry();
starGeo.setAttribute('position', new THREE.Float32BufferAttribute(starAt, 3));
const stars = new THREE.Points(starGeo, new THREE.PointsMaterial({ color: '#ffffff', size: 2, sizeAttenuation: false, fog: false }));
stars.visible = false;
sky.add(stars);
const lamps = [[-3, -10], [3, -10], [-3, 5], [3, 5], [17, -8]].map(([x, z]) => {
  const l = new THREE.PointLight('#ffd27a', 0, 14);
  l.position.set(x, 3, z); l.visible = false; scene.add(l);
  return l;
});
lamps.forEach((l, i) => zones[i < 4 ? 'lamp' : 'house'].add(l)); // ang ika-5 ay ilaw sa loob ng bahay
let night = false;
// Soft glow around each lamp post, and fireflies that slowly gather there
const glowMap = canvasTexture(64, 64, c => {
  const f = c.createRadialGradient(32, 32, 0, 32, 32, 32);
  f.addColorStop(0, 'rgba(255,255,255,1)'); f.addColorStop(0.3, 'rgba(255,255,255,0.45)'); f.addColorStop(1, 'rgba(255,255,255,0)');
  c.fillStyle = f; c.fillRect(0, 0, 64, 64);
});
const glowPaint = color => ({ map: glowMap, color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
const posts = [[-3, -10], [3, -10], [-3, 5], [3, 5]];
const halos = posts.map(([x, z]) => {
  const h = new THREE.Sprite(new THREE.SpriteMaterial(glowPaint('#ffd27a')));
  h.position.set(x, 3.32, z); h.scale.set(3.4, 3.4, 1); h.visible = false; scene.add(h);
  return h;
});
const FLIES = 120;
const flies = Array.from({ length: FLIES }, (_, i) => ({ post: posts[i % 4], r: 0.5 + Math.random() * 2.2, y: 0.8 + Math.random() * 2.8, a: Math.random() * 6.3, v: (Math.random() - 0.5) * 1.6 }));
const flyGeo = new THREE.BufferGeometry();
flyGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(FLIES * 3), 3));
const swarm = new THREE.Points(flyGeo, new THREE.PointsMaterial({ ...glowPaint('#d9ff5a'), size: 0.3 }));
swarm.frustumCulled = false; swarm.visible = false; scene.add(swarm);
zones.lamp.add(...halos, swarm);
let nightTime = 0;
function stepNight(dt) {
  if (!night || zoneOff.has('lamp')) return;
  nightTime += dt;
  const count = Math.min(FLIES, 4 + Math.floor(nightTime * 3)), at = flyGeo.attributes.position;
  flies.forEach((f, i) => {
    const a = f.a + nightTime * f.v;
    at.setXYZ(i, f.post[0] + Math.cos(a) * f.r, f.y + Math.sin(nightTime * 2 + f.a) * 0.3, f.post[1] + Math.sin(a * 1.3) * f.r);
  });
  at.needsUpdate = true;
  flyGeo.setDrawRange(0, count);
}
// Pixel-art na araw at buwan; sumasabay sa langit para laging malayo
function pixelArt(shade) { // 32x32, ang shade(dx, dy, layo) ang nagbibigay ng kulay
  const t = canvasTexture(32, 32, g => {
    for (let x = 0; x < 32; x++) for (let y = 0; y < 32; y++) {
      const dx = x - 15.5, dy = y - 15.5, c = shade(dx, dy, Math.hypot(dx, dy), x, y);
      if (c) { g.fillStyle = c; g.fillRect(x, y, 1, 1); }
    }
  });
  t.magFilter = THREE.NearestFilter;
  return t;
}
const sunFace = pixelArt((dx, dy, r) => r > 15 ? null : r > 13 ? '#ff9f1c' : r > 10.5 ? '#ffc22e' : Math.hypot(dx + 3, dy + 3) < 6 ? '#fffbd1' : '#ffe45c');
const sunRays = pixelArt((dx, dy, r) => r > 9 && r < 16 && Math.cos(Math.atan2(dy, dx) * 10) > 0.72 - (16 - r) * 0.06 ? (r < 12.5 ? '#ffd23f' : '#ffab2e') : null);
const craters = [[-6, -5, 3.6], [5, 4, 4.4], [6, -7, 2.2], [-5, 7, 2.6], [1, -1, 1.5]];
const moonFace = pixelArt((dx, dy, r, x, y) => {
  if (r > 15) return null;
  for (const [cx, cy, s] of craters) {
    const d = Math.hypot(dx - cx, dy - cy);
    if (d < s) return dx - cx + dy - cy < -s * 0.3 ? '#97a3c4' : '#b4bed9'; // lilim sa loob ng butas
    if (d < s + 1.1 && dx - cx + dy - cy > 0) return '#ffffff'; // kislap sa gilid
  }
  if (dx * 0.7 + dy * 0.7 > 8 || r > 13.8) return '#c3cce6';
  return (x * 7 + y * 13) % 11 === 0 ? '#dbe2f5' : '#eef2ff';
});
// Medium: 64x64, parehong sukat ng hugis pero doble ang detalye
function pixelArtHD(shade) {
  const t = canvasTexture(64, 64, g => {
    for (let x = 0; x < 64; x++) for (let y = 0; y < 64; y++) {
      const dx = (x - 31.5) / 2, dy = (y - 31.5) / 2, c = shade(dx, dy, Math.hypot(dx, dy), x, y);
      if (c) { g.fillStyle = c; g.fillRect(x, y, 1, 1); }
    }
  });
  t.magFilter = THREE.NearestFilter;
  return t;
}
const noise = (x, y) => Math.abs(Math.sin(x * 12.9898 + y * 78.233) * 43758.5453) % 1;
let sunFaceHD, sunRaysHD, moonFaceHD;
function makeSkyHD() {
sunFaceHD = pixelArtHD((dx, dy, r, x, y) => {
  if (r > 15) return null;
  if (r > 13.8) return '#ff8a14';
  const v = r + (noise(x >> 1, y >> 1) - 0.5) * 2.4;
  return Math.hypot(dx + 3, dy + 3) < 5 ? '#fffef0' : v < 6.5 ? '#fff6a8' : v < 9.5 ? '#ffe862' : v < 12 ? '#ffd23c' : '#ffb326';
});
sunRaysHD = pixelArtHD((dx, dy, r) => {
  const a = Math.atan2(dy, dx), long = Math.cos(a * 8), short = Math.cos(a * 8 + Math.PI);
  if (r > 8 && r < 16 && long > 0.55 + (r - 8) * 0.055) return r < 12 ? '#ffe04a' : '#ffad2e';
  if (r > 8 && r < 13 && short > 0.75 + (r - 8) * 0.04) return '#ffc636';
  return null;
});
const seas = [[-4, 1, 6], [2, 7, 4], [-1, -8, 3.5]];
moonFaceHD = pixelArtHD((dx, dy, r, x, y) => {
  if (r > 15) return null;
  const n = noise(x >> 1, y >> 1);
  let tone = 238 - (n > 0.82 ? 14 : 0);
  for (const [cx, cy, s] of seas) if (Math.hypot(dx - cx, dy - cy) + (n - 0.5) * 2 < s) tone -= 24;
  for (const [cx, cy, s] of [...craters, [9, 2, 1.3], [-10, -2, 1.2], [2, 11, 1.1]]) {
    const d = Math.hypot(dx - cx, dy - cy), side = dx - cx + dy - cy;
    if (d < s) tone = side < -s * 0.3 ? 150 : 188;
    else if (d < s + 0.9) tone = side > 0 ? 255 : 205;
  }
  const edge = dx * 0.7 + dy * 0.7; // lilim sa kanang ibaba
  if (edge > 6) tone -= Math.min(55, (edge - 6) * 7);
  if (r > 14) tone -= 18;
  return `rgb(${tone - 8},${tone - 2},${Math.min(255, tone + 14)})`;
});
}
const brightAt = [], brightTint = [];
for (let i = 0; i < 70; i++) {
  const a = Math.random() * Math.PI * 2, u = 0.15 + Math.random() * 0.85, r = Math.sqrt(1 - u * u);
  brightAt.push(Math.cos(a) * r * 168, u * 168, Math.sin(a) * r * 168);
  brightTint.push(...[[1, 1, 1], [0.72, 0.82, 1], [1, 0.88, 0.68]][i % 3]);
}
const brightGeo = new THREE.BufferGeometry();
brightGeo.setAttribute('position', new THREE.Float32BufferAttribute(brightAt, 3));
brightGeo.setAttribute('color', new THREE.Float32BufferAttribute(brightTint, 3));
const brightStars = new THREE.Points(brightGeo, new THREE.PointsMaterial({ size: 3.5, sizeAttenuation: false, vertexColors: true, transparent: true, depthWrite: false, fog: false }));
brightStars.visible = false;
sky.add(brightStars);
function skyBody(glow, layers) {
  const g = new THREE.Group(), parts = [], meshes = [];
  const add = (obj, opacity) => { obj.userData.opacity = opacity; parts.push(obj); g.add(obj); };
  const halo = new THREE.Sprite(new THREE.SpriteMaterial(glowPaint(glow)));
  halo.scale.set(52, 52, 1); add(halo, 0.8);
  layers.forEach(([map, size], i) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size), new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, fog: false }));
    m.position.z = 0.3 + i * 0.3; add(m, 1); meshes.push(m);
  });
  for (const p of parts) p.material.onBeforeCompile = () => {}; // araw at buwan: laging malinaw
  g.traverse(o => o.userData.sharp = true);
  sky.add(g);
  return { g, parts, meshes };
}
const sunBody = skyBody('#ffb43c', [[sunRays, 26], [sunFace, 14]]);
const moonBody = skyBody('#8fa8ff', [[moonFace, 15]]);
function placeBody(body, angle, shown) {
  // angle 0 = high in the sky; it travels left to right in front of the starting view
  body.g.position.set(Math.sin(angle) * 110 - 25, Math.cos(angle) * 55 - 33, -130);
  body.g.lookAt(sky.position);
  body.g.visible = shown > 0.01;
  for (const p of body.parts) p.material.opacity = shown * p.userData.opacity;
}
const tint = (day, dark) => ({ day: new THREE.Color(day), dark: new THREE.Color(dark) });
const hemiTint = tint('#d6efff', '#7088c8'), sunTint = tint('#fff0d0', '#9fb4ff');
const fogTint = tint('#cdeeff', '#141d42'), cloudTint = tint('#ffffff', '#4a5580');
const duskColor = new THREE.Color('#ff9a62');
const goldSun = new THREE.Color('#ffb357'), goldAir = new THREE.Color('#ffd3a0');
const mix = THREE.MathUtils.lerp;
// Dapat tugma sa server.js
const CYCLE = 360, DUSK = 150, NIGHT = 210, DAWN = 300;
let skyStart = performance.now(), skyFrozen = null, dayMix = 0; // 0 = umaga, 1 = gabi
const skyTime = () => skyFrozen ?? ((performance.now() - skyStart) / 1000) % CYCLE;
let frozenDay = false;
function setSwitch(button, on) { button.setAttribute('aria-checked', String(!!on)); }
function paintSky() {
  const k = THREE.MathUtils.smoothstep(dayMix, 0, 1);
  const dusk = Math.sin(k * Math.PI) * 0.6; // warm glow halfway through
  const blend = (target, t) => target.copy(t.day).lerp(t.dark, k);
  blend(hemi.color, hemiTint); hemi.intensity = mix(1.7, 0.55, k);
  blend(sun.color, sunTint).lerp(duskColor, dusk); sun.intensity = mix(2.1, 0.5, k);
  blend(scene.fog.color, fogTint).lerp(duskColor, dusk);
  blend(cloudPaint.color, cloudTint).lerp(duskColor, dusk * 0.7);
  sky.material.uniforms.low.value.set(mix(0.804, 0.08, k), mix(0.933, 0.11, k), mix(1, 0.26, k))
    .lerp(new THREE.Vector3(1, 0.55, 0.32), dusk);
  sky.material.uniforms.high.value.set(mix(0.22, 0.01, k), mix(0.56, 0.02, k), mix(0.93, 0.08, k));
  // Mainit na kulay sa umaga at hapon
  const now = skyTime(), ramp = (a, b) => THREE.MathUtils.clamp((now - a) / (b - a), 0, 1);
  const gold = Math.max(ramp(100, 130) * (1 - ramp(150, 180)), 0.5 * (now > 180 ? ramp(340, 360) : 1 - ramp(20, 50)));
  sun.color.lerp(goldSun, gold * 0.8);
  scene.fog.color.lerp(goldAir, gold * 0.5);
  sky.material.uniforms.low.value.lerp(new THREE.Vector3(1, 0.74, 0.45), gold * 0.65);
  stars.material.transparent = true; stars.material.opacity = k; stars.visible = k > 0.01;
  for (const l of lamps) { l.intensity = 25 * k; l.visible = k > 0; }
  for (const h of halos) { h.material.opacity = k; h.visible = k > 0.01; }
  swarm.material.opacity = k; swarm.visible = k > 0.01;
  // Dahan-dahang tumatawid ang araw at buwan sa langit
  const t = skyTime();
  const sunPath = ((t - DAWN + CYCLE) % CYCLE) / (NIGHT - DAWN + CYCLE);
  const moonPath = ((t - DUSK + CYCLE) % CYCLE) / (CYCLE - DUSK + 60);
  placeBody(sunBody, mix(-1.3, 1.6, sunPath), 1 - THREE.MathUtils.smoothstep(k, 0.4, 0.75));
  sunBody.meshes[0].rotation.z = performance.now() / 9000; // mabagal na ikot ng sinag
  placeBody(moonBody, mix(-1.3, 1.6, moonPath), THREE.MathUtils.smoothstep(k, 0.25, 0.6));
  const u = sky.material.uniforms;
  u.dark.value = k; u.warm.value = Math.max(dusk / 0.6, gold);
  u.sunDir.value.copy(sunBody.g.position).normalize(); u.moonDir.value.copy(moonBody.g.position).normalize();
  u.sunOn.value = 1 - THREE.MathUtils.smoothstep(k, 0.4, 0.75); u.moonOn.value = THREE.MathUtils.smoothstep(k, 0.25, 0.6);
  brightStars.visible = u.med.value > 0.5 && k > 0.01;
  brightStars.material.opacity = k * (0.85 + 0.15 * Math.sin(performance.now() / 600));
}
function stepSky() {
  const t = skyTime();
  dayMix = t < DUSK ? 0 : t < NIGHT ? (t - DUSK) / (NIGHT - DUSK) : t < DAWN ? 1 : 1 - (t - DAWN) / (CYCLE - DAWN);
  const dark = dayMix > 0.5;
  if (dark !== night) {
    night = dark; nightTime = 0;
  }
  paintSky();
}
function setSky(at, frozen) {
  skyStart = performance.now() - at * 1000; skyFrozen = frozen ? at : null;
  frozenDay = frozen && !(at >= DUSK && at < DAWN);
  stepSky();
}
paintSky();
// Camera: pag naka-on, nakapirmi ang tanaw at may sariling menu (sa sariling screen lang lahat)
// Specter = lumilipad ang camera, Freeze = nakahinto ang lahat, Hide UI = tago ang mga button
let camLock = null, jumpHeld = false; // camLock = nakahinto ang camera
// Specter button sa itaas, para sa lahat ng player
const specterQuick = document.createElement('button');
specterQuick.id = 'specterQuick'; specterQuick.type = 'button'; specterQuick.textContent = '👻'; specterQuick.hidden = true;
specterQuick.setAttribute('aria-label', 'Specter camera');
// Lalabas sa ilalim ng Specter: nakapirmi ang cam, character mo ang gumagalaw
const specterHold = document.createElement('button');
specterHold.id = 'specterHold'; specterHold.type = 'button'; specterHold.textContent = '📌'; specterHold.hidden = true;
specterHold.setAttribute('aria-label', 'Ipirmi ang camera at igalaw ang character');
function syncCam() {
  specterQuick.setAttribute('aria-pressed', String(!!camLock?.specter));
  specterHold.hidden = !camLock?.specter;
  specterHold.setAttribute('aria-pressed', String(!!camLock?.hold));
}
const setCamLock = on => {
  if (on) camLock = { pos: camera.position.clone(), quat: camera.quaternion.clone(), yaw, pitch, home: [yaw, pitch], specter: false, freeze: false };
  else if (camLock) { [yaw, pitch] = camLock.home; camLock = null; }
  syncCam();
};
// Iisang lapat ng nakapirmi o lumilipad na camera
function aimCamLock() {
  camera.position.copy(camLock.pos);
  camera.quaternion.copy(camLock.quat);
}
// Specter: joystick = abante/atras/gilid, talon = taas, yuko = baba, hila sa screen = tingin
function flySpecter(input, dt) {
  const c = camLock, v = (running ? 16 : 8) * dt;
  const up = (jumpHeld || keys.Space ? 1 : 0) - (duckHeld || padDuck || keys.KeyC ? 1 : 0);
  c.yaw = yaw; c.pitch = pitch;
  c.pos.x = THREE.MathUtils.clamp(c.pos.x + (input.x * Math.cos(yaw) + input.z * Math.sin(yaw)) * v, -60, 60);
  c.pos.z = THREE.MathUtils.clamp(c.pos.z + (input.z * Math.cos(yaw) - input.x * Math.sin(yaw)) * v, -60, 60);
  c.pos.y = THREE.MathUtils.clamp(c.pos.y + up * v, 0.3, 50);
  aimCamLock();
  camera.lookAt(c.pos.x - Math.sin(yaw) * Math.cos(pitch), c.pos.y - Math.sin(pitch), c.pos.z - Math.cos(yaw) * Math.cos(pitch));
  c.quat.copy(camera.quaternion);
  input.x = input.z = 0; jumpPressed = duckTap = false;
}
// Pag pinatay ang Specter/Freeze at wala nang naka-on sa dalawa, patayin din ang Stop camera
const releaseCam = () => { if (camLock && !camLock.specter && !camLock.freeze) setCamLock(false); else syncCam(); };
function toggleSpecter() {
  if (!camLock) setCamLock(true); // kailangang nakahinto muna ang camera
  camLock.specter = !camLock.specter;
  camLock.hold = false; // laging naka-off pag binuksan o pinatay ang Specter
  if (camLock.specter) { // magsimula sa mismong tinitingnan ngayon
    const d = camera.getWorldDirection(new THREE.Vector3());
    yaw = camLock.yaw = Math.atan2(-d.x, -d.z);
    pitch = camLock.pitch = Math.asin(THREE.MathUtils.clamp(-d.y, -1, 1));
  }
  releaseCam();
}
const bounce = (el, turn) => el.animate([{ scale: 1 }, { scale: 0.8, rotate: `${turn / 2}deg` }, { scale: 1.12 }, { scale: 1, rotate: `${turn}deg` }], { duration: 400, easing: 'ease-out' });
tap(specterQuick, () => {
  bounce(specterQuick, 0); toggleSpecter();
  if (camLock?.specter) toast('👻 Joystick = lipad, ⬆️ taas, ⬇️ baba, hila sa screen = tingin');
});
tap(specterHold, () => {
  if (!camLock?.specter) return;
  bounce(specterHold, 0); camLock.hold = !camLock.hold; syncCam();
  toast(camLock.hold ? '📌 Nakapirmi ang cam, character mo na ang gumagalaw' : '👻 Camera na ulit ang gumagalaw');
});
const flying = () => camLock?.specter && !camLock.hold;
$('jump').addEventListener('pointerdown', e => { jumpHeld = true; $('jump').setPointerCapture(e.pointerId); });
for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) $('jump').addEventListener(t, () => jumpHeld = false);
addEventListener('blur', () => jumpHeld = false);
// Debug: TV off = itim lang ang screen dito sa device, tuloy ang tunog
let tvDark = false;
// Low grass (walang tufts at bulaklak) sa Low at Medium graphics
for (const m of plants) m.visible = false;
grass.anisotropy = 1;
grass.needsUpdate = true;
setAk(true);
// Debug: X-ray = lumalabo ang mga pader, puno at gamit para makita ang mga player sa likod. Dito lang sa device mo.
let heat = false, aiTest = false, aiTimer = 0;
// Triangle view = wireframe na may kulay ayon sa bigat. Isa lang sa dalawa ang puwedeng naka-ON.
function setHeat(on) {
  heat = on;
  refreshView();
}
// Debug: on/off ng Tree, Picnic, Pool, House. Dito lang sa device mo; naka-ON ulit pag reload.
let poolCover = null; // damong takip sa butas pag naka-OFF ang pool
function coverPool(on) {
  if (!on) {
    if (poolCover) { scene.remove(poolCover.mesh); blocks.splice(blocks.indexOf(poolCover), 1); }
    return;
  }
  if (!poolCover) {
    const map = grass.clone(); map.repeat.set(10 / GRASS_TILE, 8 / GRASS_TILE); map.needsUpdate = true;
    map.offset.set((-17 - 5) / GRASS_TILE, -(11 + 4) / GRASS_TILE);
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(10, 1, 8), [soil, soil, new THREE.MeshLambertMaterial({ map }), soil, soil, soil]);
    mesh.position.set(-17, -0.5, 11); mesh.receiveShadow = true;
    poolCover = { mesh, w: 10, d: 8 };
  }
  scene.add(poolCover.mesh); blocks.push(poolCover);
  if (pos.x > -22 && pos.x < -12 && pos.z > 7 && pos.z < 15 && pos.y < 0) pos.y = 0; // iahon
}
// Naka-OFF = tinatanggal talaga sa scene (hindi lang itinatago) at binubura sa GPU. Naka-sync sa lahat.
function freeGpu(root) {
  root.traverse(o => {
    o.geometry?.dispose();
    for (const m of [o.material, o.userData.solid].flat()) if (m) { m.map?.dispose(); m.dispose(); }
    if (o.isInstancedMesh) o.dispose();
  });
}
function setZone(key, on) {
  if (on !== zoneOff.has(key)) return; // ganito na
  if (on) { zoneOff.delete(key); scene.add(zones[key]); }
  else { zoneOff.add(key); scene.remove(zones[key]); freeGpu(zones[key]); }
  for (const s of zoneSolids[key]) if (on) offSolids.delete(s); else offSolids.add(s);
  if (key === 'pool') coverPool(!on);
  if (key === 'house') glowGeo.setIndex(on ? null : bulbs.flatMap((b, i) => b.always ? [i] : [])); // pati ang silaw ng ilaw
}
const zoneKeys = ['tree', 'picnic', 'pool', 'house', 'lamp', 'path'];
let botScore = false;
const stickers = createStickers({ camera, view, scene, bodyOf: id => joined ? (id === myId ? player : others.get(id)?.body) : null,
  ignore: () => [sky, player, ...[...others.values()].map(o => o.body)] }); // hindi ito tumatakip
const customs = createCustomEmotes({ send: m => send(m), tap: (...a) => tap(...a), toast: t => toast(t), stickers });
// Natumba: tumutumba palayo sa bala (pahiga o padapa). Walang pangalan at health bar habang patay.
function deathPose(o) {
  const down = !!o.t.down, tag = o.body.children.find(c => c.userData.playerName);
  if (tag) tag.visible = showNames && !down;
  if (o.hpBar) o.hpBar.visible = !down;
  o.body.rotation.order = 'YXZ';
  if (!down) {
    if (o.downAt) { o.downAt = 0; o.body.rotation.x = 0; o.body.position.set(o.t.x, o.t.y, o.t.z); } // respawn
    return;
  }
  o.downAt ||= performance.now();
  const k = Math.min(1, (performance.now() - o.downAt) / 400), fall = k * k; // bumibilis habang bumabagsak
  o.body.rotation.x = (o.t.front ? 1 : -1) * Math.PI / 2 * fall;
  o.body.position.y = o.t.y + 0.3 * fall;
}
// Health bar sa ulo ng target bot (may hp ang player); iginuguhit lang ulit pag nagbago ang hp
function updateHealthBars() {
  for (const o of others.values()) {
    const hp = o.t.hp;
    if (hp === undefined) {
      if (o.hpBar) { // natapos ang It's time: alisin ang bar at itayo
        o.body.remove(o.hpBar); o.hpBar.material.map.dispose(); o.hpBar.material.dispose(); o.hpBar = null; o.hpShown = undefined;
        deathPose(o);
      }
      continue;
    }
    deathPose(o);
    if (o.hpBar) o.hpBar.position.y = o.pingTag ? 3.55 : 3.12;
    if (hp === o.hpShown) continue;
    o.hpShown = hp;
    if (!o.hpBar) {
      const map = new THREE.CanvasTexture(Object.assign(document.createElement('canvas'), { width: 128, height: 20 }));
      map.colorSpace = THREE.SRGBColorSpace;
      o.hpBar = new THREE.Sprite(new THREE.SpriteMaterial({ map, fog: false }));
      o.hpBar.scale.set(1.4, 0.22, 1); o.hpBar.position.y = 3.12;
      o.body.add(o.hpBar);
    }
    const map = o.hpBar.material.map, c = map.image.getContext('2d');
    c.fillStyle = '#14213d'; c.fillRect(0, 0, 128, 20);
    c.fillStyle = hp > 50 ? '#22c55e' : hp > 25 ? '#eab308' : '#ef4444';
    c.fillRect(3, 3, 122 * Math.max(0, Math.min(100, hp)) / 100, 14);
    map.needsUpdate = true;
  }
}
// ----- Multiplayer -----
const others = new Map();
shopSign();
// Friends button: list the other players and watch one of them
const friendsBtn = document.createElement('button'), friendsList = document.createElement('div');
friendsBtn.id = 'friendsBtn'; friendsBtn.type = 'button'; friendsBtn.textContent = '👥';
friendsBtn.setAttribute('aria-label', 'Friends');
friendsList.id = 'friendsList'; friendsList.hidden = true;
$('corner').prepend(friendsBtn);
const specterWrap = Object.assign(document.createElement('span'), { id: 'specterWrap' });
specterWrap.append(specterQuick, specterHold);
friendsBtn.after(specterWrap);
document.body.append(friendsList);
let watching = null, friendsKey = '';
// "Show ping" sa menu: nasa friends list. "Show ping" sa mod menu: nasa taas ng pangalan.
let pingInList = false, pingTags = false, pingOff = false;
try { pingInList = localStorage.getItem('pingInList') === '1'; pingTags = localStorage.getItem('pingTags') === '1'; } catch {}
const pingColor = ms => ms < 100 ? '#15803d' : ms < 200 ? '#a16207' : '#b91c1c';
function refreshFriends() {
  if (!joined) { friendsList.hidden = true; watching = null; }
  if (watching !== null && !others.has(watching)) watching = null;
  if (friendsList.hidden) { friendsKey = ''; return; }
  const key = JSON.stringify([watching, [...others].map(([id, o]) => [id, o.t.name])]);
  if (key === friendsKey) return labelPings(); // rebuild only when something changed
  friendsKey = key;
  friendsList.textContent = others.size ? 'Mga kasama mo' : 'Wala pang ibang player';
  const row = (text, id) => {
    const b = document.createElement('button');
    b.type = 'button'; b.textContent = text;
    b.addEventListener('click', () => { watching = id; friendsList.hidden = true; });
    if (id !== null) { b.dataset.player = id; b.append(document.createElement('small')); }
    friendsList.append(b);
  };
  for (const [id, o] of others) row(`${id === watching ? '✅' : '👁'} ${o.t.name}`, id);
  if (watching !== null) row('↩ Balik sa akin', null);
  labelPings();
}
// Numero lang ang pinapalitan para hindi nawawala ang button habang pinipindot
function labelPings() {
  for (const b of friendsList.querySelectorAll('[data-player]')) {
    const ms = others.get(Number(b.dataset.player))?.t.ping, small = b.lastElementChild;
    const text = pingInList && !pingOff ? `  📶 ${ms ?? '--'} ms` : '';
    if (small.textContent !== text) small.textContent = text;
    small.style.color = ms === undefined ? '#6b7280' : pingColor(ms);
  }
}
function updatePingTags() {
  const on = pingTags && !pingOff && myName.toLowerCase() === 'marvin';
  for (const o of others.values()) {
    const ms = on || (o.t.id === -1000 && !pingOff) ? o.t.ping : undefined; // laging kita ang kay TaNga
    if (ms === o.pingShown) continue;
    if (o.pingTag) { o.body.remove(o.pingTag); o.pingTag.material.map.dispose(); o.pingTag.material.dispose(); o.pingTag = null; }
    o.pingShown = ms;
    if (ms === undefined) continue;
    o.pingTag = nameTag(`📶 ${ms} ms`, pingColor(ms));
    o.pingTag.scale.multiplyScalar(0.75); o.pingTag.position.y = 3.2;
    o.body.add(o.pingTag);
  }
}
tap(friendsBtn, () => { friendsList.hidden = !friendsList.hidden; });
function shopSign() {
  const tag = nameTag('🦜 PARROT ₱0', '#c0453b');
  tag.position.set(SHOP.x, 3.6, SHOP.z);
  scene.add(tag);
}
function nameTag(text, color = '#14213d') {
  const c = document.createElement('canvas'); c.width = 256; c.height = 64;
  const g = c.getContext('2d');
  g.fillStyle = color; g.beginPath(); g.roundRect?.(3, 3, 250, 58, 29); g.roundRect || g.rect(3, 3, 250, 58); g.fill();
  g.strokeStyle = '#ffffff'; g.lineWidth = 5; g.stroke();
  g.fillStyle = color === '#fdd835' ? '#14213d' : '#fff'; g.font = 'bold 30px sans-serif'; g.textAlign = 'center';
  g.fillText(text, 128, 43, 220);
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map, fog: false }));
  s.scale.set(2, 0.5, 1); s.position.y = 2.7;
  return s;
}
// Chat sa taas ng ulo, parang Roblox
function chatBubble(id, text) {
  const body = id === myId ? player : others.get(id)?.body;
  if (!body) return;
  dropBubble(body);
  const c = document.createElement('canvas'), g = c.getContext('2d'), font = 'bold 30px sans-serif';
  g.font = font;
  const lines = [''];
  for (const word of text.split(' ')) {
    const last = lines.length - 1, joined = lines[last] ? `${lines[last]} ${word}` : word;
    if (g.measureText(joined).width <= 360) { lines[last] = joined; continue; }
    if (lines[last]) lines.push('');
    for (const letter of word) { // mahabang salita: hinahati
      if (g.measureText(lines.at(-1) + letter).width > 360) lines.push('');
      lines[lines.length - 1] += letter;
    }
  }
  c.width = Math.ceil(Math.max(...lines.map(l => g.measureText(l).width))) + 44;
  c.height = lines.length * 36 + 40;
  g.fillStyle = '#fff';
  g.beginPath(); g.roundRect?.(0, 0, c.width, c.height - 14, 22); g.roundRect || g.rect(0, 0, c.width, c.height - 14);
  g.moveTo(c.width / 2 - 12, c.height - 15); g.lineTo(c.width / 2, c.height); g.lineTo(c.width / 2 + 12, c.height - 15); g.fill();
  g.fillStyle = '#14213d'; g.font = font; g.textAlign = 'center';
  lines.forEach((line, i) => g.fillText(line, c.width / 2, 42 + i * 36));
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map, fog: false }));
  s.center.set(0.5, 0); s.scale.set(c.width / 140, c.height / 140, 1);
  s.userData.until = performance.now() + 6000;
  body.userData.chat = s; body.add(s);
}
function dropBubble(body) {
  const s = body.userData.chat;
  if (!s) return;
  body.remove(s); s.material.map.dispose(); s.material.dispose(); body.userData.chat = null;
}
// Umaakyat ang chat at emote pag may ping o emote sa ilalim, para walang patong
function stackBubble(body, a, hasPing) {
  const up = hasPing ? 0.45 : 0, face = a.bubble?.userData.face;
  if (a.bubble) a.bubble.position.y = (face ? 3.65 : 3.3) + up;
  const s = body.userData.chat;
  if (!s) return;
  if (performance.now() > s.userData.until) return dropBubble(body);
  s.position.y = a.bubble ? (face ? 4.45 : 3.6) + up : hasPing ? 3.45 : 3;
}
// Low-res sa malayo at Bawas-lag: naka-on sa Low graphics, naka-off sa Medium (tingnan ang applyGraphics)
// Binabawasan din ng low-res ang anisotropic filtering (mabigat sa phone)
let farTex = false, lite = false;
function applyFarTex() {
  farLow.value = farTex ? 1 : 0;
  scene.traverse(o => {
    if (o.userData.sharp || o.isSprite) return;
    for (const m of [o.material].flat()) {
      const t = m?.map;
      if (!t) continue;
      t.userData.aniso ??= t.anisotropy;
      const want = farTex ? 1 : t.userData.aniso;
      if (t.anisotropy !== want) { t.anisotropy = want; t.needsUpdate = true; }
    }
  });
}

// ----- Low graphics: simpleng model ng picnic (ang detalyado ay sa Medium) -----

const picnicHD = new THREE.Group(), picnicLow = new THREE.Group(), basketLow = new THREE.Group();
for (const o of [...picnicParts]) if (o !== basketModel && !o.isSprite) picnicHD.add(o); // ang usok ay naiiwan
const basketHD = [...basketModel.children];
{
  const block = (w, h, d, color, x, y, z, parent = picnicLow) => box(w, h, d, color, x, y, z, parent);
  const rug = new THREE.Mesh(new THREE.PlaneGeometry(6.9, 5.4).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ map: gingham }));
  rug.position.set(-7.3, 0.062, 9.8); rug.receiveShadow = true; picnicLow.add(rug);
  // mesa, cake, pizza, pitsel
  block(2.7, 0.1, 1.6, '#c8864a', -7.3, 0.5, 9.8);
  for (const k of [-1, 1]) for (const n of [-1, 1]) block(0.12, 0.42, 0.12, '#8a5a3b', -7.3 + k * 1.15, 0.25, 9.8 + n * 0.6);
  block(0.6, 0.35, 0.6, '#f48fb1', -8.05, 0.73, 9.8); block(0.62, 0.08, 0.62, '#fffdf7', -8.05, 0.94, 9.8);
  block(0.85, 0.07, 0.85, '#e0a355', -7.1, 0.59, 9.8); block(0.7, 0.03, 0.7, '#ffd54f', -7.1, 0.64, 9.8);
  block(0.34, 0.55, 0.34, '#ffa000', -6.3, 0.83, 9.6);
  // plato na may sandwich, pakwan, at ubas
  for (const [x, z] of [[-9.1, 11], [-5.6, 11], [-5.5, 8.7]]) { block(0.8, 0.05, 0.8, '#ffffff', x, 0.11, z); block(0.45, 0.2, 0.35, '#e8b86d', x, 0.23, z); }
  block(1.8, 0.05, 0.8, '#a86c3a', -7.35, 0.1, 11.75);
  for (let k = 0; k < 3; k++) { block(0.45, 0.22, 0.16, '#ef3e4a', -7.9 + k * 0.55, 0.28, 11.75); block(0.47, 0.07, 0.18, '#2e7d32', -7.9 + k * 0.55, 0.16, 11.75); }
  block(0.45, 0.2, 0.45, '#7e57c2', -5.6, 0.19, 9.35);
  // unan
  for (const [x, z, c, turn] of [[-10.1, 10, '#42a5f5', 0.2], [-7.4, 7.7, '#ffca28', -0.15], [-4.6, 9.9, '#ab47bc', -0.25]])
    block(0.9, 0.24, 1.1, c, x, 0.2, z).rotation.y = turn;
  // payong
  block(0.14, 3.5, 0.14, '#a86c3a', -10.2, 1.75, 12);
  const stripes = canvasTexture(8, 1, g => { for (let k = 0; k < 8; k++) { g.fillStyle = k % 2 ? '#fffaf0' : '#e53935'; g.fillRect(k, 0, 1, 1); } });
  stripes.magFilter = stripes.minFilter = THREE.NearestFilter; stripes.generateMipmaps = false;
  const top = new THREE.Mesh(new THREE.ConeGeometry(2, 0.75, 8), new THREE.MeshLambertMaterial({ map: stripes, side: THREE.DoubleSide }));
  top.position.set(-10.2, 3.45, 12); top.castShadow = true; picnicLow.add(top);
  // ihawan
  for (const x of [-0.75, 0.75]) block(0.12, 0.8, 0.8, '#263238', GX + x, 0.4, GZ);
  block(1.8, 0.4, 1, '#c62828', GX, 0.95, GZ);
  block(1.6, 0.04, 0.82, '#ff5722', GX, 1.17, GZ);
  for (let i = 0; i < 4; i++) block(0.2, 0.12, 0.7, '#8e3514', GX - 0.54 + i * 0.36, 1.23, GZ);
  block(1.8, 0.7, 0.1, '#b71c1c', GX, 1.5, GZ - 0.55);
  for (const k of [-1, 1]) block(0.42, 0.08, 0.8, '#b98a58', GX + k * 1.1, 1.02, GZ);
  // basket (nasa loob ng basketModel para nabubuhat pa rin)
  block(1.2, 0.5, 1.2, '#c98d4b', 0, 0.28, 0, basketLow);
  block(1.3, 0.08, 1.3, '#a86f3c', 0, 0.55, 0, basketLow);
  for (const k of [-1, 1]) block(0.1, 0.55, 0.1, '#8a5a3b', k * 0.6, 0.85, 0, basketLow);
  block(1.3, 0.1, 0.1, '#8a5a3b', 0, 1.15, 0, basketLow);
}
basketModel.add(basketLow);
zones.picnic.add(picnicHD, picnicLow, basketModel);

// Graphics: low (default) o medium; high ay coming soon
let graphics = 'low';
try { if (localStorage.getItem('graphics') === 'medium') graphics = 'medium'; } catch {}
const gfxButtons = document.querySelectorAll('[data-gfx]');
let hdReady = false;
function applyGraphics() {
  const wasXray = !!mod?.xray;
  if (wasXray) mod.setXray(false); // ibalik muna bago palitan ang mga texture
  if (aiTest || heat) restoreView();
  if (graphics === 'medium' && !hdReady) { hdReady = true; makeTreeHD(); buildHouseHD(); makeSkyHD(); }
  const med = graphics === 'medium';
  for (const [m, map] of treeSkins) m.map = !med ? map : barkHD;
  for (const [m, low, high] of houseSkins) { m.map = med ? high : low; m.needsUpdate = true; }
  for (const m of lowRoof) m.visible = !med;
  houseHD.visible = doorHD.visible = medLights.visible = med;
  lowLights.visible = !med;
  picnicHD.visible = med;
  picnicLow.visible = basketLow.visible = !med;
  for (const o of basketHD) o.visible = med;
  sky.material.uniforms.med.value = med ? 1 : 0;
  sunBody.meshes[0].material.map = med ? sunRaysHD : sunRays;
  sunBody.meshes[1].material.map = med ? sunFaceHD : sunFace;
  moonBody.meshes[0].material.map = med ? moonFaceHD : moonFace;
  paintSky();
  lite = farTex = !med;
  for (const g of lodList || []) g.dirty = true; // ilapat agad ang bagong dami ng dahon
  applyLite();
  applyFarTex(); // pagkatapos ng HD texture
  for (const b of gfxButtons) b.setAttribute('aria-checked', String(b.dataset.gfx === graphics));
  if (aiTest || heat) refreshView();
  if (wasXray) mod.setXray(true);
}
for (const b of gfxButtons) b.addEventListener('click', () => {
  graphics = b.dataset.gfx;
  try { localStorage.setItem('graphics', graphics); } catch {}
  applyGraphics();
});
applyGraphics();

// Bawas-lag: mas mababang resolution at anino, simpleng puno sa malayo
function applyLite() {
  document.body.classList.toggle('lite', lite);
  renderer.setPixelRatio(lite ? Math.min(devicePixelRatio, 1) : Math.min(devicePixelRatio, matchMedia('(pointer: coarse)').matches ? 1.5 : 2));
  shadowEvery = lite ? 3 : 2; shadowFrame = 0;
  const size = lite ? 512 : 1024;
  if (sun.shadow.mapSize.x !== size) {
    sun.shadow.mapSize.set(size, size);
    sun.shadow.map?.dispose(); sun.shadow.map = null;
  }
}

let showNames = true;
try { showNames = localStorage.getItem('showNames') !== '0'; } catch {}
function playerTag(name, color) {
  const tag = nameTag(name, color);
  tag.userData.playerName = true; tag.visible = showNames;
  return tag;
}
function applyNames() {
  setSwitch($('namesBtn'), showNames);
  scene.traverse(o => { if (o.userData.playerName) o.visible = showNames; });
}
$('namesBtn').addEventListener('click', () => {
  showNames = !showNames;
  try { localStorage.setItem('showNames', showNames ? '1' : '0'); } catch {}
  applyNames();
});
applyNames();
setSwitch($('pingBtn'), pingInList);
$('pingBtn').addEventListener('click', () => {
  pingInList = !pingInList;
  try { localStorage.setItem('pingInList', pingInList ? '1' : '0'); } catch {}
  setSwitch($('pingBtn'), pingInList);
});
// Sariling blocky na mukhang tumatawa, may "HAHA"
function laughFace() {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const g = c.getContext('2d'), fill = (color, x, y, w, h) => { g.fillStyle = color; g.fillRect(x, y, w, h); };
  fill('#4a2f22', 48, 48, 160, 176); fill('#ffcc80', 60, 92, 136, 120);
  g.strokeStyle = '#14213d'; g.lineWidth = 11; g.lineCap = 'square';
  for (const [x, k] of [[92, 1], [164, -1]]) { g.beginPath(); g.moveTo(x - 14 * k, 112); g.lineTo(x + 12 * k, 126); g.lineTo(x - 14 * k, 140); g.stroke(); }
  fill('#14213d', 90, 154, 76, 48); fill('#ffffff', 98, 154, 60, 11); fill('#e5484d', 106, 184, 44, 18);
  g.font = 'bold 46px sans-serif'; g.textAlign = 'center'; g.lineWidth = 9; g.strokeStyle = '#14213d'; g.fillStyle = '#ffd23f';
  g.strokeText('HAHA!', 128, 44); g.fillText('HAHA!', 128, 44);
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map, fog: false }));
  s.userData.face = true;
  return s;
}
function addOther(p) {
  const body = player.clone();
  body.children = body.children.filter(c => !c.isSprite);
  body.children[0].material = shirt.material.clone();
  body.children[0].material.color.set(p.color);
  body.traverse(o => { if (o.userData.shirt) o.material = body.children[0].material; });
  body.add(playerTag(p.name, p.color));
  body.visible = true;
  body.position.set(p.x, p.y, p.z);
  scene.add(body);
  others.set(p.id, { body, t: p, anim: newAnim() });
}
// Walang Node server (hal. InfinityFree): ang server ay tumatakbo sa loob ng browser
// Obby Challenge: switch sa (12, 9), talunan na block pataas
const OBBY_SWITCH = { x: 12, z: 9 };
box(0.7, 1, 0.7, '#475569', OBBY_SWITCH.x, 0.5, OBBY_SWITCH.z);
const obbyKnob = box(0.45, 0.2, 0.45, '#ef4444', OBBY_SWITCH.x, 1.1, OBBY_SWITCH.z);
solids.push([OBBY_SWITCH.x, OBBY_SWITCH.z, 0.35, 0.35]);
const obbySign = nameTag('🧱 OBBY SWITCH');
obbySign.position.set(OBBY_SWITCH.x, 2.8, OBBY_SWITCH.z); scene.add(obbySign);
// x, z, taas ng ibabaw, lapad
const COURSE = [[15, 10, 1], [17.4, 10, 2], [19.8, 10, 3], [22.2, 10, 4], [24.6, 11, 4.5], [25, 13.6, 5.5],
  [25, 16, 6.5, 1], [22.6, 17, 7, 1], [20, 17, 8, 1], [17.6, 17.5, 9, 0.8], [15.6, 19, 9.5, 0.8],
  [15.5, 21.6, 10.5, 0.8], [18, 22.5, 11.5, 0.8], [21, 22.5, 12, 2.4]];
const obbyBlocks = COURSE.map(([x, z, top, w = 1.4], i) => {
  const goal = i === COURSE.length - 1;
  const mesh = box(w, 0.5, w, goal ? '#facc15' : ['#ef4444', '#f97316', '#22c55e', '#3b82f6', '#a855f7'][i % 5], x, top - 0.25, z);
  scene.remove(mesh);
  return { mesh, w, d: w, h: 0.5, goal, level: 1, step: i + 1 };
});
// Balcony sa finish line, may harang at teleport pad pababa
function obbyPart(w, h, d, color, x, y, z, extra) {
  const mesh = box(w, h, d, color, x, y, z);
  scene.remove(mesh);
  const part = { mesh, w, d, h, ...extra };
  obbyBlocks.push(part);
}
const TELE1 = [25.8, 14, 22.5];
obbyPart(5, 0.5, 4, '#b7794b', 24.7, 11.75, 22.5, { goal: true, balcony: true, level: 1, tele: TELE1, spawn: [24.7, 12, 22.5] });
obbyPart(5, 1, 0.2, '#f8fafc', 24.7, 12.5, 20.6); // bukas ang south side: daan papuntang Level 2
obbyPart(0.2, 1, 3.6, '#f8fafc', 27.1, 12.5, 22.5);
obbyPart(1.4, 0.12, 1.4, '#22d3ee', 25.8, 12.06, 22.5, { goal: true, balcony: true, level: 1, tele: TELE1, spawn: [24.7, 12, 22.5] });
// Level 2 at 3: tuloy sa ere mula sa balcony ng naunang level. x, z, taas ng ibabaw
const EXTRA = [
  { level: 2, w: 1.1, colors: ['#38bdf8', '#f472b6'], end: [4.5, 33.5, 20],
    path: [[24.7, 27, 13], [24.7, 30, 14], [23, 32.5, 15], [20.2, 33.5, 16], [17.2, 33.5, 17], [14.2, 32.5, 17.5], [11.2, 33.5, 18.5], [8.2, 33.5, 19.5]] },
  { level: 3, w: 0.8, colors: ['#ef4444', '#7c3aed'], end: [-16, 19.8, 29],
    path: [[0.8, 33.5, 21], [-2.4, 32, 22], [-5.8, 33.5, 23], [-9.2, 32, 24], [-12.6, 33.5, 24.5], [-16, 33, 25.5], [-18, 30, 26.5], [-18, 26.5, 27.5], [-16, 23.5, 28.5]] },
];
const STEPS = [COURSE.length];
for (const { level, w, colors, end: [ex, ez, top], path } of EXTRA) {
  path.forEach(([x, z, y], i) => obbyPart(w, 0.5, w, colors[i % 2], x, y - 0.25, z, { level, step: i + 1 }));
  STEPS.push(path.length + 1);
  const home = { balcony: true, level, step: path.length + 1, goal: true, tele: [ex, top + 2, ez], spawn: [ex, top, ez] };
  obbyPart(4, 0.5, 4, '#facc15', ex, top - 0.25, ez, home);
  obbyPart(1.2, 0.12, 1.2, '#22d3ee', ex, top + 0.06, ez - 1.2, home);
}
let obbyOn = false, obbyWon = false;
// Quest sa gilid ng screen
let obbyBest = [0, 0, 0], obbyDone = 0, checkpoint = null, questOwner = ''; // hindi sine-save: bawat player, simula sa zero
function resetQuest() { obbyBest = [0, 0, 0]; obbyDone = 0; checkpoint = null; obbyWon = false; paintQuest(); }
const quest = document.createElement('aside');
quest.hidden = true;
quest.style.cssText = 'position:fixed;left:12px;top:110px;z-index:3;width:170px;padding:6px 12px;border:0;border-radius:14px;background:#1b2442ee;color:#fff;font:500 11px/1.35 Fredoka,sans-serif;pointer-events:none';
quest.innerHTML = '<b>🎯 Lobby Game</b><span style="display:block"></span>';
document.body.append(quest);
const questList = quest.querySelector('span');
const levelLine = (i) => `${i < obbyDone ? '✅' : i > obbyDone ? '🔒' : '▶'} Level ${i + 1}${i === obbyDone ? `: ${Math.round(obbyBest[i] / STEPS[i] * 100)}%` : ''}`;
function paintQuest() {
  questList.innerHTML = STEPS.map((n, i) => `<span style="display:block;margin-top:3px">${levelLine(i)}</span>` +
    (i === obbyDone ? `<progress max="${n}" value="${obbyBest[i]}" style="display:block;width:100%;height:8px;accent-color:#22c55e"></progress>` : '')).join('');
}
paintQuest();
function paintObby() { obbyKnob.material.color.set(obbyOn ? '#22c55e' : '#ef4444'); }
function setObby(on) {
  if (on === obbyOn) return;
  obbyOn = on; resetQuest();
  for (const b of obbyBlocks) {
    if (on) { scene.add(b.mesh); blocks.push(b); }
    else { scene.remove(b.mesh); blocks.splice(blocks.indexOf(b), 1); }
  }
  paintObby();
}
paintObby();
function teleportDown() {
  checkpoint = null;
  pos.set(OBBY_SWITCH.x + 1.4, 0, OBBY_SWITCH.z); vy = 0; ground = null;
  toast('🌀 Nakababa ka na!');
}
const headBar = nameTag('');
headBar.visible = false; headBar.renderOrder = 22; headBar.material.depthTest = false; scene.add(headBar);
let headText = '';
function paintHeadBar() {
  const near = joined && obbyOn && player.visible && (Math.hypot(pos.x - OBBY_SWITCH.x, pos.z - OBBY_SWITCH.z) < 5 ||
    obbyBlocks.some(b => Math.hypot(pos.x - b.mesh.position.x, pos.z - b.mesh.position.z) < 6 && Math.abs(pos.y - b.mesh.position.y) < 6));
  headBar.visible = near;
  if (!near) return;
  headBar.position.set(pos.x, pos.y + 3.6, pos.z);
  const i = Math.min(obbyDone, STEPS.length - 1), done = obbyDone === STEPS.length, part = done ? 1 : obbyBest[i] / STEPS[i];
  const text = done ? '👑 Tapos lahat!' : `Level ${i + 1}: ${Math.round(part * 100)}%`;
  if (text === headText) return;
  headText = text;
  const map = headBar.material.map, g = map.image.getContext('2d');
  g.clearRect(0, 0, 256, 64);
  g.fillStyle = '#fff'; g.font = 'bold 28px sans-serif'; g.textAlign = 'center';
  g.lineWidth = 6; g.lineJoin = 'round'; g.strokeStyle = '#14213d'; g.strokeText(text, 128, 30, 240); g.fillText(text, 128, 30, 240);
  g.fillStyle = '#475569'; g.fillRect(12, 40, 232, 14);
  g.fillStyle = '#22c55e'; g.fillRect(12, 40, 232 * part, 14);
  map.needsUpdate = true;
}
function updateObby() {
  if (questOwner !== myName) { questOwner = myName; resetQuest(); }
  quest.hidden = !joined || !obbyOn;
  paintHeadBar();
  if (!joined || !obbyOn) { checkpoint = null; return; }
  const i = ground?.level - 1; // NaN kapag hindi obby block
  if (i <= obbyDone) {
    if (ground.spawn) checkpoint = ground.spawn;
    if (ground.step > obbyBest[i]) { obbyBest[i] = ground.step; paintQuest(); }
    if (ground.goal && i === obbyDone) {
      obbyDone++; obbyBest[i] = STEPS[i]; paintQuest();
      toast(obbyDone < STEPS.length ? `🏆 Tapos ang Level ${obbyDone}! Bukas na ang Level ${obbyDone + 1}` : '👑 Natapos mo ang lahat ng Obby level!');
    }
  }
  // Nahulog mula Level 2/3: balik sa huling balcony
  if (checkpoint && pos.y < checkpoint[1] - 4) { pos.set(...checkpoint); vy = 0; ground = null; toast('↩️ Balik sa checkpoint'); }
}

// May server pero walang koneksyon: sa browser muna tatakbo, tapos babalik pag online na
let localSocket = OFFLINE ? (await import('./offline.js')).localSocket : null;
let useLocal = OFFLINE, failures = 0, lastHeard = performance.now();
const serverSocket = () => new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}`);
const makeSocket = () => useLocal ? localSocket() : serverSocket();
function clearOthers() {
  for (const [id, o] of others) if (id > 0 || id === -1000) { scene.remove(o.body); others.delete(id); }
}
function connect() {
  ws = makeSocket();
  ws.onopen = () => {
    msg.hidden = true;
    if (joined || pending) send({ type: 'join', name: myName || pending });
    else note.textContent = kickNote || 'Pumili o mag-type ng pangalan.';
  };
  lastHeard = performance.now();
  ws.onmessage = e => {
    lastHeard = performance.now();
    if (!useLocal) failures = 0;
    const m = JSON.parse(e.data);
    if (m.type === 'pong') {
      if (pingOff) return;
      const ms = Math.round(performance.now() - m.t);
      if (joined) send({ type: 'myping', ms });
      return showPing(ms);
    }
    if (m.type === 'mods') {
      farSound = m.far; volumeSent = 0;
      pingOff = !!m.noPing;
      showPing(null);
      if (pingOff) { for (const o of others.values()) delete o.t.ping; }
      labelPings(); updatePingTags();
      return;
    }
    if (m.type === 'names') return markTaken(m.names);
    if (m.type === 'sticker') return; // lumang sticker slot, wala na
    if (m.type === 'probe') return send({ type: 'probe', t: m.t });
    if (m.type === 'custom') return customs.set(m.item);
    if (m.type === 'customdel') return customs.remove(m.cid);
    if (m.type === 'joined') return enter(m.name);
    if (m.type === 'denied') return denied(m.name);
    if (m.type === 'kicked') return kicked();
    if (m.type === 'modcode') return loadMod(m.path);
    if (m.type === 'event') return toast(m.text);
    if (m.type === 'emote') return joined && playEmote(m.id, m.emote);
    if (m.type === 'botscore') return botScore = m.on;
    if (m.type === 'war') { war = m.on; if (!war) setMyHealth({}); return; }
    if (m.type === 'shot') return joined && foeShot(m);
    if (m.type === 'hurt') return joined && showHurt(m);
    if (m.type === 'hit') return botHit(m.name, m.head, m.dx, m.dz, m.ak);
    if (m.type === 'video') return setVideo(m);
    if (m.type === 'title') return showSong(m.title);
    if (m.type === 'sky') return setSky(m.at, m.frozen);
    if (m.type === 'obby') { setObby(m.on); return; }
    if (m.type === 'relay') {
      const changed = m.token !== relayToken;
      relayToken = m.token;
      if (m.ask) { const key = prompt(m.ask); if (key) send({ type: 'relay', on: true, key }); return; }
      toast(m.text);
      if (changed && videoKey) tv.src = tvSource(videoKey, Math.floor(videoAt || lastStart));
      return;
    }
    if (m.type === 'zones') return zoneKeys.forEach(key => setZone(key, !m.off.includes(key)));
    if (m.type === 'door') return doorForce = m.force;
    if (m.type === 'basket') return basket = m;
    if (m.type === 'planks') return setPlanks(m.list);
    if (m.type === 'plank') {
      const o = others.get(m.by);
      if (o) o.anim.swing = 1; // makita ng iba ang galaw ng kamay
      return addPlank(m.plank);
    }
    if (m.type === 'unplank') return removePlank(m.id);
    if (m.type === 'linked') {
      linknote.textContent = m.ok ? '' : m.text;
      if (m.ok) { link.value = ''; link.blur(); menuOpen = false; toast(m.text); }
      return;
    }
    if (m.type === 'rtc') return onSignal(m.from, m.data);
    if (m.type === 'chat') { if (m.id) chatBubble(m.id, m.text); return addChat(m.name, m.text, m.color); }
    if (m.type !== 'state' || !joined) return;
    const seen = new Set();
    for (const p of m.players) {
      if (p.id === m.you) { myId = p.id; shirt.material.color.set(p.color);
        if (myColor !== p.color) {
          myColor = p.color;
          if (myTag) player.remove(myTag);
          player.add(myTag = playerTag(myName, myColor));
        }
        setMyHealth(p);
        continue; }
      seen.add(p.id);
      // The newer player starts the voice connection, so only one side calls
      if (m.you > p.id && !p.bot && !peers.has(p.id)) callPeer(p.id);
      if (others.has(p.id)) others.get(p.id).t = p; else addOther(p);
    }
    for (const id of peers.keys()) if (!seen.has(id)) dropPeer(id);
    for (const [id, o] of others) if ((id > 0 || id === -1000) && !seen.has(id)) { scene.remove(o.body); others.delete(id); }
    updatePingTags();
  };
  ws.onclose = async () => {
    if (!OFFLINE && (++failures >= 2 || !navigator.onLine)) {
      try {
        localSocket ??= (await import('./offline.js')).localSocket;
        useLocal = true; clearOthers(); dropPeers(); showPing(null);
        return connect();
      } catch {} // hindi pa naka-cache ang offline.js
    }
    showPing(null); dropPeers(); msg.textContent = 'Nawala ang koneksyon. Kumokonekta ulit...'; msg.hidden = false; setTimeout(connect, 2000); };
}
const NAMES = ['Marvin', 'Jaymart', 'Lhyra', 'Aubrey', 'Trixie', 'Andrea', 'Alfred', 'Ernie', 'Paul', 'Khiester'];
const login = $('login'), chat = $('chat'), say = $('say'), own = $('own'), note = $('note'),
  toggle = $('toggle'), dot = $('dot'), bar = $('bar'), mic = $('mic'), speaker = $('speaker');
const post = m => { if (ws?.readyState === 1) ws.send(JSON.stringify(m)); };
let emotedAt = 0;
const send = m => {
  if (m.type === 'emote') { // sa sarili: play agad, tapos ipaalam sa server (para sa iba)
    if (!joined || performance.now() - emotedAt < 1050) return;
    emotedAt = performance.now();
    playEmote(myId, m.emote);
    return post(m);
  }
  // Si BaLiw at ang "friend on": dito sa browser muna pinapagalaw (tingnan ang bots.js)
  const local = m.type === 'friend' || (m.type === 'mod' && m.key === 'bot');
  if (!local) return post(m);
  if (!joined || myName.toLowerCase() !== 'marvin') return;
  mod?.local(m);
};
// Ping indicator sa taas-kaliwa
const pingLabel = document.createElement('span'), hudText = document.createElement('span');
const fpsLabel = document.createElement('span');
hudText.style.marginRight = pingLabel.style.marginRight = '10px';
hud.replaceChildren(hudText, pingLabel, fpsLabel);
let showFps = true, frames = 0, fpsFrom = performance.now();
try { showFps = localStorage.getItem('showFps') !== '0'; } catch {}
fpsLabel.hidden = !showFps;
fpsLabel.textContent = '-- FPS';
setSwitch($('fpsBtn'), showFps);
$('fpsBtn').addEventListener('click', () => {
  showFps = !showFps; fpsLabel.hidden = !showFps; setSwitch($('fpsBtn'), showFps);
  try { localStorage.setItem('showFps', showFps ? '1' : '0'); } catch {}
});
function countFrame(now) {
  frames++;
  if (now - fpsFrom < 500) return;
  fpsLabel.textContent = `${Math.round(frames * 1000 / (now - fpsFrom))} FPS`;
  frames = 0; fpsFrom = now;
}
const isOffline = () => !navigator.onLine || (!OFFLINE && useLocal);
function showPing(ms) {
  const off = isOffline();
  pingLabel.hidden = pingOff && !off; // kita pa rin ang Offline kahit naka-off ang ping
  if (off) {
    pingLabel.textContent = '📴 Offline';
    pingLabel.style.color = '#fb923c';
    return;
  }
  pingLabel.textContent = `📶 ${ms ?? '--'} ms`;
  pingLabel.style.color = ms === null ? '#9ca3af' : ms < 100 ? '#4ade80' : ms < 200 ? '#facc15' : '#f87171';
}
showPing(null);
setInterval(() => pingOff || send({ type: 'ping', t: performance.now() }), 2000);
addEventListener('offline', () => showPing(null));
addEventListener('online', () => showPing(null));
// Naputol ang internet pero hindi pa nagsasara ang socket
setInterval(() => {
  if (useLocal || navigator.onLine || !ws?.onclose || performance.now() - lastHeard < 6000) return;
  const lost = ws.onclose;
  ws.onmessage = ws.onclose = null; ws.close(); lost();
}, 2000);
// Habang offline sa server version: subukang bumalik sa server
setInterval(() => {
  if (OFFLINE || !useLocal || !navigator.onLine) return;
  const test = serverSocket();
  const timer = setTimeout(() => test.close(), 4000);
  test.onopen = () => {
    clearTimeout(timer); test.close();
    if (!useLocal) return;
    post({ type: 'leave' });
    ws.onmessage = ws.onclose = null;
    useLocal = false; failures = 0; clearOthers(); dropPeers(); showPing(null); connect();
  };
}, 5000);
if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => {});
const isTaken = name => taken.includes(name.toLowerCase());
let kickNote = ''; // para hindi agad mapalitan ang paliwanag sa login
function kicked() {
  if (joined) backToLobby();
  pending = ''; own.value = '';
  note.textContent = kickNote = '🚫 Na-kick ka: bawal gamitin ang Mod Menu.';
  replay(login, 'shake');
  ws.onmessage = ws.onclose = null; ws.close?.(); connect(); // bagong koneksyon para makapasok ulit nang maayos
}
function replay(el, cls) { el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); }
function ask(name) {
  name = name.replace(/\s+/g, ' ').trim();
  if (joined || pending) return;
  if (!name) { note.textContent = 'Mag-type muna ng pangalan.'; return replay(login, 'shake'); }
  if (isTaken(name)) return denied(name);
  if (ws?.readyState !== 1) { note.textContent = 'Kumokonekta pa, sandali lang.'; return; }
  kickNote = '';
  pending = name; note.textContent = 'Pumapasok...';
  if (!document.fullscreenElement) root.requestFullscreen?.()?.catch(() => {});
  send({ type: 'join', name });
}
function enter(name) {
  myName = name; pending = '';
  if (joined) return;
  loadBag(name);
  joined = true;
  restart();
  login.classList.add('leaving');
  setTimeout(() => { if (joined) login.hidden = true; }, 300);
  bar.hidden = false;
  document.body.classList.remove('lobby');
  own.blur();
  toast(`Welcome, ${name}!`);
}
// ----- Gamit ng bawat pangalan: hiwalay, hindi nadadala sa ibang pangalan -----
const bags = new Map(); // pangalan (maliit na titik) -> gamit; ang parrot ay naka-save din sa browser
try { // naitabi bago nag-refresh para burahin ang Mod Menu
  for (const [name, bag] of JSON.parse(sessionStorage.getItem('bags')) || []) bags.set(name, bag);
  sessionStorage.removeItem('bags');
} catch {}
const parrotKey = name => `parrot:${name.toLowerCase()}`;
function emptyBag() {
  gotGun = gotAk = haveGun = gunOn = scoped = trigger = haveKnife = knifeOn = false;
  swapWeapon(false);
  ammo = MAG; spareAmmo = 30; reloading = gunDraw = gunDown = knifeDraw = stabT = 0;
  haveCable = cableOn = myParrot = false;
}
function saveBag() {
  if (!joined) return;
  swapWeapon(false); // para laging pareho ang puwesto ng bala ng bawat baril
  bags.set(myName.toLowerCase(), { gotGun, gotAk, haveKnife, haveCable, ammo, spareAmmo });
}
function loadBag(name) {
  emptyBag();
  const bag = bags.get(name.toLowerCase());
  if (bag) ({ gotGun, gotAk, haveKnife, haveCable, ammo, spareAmmo } = bag);
  if (!akMode) gotAk = false; // naka-off ang AK sa Debug
  haveGun = gotGun || gotAk;
  if (!gotGun && gotAk) swapWeapon(true);
  if (!gunTableOn) emptyBag(); // naka-off ang Gun Table sa Debug
  try {
    const old = localStorage.getItem('parrot'); // dating iisang parrot: mapupunta kay Marvin
    if (old !== null && name.toLowerCase() === 'marvin') { localStorage.setItem(parrotKey(name), old); localStorage.removeItem('parrot'); }
    myParrot = localStorage.getItem(parrotKey(name)) === '1';
  } catch {}
}
function backToLobby() {
  saveBag(); emptyBag();
  setCamLock(false);
  setMyHealth({}); // balik lobby: alisin ang health bar at countdown
  plankOn = false; seat = null; buildBar.hidden = removeBtn.hidden = true; ghost.visible = false; pickPlank(null); act.hidden = true; hotbar.hidden = true; dropBtn.hidden = true;
  joined = false; haveCable = cableOn = false; myName = ''; pending = ''; myColor = ''; myTag = null;
  player.remove(...player.children.filter(c => c.isSprite));
  Object.assign(myAnim, newAnim());
  for (const o of others.values()) scene.remove(o.body);
  mod?.reset();
  others.clear();
  dropPeers();
  setVideo({ playing: false });
  endStick();
  if (micTrack) { micTrack.stop(); setMic(null); }
  setChat(false); bar.hidden = true;
  $('peek').textContent = $('log').textContent = '';
  unread = 0; dot.hidden = true;
  login.hidden = false; login.classList.remove('leaving');
  document.body.classList.add('lobby');
  if (modLoading) wipeMod();
}
// Hindi kayang burahin ng browser ang code na na-load na, kaya refresh: malinis ulit na parang ibang player
function wipeMod() {
  try { sessionStorage.setItem('bags', JSON.stringify([...bags])); } catch {}
  location.reload();
}
function denied(name) {
  pending = '';
  if (joined) backToLobby();
  note.textContent = `May gumagamit na ng "${name}". Pumili ng iba.`;
  replay(login, 'shake');
}
login.addEventListener('animationend', e => { if (e.target === login) login.classList.remove('shake'); });
login.addEventListener('submit', e => { e.preventDefault(); ask(own.value); });
const buttons = NAMES.map((name, i) => {
  const button = document.createElement('button');
  button.type = 'button'; button.textContent = name;
  button.style.animationDelay = `${i * 50}ms`;
  button.addEventListener('click', () => ask(name));
  $('names').append(button);
  return button;
});
function markTaken(names) {
  taken = names.map(n => n.toLowerCase());
  for (const b of buttons) {
    b.disabled = isTaken(b.textContent);
    b.classList.toggle('taken', b.disabled);
  }
  if (joined || pending || kickNote) return;
  const custom = names.filter(n => !NAMES.some(x => x.toLowerCase() === n.toLowerCase()));
  note.textContent = custom.length ? `Kinuha na rin: ${custom.join(', ')}` : 'Pumili o mag-type ng pangalan.';
}

function toast(text) {
  const line = document.createElement('li');
  line.textContent = text;
  $('toasts').append(line);
  while ($('toasts').children.length > 3) $('toasts').firstChild.remove();
  setTimeout(() => line.remove(), 3000);
}
function setChat(open) {
  chat.classList.toggle('open', open);
  toggle.setAttribute('aria-expanded', open);
  if (open) { unread = 0; dot.hidden = true; $('peek').textContent = ''; $('log').scrollTop = $('log').scrollHeight; }
  else say.blur();
}
const chatOpen = () => chat.classList.contains('open');
toggle.addEventListener('click', () => { toggle.blur(); setChat(!chatOpen()); });
function addChat(name, text, color) {
  const line = document.createElement('li');
  const who = document.createElement('b');
  who.textContent = `${name}: `;
  who.style.color = color === '#fdd835' ? '#8a6d00' : color;
  line.append(who, text);
  $('log').append(line);
  while ($('log').children.length > 30) $('log').firstChild.remove();
  $('log').scrollTop = $('log').scrollHeight;
  if (!chatOpen() && name !== myName) {
    dot.textContent = ++unread > 9 ? '9+' : unread;
    dot.hidden = false;
    const bubble = document.createElement('li');
    bubble.append(...line.cloneNode(true).childNodes);
    bubble.addEventListener('click', () => setChat(true));
    $('peek').append(bubble);
    while ($('peek').children.length > 3) $('peek').firstChild.remove();
    setTimeout(() => bubble.remove(), 5000);
  }
}
chat.addEventListener('submit', e => {
  e.preventDefault();
  const text = say.value.trim();
  if (text && ws?.readyState === 1) { send({ type: 'chat', text }); say.value = ''; }
});
say.addEventListener('focus', () => { for (const k in keys) keys[k] = false; });
addEventListener('keydown', e => {
  if (!joined) return;
  if (e.code === 'Escape') setChat(false);
  else if (e.code === 'Enter' && e.target === document.body) { e.preventDefault(); setChat(true); say.focus(); }
});
// ----- Voice chat (WebRTC) -----
const peers = new Map();
let micTrack = null, micBusy = false, speakerOn = true;
function makePeer(id) {
  dropPeer(id);
  const pc = new RTCPeerConnection({ iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] });
  const audio = new Audio();
  audio.autoplay = true; applyVoice(audio);
  pc.onicecandidate = e => { if (e.candidate) send({ type: 'rtc', to: id, data: { candidate: e.candidate } }); };
  pc.ontrack = e => { audio.srcObject = new MediaStream([e.track]); audio.play().catch(() => {}); };
  peers.set(id, { pc, audio, sender: null });
  return peers.get(id);
}
function dropPeer(id) {
  const peer = peers.get(id);
  if (!peer) return;
  peer.pc.close(); peer.audio.srcObject = null; peers.delete(id);
}
function dropPeers() { for (const id of [...peers.keys()]) dropPeer(id); }
async function callPeer(id) {
  if (!window.RTCPeerConnection) return;
  const peer = makePeer(id);
  try {
    peer.sender = peer.pc.addTransceiver('audio', { direction: 'sendrecv' }).sender;
    await peer.sender.replaceTrack(micTrack);
    await peer.pc.setLocalDescription(await peer.pc.createOffer());
    send({ type: 'rtc', to: id, data: { sdp: peer.pc.localDescription } });
  } catch (e) { console.warn('voice', e); }
}
async function onSignal(id, data) {
  if (!joined || !window.RTCPeerConnection) return;
  try {
    if (data.sdp?.type === 'offer') {
      const peer = makePeer(id);
      await peer.pc.setRemoteDescription(data.sdp);
      const line = peer.pc.getTransceivers()[0];
      line.direction = 'sendrecv';
      peer.sender = line.sender;
      await peer.sender.replaceTrack(micTrack);
      await peer.pc.setLocalDescription(await peer.pc.createAnswer());
      send({ type: 'rtc', to: id, data: { sdp: peer.pc.localDescription } });
    } else if (data.sdp) await peers.get(id)?.pc.setRemoteDescription(data.sdp);
    else if (data.candidate) await peers.get(id)?.pc.addIceCandidate(data.candidate);
  } catch (e) { console.warn('voice', e); }
}
function setMic(track) {
  micTrack = track;
  for (const p of peers.values()) p.sender?.replaceTrack(track).catch(() => {});
  mic.classList.toggle('off', !track);
  mic.setAttribute('aria-pressed', !!track);
}
mic.addEventListener('click', async () => {
  mic.blur();
  if (micBusy) return;
  if (micTrack) { micTrack.stop(); setMic(null); return toast('Naka-off ang mic'); }
  if (!navigator.mediaDevices) return toast('Kailangan ng https para gumana ang mic');
  micBusy = true;
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    setMic(stream.getAudioTracks()[0]);
    toast('Naka-on ang mic');
  } catch { toast('Hindi mabuksan ang mic. I-allow ito sa browser.'); }
  micBusy = false;
});
speaker.addEventListener('click', () => {
  speaker.blur();
  speakerOn = !speakerOn;
  speaker.classList.toggle('off', !speakerOn);
  speaker.setAttribute('aria-pressed', speakerOn);
  for (const p of peers.values()) { applyVoice(p.audio); p.audio.play().catch(() => {}); }
});
// Some phones only start audio after a tap
addEventListener('pointerdown', () => { for (const p of peers.values()) if (p.audio.srcObject) p.audio.play().catch(() => {}); });

// ----- Menu and emotes (upper right) -----
const panels = [[$('restBtn'), $('restMenu')], [$('emoteBtn'), $('emotes')], [$('menuBtn'), $('menu')]];
function openPanel(which) {
  for (const [button, panel] of panels) {
    const open = panel === which && !panel.classList.contains('open');
    panel.classList.toggle('open', open);
    button.setAttribute('aria-expanded', open);
    if (open) mod?.close(); // isa lang: ☰/emote/aksyon o Mod Menu
  }
}
// Phones send no "click" for a second finger while the joystick is held, so react to the touch itself
function tap(button, action) {
  // Sa loob ng scrollable na menu: pag-angat ng daliri, para hindi mapindot habang nag-i-scroll
  const inMenu = () => button.closest('[data-scroll]');
  let held = null;
  button.addEventListener('pointerdown', e => {
    e.preventDefault();
    if (inMenu()) held = { id: e.pointerId, x: e.clientX, y: e.clientY };
    else action();
  });
  button.addEventListener('pointerup', e => {
    if (held?.id === e.pointerId && Math.hypot(e.clientX - held.x, e.clientY - held.y) < 10) action();
    held = null;
  });
  button.addEventListener('pointercancel', () => held = null);
  button.addEventListener('click', e => { if (e.detail === 0) { button.blur(); action(); } });
}
for (const [button, panel] of panels) tap(button, () => openPanel(panel));
view.addEventListener('pointerdown', () => openPanel(null));
addEventListener('keydown', e => { if (e.code === 'Escape') openPanel(null); });
function pick(button, action) {
  button.addEventListener('click', () => { button.blur(); openPanel(null); action(); });
}
for (const button of document.querySelectorAll('[data-rest]'))
  tap(button, () => {
    openPanel(null);
    const goal = Number(button.dataset.rest);
    if (!joined) return;
    if (goal && (seat || !ground || vault || standT > 0 || slideT > 0)) return toast('Tumayo muna sa lupa bago gawin ito');
    restGoal = goal; restReleased = false;
  });
pick($('howto'), () => $('help').hidden = false);
$('help').addEventListener('click', () => $('help').hidden = true);
pick($('again'), () => restartPressed = true);
pick($('rename'), () => {
  send({ type: 'leave' });
  backToLobby();
  own.value = '';
  note.textContent = 'Pumili o mag-type ng bagong pangalan.';
});
full.addEventListener('click', () => openPanel(null));
for (const button of document.querySelectorAll('[data-emote]'))
  tap(button, () => { openPanel(null); send({ type: 'emote', emote: button.dataset.emote }); });
// Keyboard: 1 = Hi, 2 = Turo (works while walking)
addEventListener('keydown', e => {
  if (!joined || e.repeat || e.target.tagName === 'INPUT') return;
  const emote = { Digit1: 'hi', Digit2: 'point', Digit3: 'dance', Digit4: 'lol' }[e.code];
  if (emote) send({ type: 'emote', emote });
});
function playEmote(id, emote) {
  const mine = id === myId, o = others.get(id);
  if (!mine && !o) return;
  const body = mine ? player : o.body, a = mine ? myAnim : o.anim;
  if (emote === 'sticker') return;
  customs.stop(id);
  a.stow = 0;
  if (emote.startsWith('c:')) {
    a.stow = customs.length(Number(emote.slice(2))) / 1000; // para masukbit din ang baril // walang galaw ng katawan, animation lang sa taas
    if (a.bubble) { body.remove(a.bubble); a.bubble = null; }
    a.emoteT = 0;
    return customs.play(id, Number(emote.slice(2)));
  }
  stickers.stop(id);
  if (a.bubble) body.remove(a.bubble);
  if (a.w < 0.02) a.point = emote === 'point' ? 1 : 0;
  a.emote = emote; a.emoteT = emote === 'lol' ? 2.8 : 1.8;
  a.bubble = emote === 'lol' ? laughFace() : nameTag(emote === 'hi' ? '👋 Hi!' : emote === 'dance' ? '💃' : '👉');
  a.bubble.position.y = emote === 'lol' ? 3.65 : 3.3;
  a.bubble.scale.set(2 * a.w, 0.5 * a.w, 1);
  if (emote === 'lol' && mine) beep(523, 392, 523, 392, 523, 392, 659);
  body.add(a.bubble);
}

// The video is a web player laid over the 3D screen, bent to match the camera angle
const tv = $('tv'), use = $('use'), dock = $('dock'), linkform = $('linkform'), link = $('link');
const point = new THREE.Vector3();
let menuOpen = false, tvQuad = null;
function toScreen(x, y, z) {
  point.set(x, y, z).applyMatrix4(camera.matrixWorldInverse);
  if (point.z > -0.2) return null; // behind the camera
  point.applyMatrix4(camera.projectionMatrix);
  return [(point.x + 1) / 2 * innerWidth, (1 - point.y) / 2 * innerHeight];
}
let videoPaused = false, videoKey = '', videoSeek = 0, pendingSeek = 0, videoAt = 0, videoLength = 0, videoLive = false, scrubbing = false, asked = 0;
// Experimental relay: may token lang kapag ON; iba pang player ay direkta pa rin sa YouTube
let relayToken = '', lastStart = 0;
function tvSource(key, start) {
  const v = { start }, id = key.match(/youtube\.com\/embed\/([\w-]{11})/)?.[1];
  if (relayToken && id) return `/relay-player?t=${relayToken}&v=${id}&start=${start || 0}&paused=${videoPaused ? 1 : 0}&k=youtube`;
  return `${key}?autoplay=1&playsinline=1&enablejsapi=1&fs=0${key.includes('youtube') ? `&origin=${encodeURIComponent(location.origin)}` : ''}${v.start && key.includes('youtube') ? `&start=${v.start}` : ''}`;
}
// Auto-sync at error ng TV
const DRIFT = 3, STUCK = 7000; // segundong layo bago humabol; ms na hindi gumagalaw bago magsabi
let syncAt = 0, syncFrom = 0, movedAt = 0, lastSeen = -1, fixedAt = 0, tvError = 0;
const expectedTime = () => syncAt + (performance.now() - syncFrom) / 1000; // oras ayon sa server
function resetWatch() { movedAt = performance.now(); lastSeen = -1; tvError = 0; }
const tvNote = document.createElement('div');
tvNote.hidden = true;
tvNote.style.cssText = 'position:fixed;left:50%;top:150px;transform:translateX(-50%);z-index:6;width:min(300px,80vw);padding:10px 14px;border-radius:12px;background:#14213dee;color:#fff;font:700 14px Fredoka,sans-serif;text-align:center';
const tvNoteText = document.createElement('div');
const tvRetry = Object.assign(document.createElement('button'), { type: 'button', textContent: '🔄 Subukan ulit' });
tvRetry.style.cssText = 'margin-top:8px;padding:8px 16px;border:0;border-radius:8px;background:#ffc93c;color:#14213d;font:inherit';
tvNote.append(tvNoteText, tvRetry); document.body.append(tvNote);
tvRetry.addEventListener('click', () => {
  tvRetry.blur(); resetWatch(); tvNote.hidden = true;
  if (!videoKey) return;
  const at = videoLive ? 0 : Math.floor(expectedTime());
  videoAt = at; pendingSeek = videoKey.includes('streamable') ? at : 0;
  tv.src = tvSource(videoKey, at);
});
const TV_ERRORS = { 2: 'Mali ang video link.', 5: 'Hindi ma-play ng browser ang video.', 100: 'Wala na o private ang video.', 101: 'Bawal i-play ang video na ito sa labas ng YouTube.', 150: 'Bawal i-play ang video na ito sa labas ng YouTube.', 153: 'Hindi tinanggap ng YouTube ang player.' };
function watchSync() {
  const now = performance.now();
  if (!joined || !videoKey || videoPaused) { movedAt = now; tvNote.hidden = true; return; }
  if (videoAt !== lastSeen) { lastSeen = videoAt; movedAt = now; }
  const want = expectedTime(), ended = !videoLive && videoLength && want > videoLength - DRIFT;
  const stuck = !ended && now - movedAt > STUCK;
  const text = tvError ? `📺 ${TV_ERRORS[tvError] || `May error ang video (${tvError}).`}` : stuck ? '📺 Ayaw umandar ng video. Subukan ulit, o pindutin ang video sa TV.' : '';
  tvNote.hidden = !text;
  if (tvNoteText.textContent !== text) tvNoteText.textContent = text;
  // Humabol sa oras ng server: hindi sa live, at may pagitan para hindi paulit-ulit na nagbu-buffer
  if (text || videoLive || ended || scrubbing || pendingSeek || !videoLength || now - movedAt > 1500 || now - fixedAt < 10000) return;
  if (Math.abs(videoAt - want) <= DRIFT) return;
  fixedAt = now; tvCommand('seekTo', 'setCurrentTime', want);
}
function setVideo(v) {
  if (Number.isFinite(v.start)) { syncAt = v.start; syncFrom = performance.now(); fixedAt = syncFrom; }
  if (v.src !== videoKey || v.seek !== videoSeek || v.playing) resetWatch();
  const held = !v.off && !v.playing && v.src === videoKey; // naka-pause ang naka-load na video
  videoOn = !v.off && (v.playing || held);
  const key = videoOn ? v.src : '', jumped = v.seek !== videoSeek, resumed = videoPaused && v.playing;
  videoPaused = held;
  videoSeek = v.seek; videoLive = !!v.live;
  if (v.src !== tv.dataset.video) { tv.dataset.video = v.src; videoLength = 0; }
  if (!key || key !== videoKey || jumped) videoAt = v.start;
  if (key === videoKey) {
    if (key && jumped) tvCommand('seekTo', 'setCurrentTime', v.start);
    if (key && held) tvCommand('pauseVideo', 'pause');
    else if (key && resumed) { tvCommand('playVideo', 'play'); showSong(v.title); }
    return;
  }
  videoKey = key; tvMuted = false;
  watchVideo();
  pendingSeek = key.includes('streamable') ? v.start : 0;
  lastStart = v.start;
  if (key) tv.src = tvSource(key, v.start);
  else tv.removeAttribute('src');
  if (key) showSong(v.title);
  else if (!songName.textContent) songName.textContent = v.title;
}
// Music player sa taas: buo muna ang pangalan, saka lumiliit at disk na lang ang natitira
const np = $('np'), song = $('song'), songName = $('songName');
let songTimer = 0;
function showSong(title) {
  if (title) songName.textContent = title;
  clearTimeout(songTimer);
  np.classList.remove('mini');
  songTimer = setTimeout(() => np.classList.add('mini'), Math.max(6000, songName.textContent.length * 120));
  if (title) np.animate([{ transform: 'translateY(-80px) scale(.5)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 600, easing: 'cubic-bezier(.3,1.6,.5,1)' });
}
// Pindot sa disk o sa Control: bukas/sara ang pause at timeline
// Sa kanan ng pangalan; pag masikip (patayo ang phone), sa ilalim ng mga button
function placeSong() {
  const name = hud.getBoundingClientRect(), right = $('corner').getBoundingClientRect().left;
  const fits = right - name.right >= 170;
  const left = fits ? name.right + 8 : quest.hidden ? 12 : 190; // iwas sa quest panel
  np.style.left = `${left}px`;
  np.style.top = `${fits ? name.top : 120}px`;
  np.style.setProperty('--title', `${Math.max(100, Math.min(340, (fits ? right : innerWidth) - left - 70))}px`);
}
song.addEventListener('click', () => {
  song.blur();
  if (np.classList.contains('mini')) return showSong();
  clearTimeout(songTimer); np.classList.add('mini');
});
// Control: pause at timeline
const controlBtn = $('controlBtn'), ctrl = $('ctrl'), pauseBtn = $('pauseBtn'), seekBar = $('seekBar'), timeText = $('timeText');
const clock = t => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
let controlOpen = false, songPlaced = 0;
controlBtn.addEventListener('click', () => {
  controlBtn.blur(); controlOpen = !controlOpen;
  if (controlOpen) setTimeout(() => ctrl.scrollIntoView({ block: 'nearest', behavior: 'smooth' }), 80);
});
pauseBtn.addEventListener('click', () => { pauseBtn.blur(); toggleVideo(); });
seekBar.addEventListener('input', () => { scrubbing = true; timeText.textContent = `${clock(seekBar.value)} / ${clock(videoLength)}`; });
seekBar.addEventListener('change', () => { scrubbing = false; videoAt = Number(seekBar.value); seekBar.blur(); send({ type: 'video', action: 'seek', at: videoAt }); });
// Ang player ang nagsasabi kung nasaan na at gaano kahaba ang video
addEventListener('message', e => {
  if (!videoKey || e.source !== tv.contentWindow) return;
  let d = e.data;
  try { if (typeof d === 'string') d = JSON.parse(d); } catch { return; }
  if (d?.event === 'onError') tvError = Number(d.info) || -1;
  const at = d?.event === 'timeupdate' ? d.value?.seconds : d?.info?.currentTime;
  const length = d?.event === 'timeupdate' ? d.value?.duration : d?.info?.duration;
  if (length > 0) videoLength = length;
  if (Number.isFinite(at)) {
    if (pendingSeek) { tvCommand('seekTo', 'setCurrentTime', pendingSeek); pendingSeek = 0; }
    else videoAt = at;
  }
});
function updateControl() {
  watchSync();
  if (!menuOpen) controlOpen = false; // sa tapat lang ng TV may control
  np.hidden = !joined || !(videoKey || controlOpen);
  np.classList.toggle('paused', !videoOn || videoPaused);
  if (np.hidden) songPlaced = 0;
  else if (performance.now() - songPlaced > 300) { songPlaced = performance.now(); placeSong(); }
  ctrl.hidden = !controlOpen;
  controlBtn.textContent = controlOpen ? 'v Mga kontrol' : '> Mga kontrol';
  controlBtn.setAttribute('aria-expanded', controlOpen);
  dock.classList.toggle('controlling', controlOpen);
  if (videoKey && performance.now() - asked > 1000) {
    asked = performance.now();
    const message = videoKey.includes('youtube') ? { event: 'listening' }
      : { context: 'player.js', version: '0.0.11', method: 'addEventListener', value: 'timeupdate' };
    tv.contentWindow?.postMessage(JSON.stringify(message), '*');
    if (videoKey.includes('youtube')) tvCommand('addEventListener', '', 'onError');
  }
  if (ctrl.hidden) return;
  const playing = videoOn && !videoPaused;
  pauseBtn.textContent = playing ? '⏸' : '▶';
  pauseBtn.setAttribute('aria-label', playing ? 'Pause' : 'Play');
  seekBar.disabled = videoLive || !videoLength;
  seekBar.max = videoLength || 1;
  if (scrubbing) return;
  seekBar.value = videoAt;
  timeText.textContent = videoLive ? '🔴 LIVE' : videoLength ? `${clock(videoAt)} / ${clock(videoLength)}` : 'I-play muna';
}
// Humihina ang tunog ng TV habang lumalayo: buo hanggang 8 bloke, halos pabulong na sa 30
const NEAR_SOUND = 8, FAR_SOUND = 30, MIN_VOLUME = 5;
// Hindi pinapayagan ng iPhone/iPad na hinaan ang video, kaya pina-mute na lang pag malayo
const isIOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
let volumeSent = 0, tvMuted = false, farSound = false;
// Volume mula sa menu (0 hanggang 1), naaalala sa device
function savedVolume(key) {
  try { const v = localStorage.getItem(key); if (v !== null) return THREE.MathUtils.clamp(Number(v) || 0, 0, 100) / 100; } catch {}
  return 1;
}
let voiceVol = savedVolume('voiceVol'), musicVol = savedVolume('musicVol');
function applyVoice(audio) { audio.volume = voiceVol; audio.muted = !speakerOn || voiceVol === 0; }
for (const key of ['voiceVol', 'musicVol']) {
  const slider = $(key), out = slider.parentElement.querySelector('output');
  slider.value = Math.round((key === 'voiceVol' ? voiceVol : musicVol) * 100);
  out.textContent = slider.value + '%';
  slider.addEventListener('input', () => {
    out.textContent = slider.value + '%';
    if (key === 'voiceVol') { voiceVol = slider.value / 100; for (const p of peers.values()) applyVoice(p.audio); }
    else { musicVol = slider.value / 100; volumeSent = 0; }
    try { localStorage.setItem(key, slider.value); } catch {}
  });
  slider.addEventListener('change', () => slider.blur());
}
function tvCommand(youtube, player, value) {
  const message = tv.src.includes('youtube')
    ? { event: 'command', func: youtube, args: value === undefined ? [] : [value] }
    : { context: 'player.js', version: '0.0.11', method: player, value };
  tv.contentWindow?.postMessage(JSON.stringify(message), '*');
}
function updateVolume() {
  if (!videoOn || performance.now() - volumeSent < 250) return;
  volumeSent = performance.now();
  const away = Math.hypot(pos.x, pos.z - SCREEN.z);
  const loud = farSound ? 1 : 1 - THREE.MathUtils.clamp((away - NEAR_SOUND) / (FAR_SOUND - NEAR_SOUND), 0, 1);
  tvCommand('setVolume', 'setVolume', Math.round((MIN_VOLUME + (100 - MIN_VOLUME) * loud * loud) * musicVol));
  // Naka-mute pag 0% ang slider, o (sa iPhone/iPad) pag malayo
  const quiet = musicVol === 0 || (isIOS && !farSound && away > (tvMuted ? 20 : 22));
  if (quiet) { tvMuted = true; tvCommand('mute', 'mute'); }
  else if (tvMuted) { tvMuted = false; tvCommand('unMute', 'unmute'); }
}
const darkMaterial = new THREE.MeshBasicMaterial({ color: '#05070d' });
function updateScreen() {
  updateVolume();
  near = joined && Math.abs(pos.x) < 7 && pos.z > SCREEN.z && pos.z - SCREEN.z < 8;
  use.hidden = !near;
  if (!near) menuOpen = false;
  camera.updateMatrixWorld();
  const l = -SCREEN.w / 2, t = SCREEN.y + SCREEN.h;
  const q = [[l, t], [-l, t], [-l, SCREEN.y], [l, SCREEN.y]].map(([x, y]) => toScreen(x, y, SCREEN.z));
  tvQuad = camera.position.z > SCREEN.z && q.every(Boolean) ? q : null;
  const show = videoOn && !!tvQuad;
  tv.hidden = !videoOn;
  tv.style.visibility = show ? 'visible' : 'hidden';
  panelMesh.material = tvDark ? darkMaterial : videoOn ? holeMaterial : idleMaterial;
  if (!near || !videoOn || tvDark) setTouch(false);
  const touching = document.body.classList.contains('touchtv');
  dock.hidden = !(near && (menuOpen || touching));
  linkform.hidden = $('linknote').hidden = $('songs').hidden = !menuOpen;
  offBtn.disabled = !videoKey;
  touchBtn.hidden = !videoOn || tvDark;
  controlBtn.hidden = grip.hidden = !menuOpen;
  placeDock();
  updateControl();
  if (dock.hidden) link.blur();
  if (!show) return;
  const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = q;
  const ax = x1 - x2, bx = x3 - x2, sx = x0 - x1 + x2 - x3;
  const ay = y1 - y2, by = y3 - y2, sy = y0 - y1 + y2 - y3;
  const den = ax * by - bx * ay, g = (sx * by - bx * sy) / den, h = (ax * sy - sx * ay) / den;
  tv.style.transform = `matrix3d(${(x1 - x0 + g * x1) / 640},${(y1 - y0 + g * y1) / 640},0,${g / 640},` +
    `${(x3 - x0 + h * x3) / 360},${(y3 - y0 + h * y3) / 360},0,${h / 360},0,0,1,0,${x0},${y0},0,1)`;
}
const touchBtn = $('touchBtn');
// Panel ng TV: hinihila sa hawakan, naaalala ang puwesto sa device
const grip = $('grip');
let dockAt = null, drag = null;
try { const at = JSON.parse(localStorage.getItem('dockAt')); if (Number.isFinite(at?.x) && Number.isFinite(at?.y)) dockAt = at; } catch {}
function placeDock() {
  if (!dockAt || dock.hidden) return;
  const x = THREE.MathUtils.clamp(dockAt.x, 0, Math.max(0, innerWidth - dock.offsetWidth));
  const y = THREE.MathUtils.clamp(dockAt.y, 0, Math.max(0, innerHeight - 160));
  Object.assign(dock.style, { left: `${x}px`, top: `${y}px`, right: 'auto', maxHeight: `${innerHeight - y - 8}px` });
}
grip.addEventListener('pointerdown', e => {
  e.preventDefault();
  const box = dock.getBoundingClientRect();
  drag = { id: e.pointerId, x: e.clientX - box.left, y: e.clientY - box.top };
  grip.setPointerCapture(e.pointerId);
});
grip.addEventListener('pointermove', e => {
  if (drag?.id !== e.pointerId) return;
  dockAt = { x: e.clientX - drag.x, y: e.clientY - drag.y };
  placeDock();
});
for (const type of ['pointerup', 'pointercancel']) grip.addEventListener(type, () => {
  drag = null;
  try { if (dockAt) localStorage.setItem('dockAt', JSON.stringify(dockAt)); } catch {}
});
function setTouch(on) {
  document.body.classList.toggle('touchtv', on);
  touchBtn.textContent = on ? '✔ Tapos na' : '👆 Galawin ang video';
}
touchBtn.addEventListener('click', () => { touchBtn.blur(); setTouch(!document.body.classList.contains('touchtv')); });
const toggleVideo = () => send({ type: 'video', action: 'toggle' });
// Ang E ay nagbubukas at nagsasara ng panel
// Iwas aksidente: ang menu na lumitaw sa ilalim ng daliri ay hindi tatanggap ng parehong pindot
let menuAt = 0, dockArmed = false;
for (const type of ['pointerdown', 'pointerup', 'click']) dock.addEventListener(type, e => {
  if (type === 'click' && e.detail === 0) return; // keyboard
  const early = performance.now() - menuAt < 450;
  if (type === 'pointerdown' && !early) dockArmed = true;
  if (early || !dockArmed) { e.preventDefault(); e.stopImmediatePropagation(); }
}, true);
const toggleMenu = () => { menuOpen = !menuOpen; menuAt = performance.now(); dockArmed = false; if (menuOpen) setTouch(false); };
tap(use, toggleMenu);
addEventListener('keydown', e => {
  if (e.code !== 'KeyE' || e.repeat || e.target.tagName === 'INPUT') return;
  if (near && (seat || !target())) toggleMenu();
  else { doAct(); keys.KeyE = false; }
});
// Pindutin ang TV mismo: kung patay, magpe-play; kung naka-play, magagalaw ang video
function onTv(x, y) {
  if (!tvQuad) return false;
  const sides = tvQuad.map(([ax, ay], i) => {
    const [bx, by] = tvQuad[(i + 1) % 4];
    return (bx - ax) * (y - ay) - (by - ay) * (x - ax);
  });
  return sides.every(v => v >= 0) || sides.every(v => v <= 0);
}
let press = null;
view.addEventListener('pointerdown', e => press = { id: e.pointerId, x: e.clientX, y: e.clientY, t: e.timeStamp });
view.addEventListener('pointerup', e => {
  if (!press || e.pointerId !== press.id) return;
  const quick = e.timeStamp - press.t < 400 && Math.hypot(e.clientX - press.x, e.clientY - press.y) < 12;
  press = null;
  if (!quick || !near || !onTv(e.clientX, e.clientY)) return;
  menuOpen = true; // bubukas lang ang menu; hindi nagagalaw ang video
  setTouch(false);
});
link.addEventListener('focus', () => { for (const k in keys) keys[k] = false; });
link.addEventListener('keydown', e => { if (e.key === 'Escape') { menuOpen = false; link.blur(); } });
linkform.addEventListener('submit', e => {
  e.preventDefault();
  if (!link.value.trim()) return linknote.textContent = 'I-paste muna ang link.';
  if (ws?.readyState !== 1) return linknote.textContent = 'Walang koneksyon, subukan ulit.';
  linknote.textContent = 'Nilalagay...';
  send({ type: 'video', action: 'set', url: link.value });
});
const linknote = $('linknote');
// Mga pwedeng piliin sa TV, hati sa tatlong section
const yt = id => 'https://youtu.be/' + id;
for (const [heading, icon, list] of [
  ['✂️ Edits', '🎬', [['Alice', 'https://streamable.com/e/5nc1lr']]],
  ['🎵 Music (lyrics)', '🎵', [['Alice', yt('5Vq1-3PxhpQ')], ['Back to December', yt('0nUvr_5iRHk')], ['Bagyo', yt('odH09ua1CeE')], ['Panaginip', yt('N1jS3qAtkRk')],
    ['The One That Got Away', yt('8iytVJ3o2eA')], ['Totoong Tayo', yt('gLIQNpsHnJk')], ['Porque', yt('c8Ho38yT77o')], ['Titibo-tibo', yt('iEsYi8GhLBI')]]],
  ['📺 Channel', '📺', [['Kapamilya Channel', 'https://www.youtube.com/live/v0Ph3jFcktY']]]
]) {
  const title = document.createElement('h4');
  title.textContent = heading;
  $('songs').append(title);
  for (const [name, url] of list) {
    const b = document.createElement('button');
    b.type = 'button'; b.textContent = `${icon} ${name}`;
    b.dataset.id = url.split('/').pop();
    b.addEventListener('click', () => {
      b.blur();
      if (ws?.readyState !== 1) return linknote.textContent = 'Walang koneksyon, subukan ulit.';
      linknote.textContent = 'Nilalagay...';
      send({ type: 'video', action: 'set', url, title: name });
    });
    $('songs').append(b);
  }
}
// ----- Dagdag sa music panel: nakaraan / patayin / susunod -----
const songButtons = [...$('songs').querySelectorAll('button')];
const idOf = url => url.split('?')[0].split('/').pop();
const songIds = songButtons.map(b => b.dataset.id);
function skipSong(step) {
  const now = songButtons.findIndex(b => b.classList.contains('on')), n = songButtons.length;
  songButtons[now < 0 ? 0 : (now + step + n) % n].click();
}
const offBtn = $('offBtn');
for (const [id, run] of [['prevBtn', () => skipSong(-1)], ['nextBtn', () => skipSong(1)], ['offBtn', () => send({ type: 'video', action: 'off' })]])
  $(id).addEventListener('click', () => { $(id).blur(); run(); });
function watchVideo() {
  songButtons.forEach(b => b.classList.remove('on'));
  if (videoKey) songButtons[songIds.indexOf(idOf(videoKey))]?.classList.add('on');
}
document.head.appendChild(document.createElement('style')).textContent = '#dock #songs button.on { background:#ffc93c; }';

connect();

let baseFov, bulbAt = 0;
const goalSpot = new THREE.Vector3();
function update(dt) {
  const input = readInput(dt);
  if (flying()) flySpecter(input, dt);
  else if (camLock) { yaw = camLock.yaw; pitch = camLock.pitch; } // para tugma ang direksyon ng lakad sa nakikita
  mod?.director.control(input, dt); // AI Director: script ang may hawak ng joystick
  if (!joined) input.x = input.z = 0;
  if (!joined) bench.close(false);
  if (bench.active) { input.x = input.z = 0; jumpPressed = restartPressed = duckTap = false; }
  if (standT > 0) { input.x = input.z = 0; jumpPressed = false; }
  if (seat && !input.x && !input.z) sitReleased = true; // bitawan muna ang joystick bago makatayo gamit ito
  if (seat && (restartPressed || (sitT <= 0 && (jumpPressed || (sitReleased && (input.x || input.z)))))) { stand(); jumpPressed = false; }
  if (seat) { input.x = input.z = 0; jumpPressed = false; }
  if (restGoal && !input.x && !input.z) restReleased = true;
  if (restGoal && (jumpPressed || (restReleased && (input.x || input.z)))) restGoal = 0;
  const resting = restGoal > 0 || myAnim.rest > 0.05;
  if (resting) { input.x = input.z = 0; jumpPressed = false; }
  if (restartPressed || pos.y < -12) restart();
  // Kusang bumubukas kapag may lumapit; pwede pa ring isara o buksan gamit ang E
  const reach = doorAuto ? 3.4 : 2.8;
  const close = p => Math.hypot(p.x - 17, p.z + 5) < reach;
  doorAuto = (joined && close(pos)) || [...others.values()].some(o => close(o.body.position));
  const wasOpen = doorOpen;
  doorOpen = doorForce ?? doorAuto;
  // Bumubukas palayo sa pinakamalapit sa pinto: galing labas = papasok, galing loob = palabas
  if (doorOpen && !wasOpen) {
    const near = [...(joined ? [pos] : []), ...[...others.values()].map(o => o.body.position)]
      .sort((a, b) => Math.hypot(a.x - 17, a.z + 5) - Math.hypot(b.x - 17, b.z + 5))[0];
    doorSwing = near && near.z < -5 ? -1 : 1;
  }
  door.rotation.y += ((doorOpen ? 1.6 * doorSwing : 0) - door.rotation.y) * ease(8, dt);
  const swung = Math.abs(door.rotation.y) > 1.2;
  doorSolid[0] = swung ? 999 : 17;
  leafSolid[0] = swung ? 16.2 : 999;
  leafSolid[1] = door.rotation.y < 0 ? -4.2 : -5.8;

  const ox = pos.x, oy = pos.y, oz = pos.z;
  const down = !resting && !flying() && (duckHeld || padDuck || !!keys.KeyC);
  if (!ground && !seat && joined && !myAnim.sit && !resting && (down || duckTap)) airTuck = true;
  if (ground || seat || !joined) airTuck = false; // tuloy ang yuko hanggang lumapag
  // myFast ay galing sa nakaraang frame: tumatakbo ba bago pinindot
  if (!resting && (duckTap || (down && !duckWas)) && myFast && ground && joined && !seat && slideT <= -0.25) {
    slideT = SLIDE;
    slideDir = player.rotation.y;
    whoosh();
  }
  duckWas = down; duckTap = false;
  if (seat || jumpPressed || !joined) slideT = 0;
  const sliding = slideT > 0;
  crouching = joined && !seat && (down || sliding || airTuck);
  const speed = crouching && !airTuck ? 3 : running ? 10.5 : 6;
  let mx = (input.x * Math.cos(yaw) + input.z * Math.sin(yaw)) * speed * dt;
  let mz = (input.z * Math.cos(yaw) - input.x * Math.sin(yaw)) * speed * dt;
  if (sliding) { // mabilis sa umpisa, bumabagal; puwedeng ilihis nang kaunti gamit ang joystick
    if (input.x || input.z) {
      const want = Math.atan2(input.x * Math.cos(yaw) + input.z * Math.sin(yaw), input.z * Math.cos(yaw) - input.x * Math.sin(yaw));
      slideDir += Math.atan2(Math.sin(want - slideDir), Math.cos(want - slideDir)) * ease(2.5, dt);
    }
    const v = 4 + 14 * (slideT / SLIDE) ** 1.5;
    mx = Math.sin(slideDir) * v * dt; mz = Math.cos(slideDir) * v * dt;
    player.rotation.y = slideDir;
  }
  if (myDown) { mx = mz = 0; slideT = 0; }
  if (slideT > -1) slideT -= dt;
  pos.x += mx; pos.z += mz;
  if (Math.abs(pos.x) < SCREEN.w / 2 + 0.7 && Math.abs(pos.z - SCREEN.z + 0.25) < 0.65)
    pos.z = SCREEN.z - 0.25 + (pos.z > SCREEN.z - 0.25 ? 0.65 : -0.65);
  // Solid things: push the player back out on the nearest side
  for (const s of solids) {
    if (offSolids.has(s)) continue;
    const [x, z, hw, hd] = s;
    const dx = pos.x - x, dz = pos.z - z, gx = hw + R, gz = hd + R;
    if (Math.abs(dx) >= gx || Math.abs(dz) >= gz || pos.y >= 3) continue;
    if (gx - Math.abs(dx) < gz - Math.abs(dz)) pos.x = x + Math.sign(dx) * gx;
    else pos.z = z + Math.sign(dz) * gz;
  }

  coyote = ground ? 0.1 : coyote - dt;
  buffer = jumpPressed ? 0.12 : buffer - dt;
  if (buffer > 0 && coyote > 0 && joined && !myDown) { vy = 10; buffer = coyote = 0; beep(330, 494); }
  vy -= 25 * dt;
  pos.y += vy * dt;
  ground = null;
  for (const b of blocks) {
    if (!overlaps(b)) continue;
    const h = b.h ?? 1, top = b.mesh.position.y + h / 2;
    if (vy <= 0 && oy >= top - 0.3) { pos.y = top; ground = b; vy = 0; }
    else if (vy > 0 && oy + H <= top - h + 0.3) { pos.y = top - h - H; vy = 0; }
    else slideAlong(b, ox, oz); // hit the side of a block
  }
  jumpPressed = restartPressed = false;
  updateObby();
  const inside = !zoneOff.has('house') && Math.abs(pos.x - 17) < 3.35 && Math.abs(pos.z + 8) < 3;
  if (inside && pos.y > 1.4) { pos.y = 1.4; vy = Math.min(vy, 0); }
  if (!SEATS.some(([x, z]) => Math.hypot(pos.x - x, pos.z - z) < 1.4)) sitArmed = true;
  if (!seat && !resting && sitArmed && joined && ground && !sliding && !airTuck && !vault && standT <= 0) {
    const chair = touchSeat();
    if (chair) { seat = chair; sitT = STAND; sitFrom = pos.clone(); sitArmed = sitReleased = false; }
  }
  if (seat) { // lilipat at iikot nang dahan-dahan papunta sa upuan
    sitT = Math.max(0, sitT - dt);
    const m = THREE.MathUtils.smoothstep(1 - sitT / STAND, 0, 0.75), mix = THREE.MathUtils.lerp, f = sitFrom;
    pos.set(mix(f.x, seat[0], m), mix(f.y, 0.18, m) + Math.sin(Math.PI * m) * 0.18, mix(f.z, seat[1], m));
    vy = 0; standT = 0; turn(player, seat[2], dt);
    if (!sitT) player.rotation.y = seat[2];
  }
  if (standT > 0) { // yuko muna paharap, saka aangat palayo sa upuan
    standT = Math.max(0, standT - dt);
    const t = 1 - standT / STAND, m = THREE.MathUtils.smoothstep(t, 0.25, 1), f = standFrom;
    pos.set(THREE.MathUtils.lerp(f.x, f.tx, m), 0.18 * (1 - m) + Math.sin(Math.PI * m) * 0.18, THREE.MathUtils.lerp(f.z, f.tz, m));
    vy = 0;
  }

  if (!vault && airTuck && pos.y > 0.15) {
    vault = findVault(pos, player.rotation.y);
    if (vault) whoosh();
  }
  if (vault) { // lusot sa bintana: ipinapantay sa butas habang tumatawid
    vault.t += dt;
    const m = Math.min(1, vault.t / 0.4), mix = THREE.MathUtils.lerp;
    pos.set(mix(vault.x, vault.tx, m), mix(vault.y, 0.55, Math.min(1, m * 3)), mix(vault.z, vault.tz, m));
    player.rotation.y = Math.atan2(vault.tx - vault.x, vault.tz - vault.z);
    vy = 0; ground = null; airTuck = true;
    if (m === 1 || seat) vault = null;
  }
  const moving = !myDown && (input.x || input.z);
  myFast = !!(running && moving && !seat && !crouching);
  if (moving && !sliding && !vault) turn(player, Math.atan2(mx, mz), dt);
  animate(player, myAnim, dt, moving && !sliding, !ground && !seat && !myAnim.sit, crouching && !sliding && !!ground);
  slidePose(player, myAnim, dt, sliding);
  tuckPose(player, myAnim, dt, airTuck);
  sitPose(player, myAnim, dt, !!seat);
  restPose(player, myAnim, dt, restGoal);
  holdPlank(player, myAnim, joined && plankOn);
  if (!joined) dropBubble(player);
  stackBubble(player, myAnim, false);
  myDeathPose();
  updateDust(dt);
  const todo = joined && !seat ? target() : null;
  act.hidden = !joined || !todo || bench.active;
  promptText(act, todo?.label ?? '');

  for (const o of others.values()) {
    const goal = goalSpot.set(o.t.x, o.t.y, o.t.z);
    const far = Math.hypot(goal.x - o.body.position.x, goal.z - o.body.position.z) > 0.15;
    o.body.position.lerp(goal, ease(12, dt));
    turn(o.body, o.t.r, dt);
    animate(o.body, o.anim, dt, far, !o.t.s && o.t.y > 0.05 && !(o.t.bot && o.t.hp !== undefined) && !o.anim.sit, o.t.c && !o.t.s && !o.t.sl);
    slidePose(o.body, o.anim, dt, o.t.sl && !o.t.s);
    tuckPose(o.body, o.anim, dt, o.t.tk && !o.t.s);
    sitPose(o.body, o.anim, dt, o.t.s);
    restPose(o.body, o.anim, dt, o.t.rs || 0);
    holdPlank(o.body, o.anim, !!o.t.pl);
    botGun(o);
    stackBubble(o.body, o.anim, !!o.pingTag);
  }
  sent += dt;
  if (sent > 0.06 && ws?.readyState === 1) {
    sent = 0;
    ws.send(JSON.stringify({ type: 'move', x: pos.x, y: pos.y, z: pos.z, r: player.rotation.y, s: !!seat, c: crouching, pr: myParrot, f: myFast, sl: slideT > 0, tk: airTuck, rs: restGoal, ut: cableOn, pl: plankOn, gun: haveGun ? (gunOn ? 1 : 2) + (isAk ? 2 : 0) : 0 }));
  }

  const fx = Math.sin(yaw) * Math.cos(pitch), fy = Math.sin(pitch), fz = Math.cos(yaw) * Math.cos(pitch);
  const zoomed = inside ? 0 : dist;
  const eye = 0.35 * myAnim.duck + 0.55 * myAnim.slide + 0.5 * Math.min(1, myAnim.rest) + 0.3 * Math.max(0, myAnim.rest - 1); // camera goes down too
  baseFov ??= camera.fov;
  const toward = (v, on, secs) => THREE.MathUtils.clamp(v + (on ? dt : -dt) / secs, 0, 1);
  scopeT = camLock ? 0 : toward(scopeT, scoped, 0.13);
  const fov = THREE.MathUtils.lerp(baseFov + 9 * myAnim.slide, 22, THREE.MathUtils.smoothstep(scopeT, 0, 1)); // lumalapad pag slide, kumikipot pag scope
  if (Math.abs(camera.fov - fov) > 0.05) { camera.fov = fov; camera.updateProjectionMatrix(); }
  player.visible = zoomed > 0 || !!camLock;
  if (camLock) {
    aimCamLock();
  } else if (zoomed > 0) {
    camera.position.set(pos.x + fx * dist, pos.y + 1.5 - eye + fy * dist, pos.z + fz * dist);
    camera.lookAt(pos.x, pos.y + 1.5 - eye, pos.z);
  } else {
    if (!seat && !mod?.director.running) player.rotation.y = yaw + Math.PI;
    camera.position.set(pos.x, pos.y + (seat ? 1.7 : 1.95 - eye), pos.z);
    camera.lookAt(pos.x - fx, camera.position.y - fy, pos.z - fz);
  }
  updateViewHand(joined && !player.visible && !camLock && !seat && plankOn);
  refreshFriends();
  if (input.x || input.z) watching = null; // walking brings the view back to you
  const friend = others.get(watching);
  if (friend && !camLock) {
    const f = friend.body.position;
    player.visible = true;
    camera.position.set(f.x + fx * 7, f.y + 1.5 + Math.max(fy, 0.2) * 7, f.z + fz * 7);
    camera.lookAt(f.x, f.y + 1.5, f.z);
  }
  mod?.director.aimCamera(dt);
  bench.update(dt);
  bench.aimCamera(dt);
  if (camLock?.specter) aimCamLock(); // laging sa specter ang huling salita
  if (bench.zoom > 0.3) player.visible = false;
  // Over-the-shoulder at scope: maayos na lipat mula sa kasalukuyang tanaw
  const aiming = shoulder && zoomed > 0 && gunOn && !gunBusy() && !camLock && !friend;
  shoulderT = zoomed && !camLock ? toward(shoulderT, aiming, 0.18) : 0;
  const blend = (x, y, z, t) => { // ilipat ang camera papunta sa puwesto, nakatingin sa tinututukan
    const k = THREE.MathUtils.smoothstep(t, 0, 1), from = camera.quaternion.clone();
    camera.position.lerp(goalSpot.set(x, y, z), k);
    camera.lookAt(camera.position.x - fx, camera.position.y - fy, camera.position.z - fz);
    camera.quaternion.slerpQuaternions(from, camera.quaternion.clone(), k);
  };
  if (!seat && (aiming || (scoped && !camLock))) player.rotation.y = yaw + Math.PI;
  // kaliwa at likod ng balikat, kaya nasa kanang gilid ang character at kita ang crossbow malapit sa gitna
  if (shoulderT > 0) blend(pos.x - Math.cos(yaw) * 0.8 + fx * 3.2, pos.y + 1.9 - eye + fy * 3.2, pos.z + Math.sin(yaw) * 0.8 + fz * 3.2, shoulderT);
  if (scopeT > 0) {
    blend(pos.x, pos.y + (seat ? 1.7 : 1.95 - eye), pos.z, scopeT);
    if (scopeT >= 0.5) player.visible = false;
  }
  if (!haveGun) shoulder = false;
  updateGun(dt);
  updateKnife(dt);
  for (const o of others.values()) o.body.visible = !(bench.zoom > 0.3 && Math.hypot(o.body.position.x - BENCH.x, o.body.position.z - BENCH.z) < 4);
  updateScreen();
  updateBasket();
  updateCable();
  updateParrots(dt);
  updatePlanks();
  if (seat) placePrompt(act, seat[0], 2.9, seat[1]);
  else if (todo) placePrompt(act, ...todo.at);
  if (!use.hidden) {
    promptText(use, menuOpen ? 'Isara ang menu' : 'TV');
    placePrompt(use, 0, SCREEN.y + 0.3, SCREEN.z);
  }
  camera.updateMatrixWorld();
  drawPrompt(actHint, act, actNear(), dt);
  drawPrompt(tvHint, use, tvNear(), dt);
  if (bench.zoom || mod?.director.cinematic || mod?.uiHidden) actHint.sprite.visible = tvHint.sprite.visible = false;
  // character iginuguhit pagkatapos ng E kaya nasa harap siya
  player.traverse(o => { if (o.material) { o.material.transparent = true; o.renderOrder = 21; } });
  stepNight(dt);
  stepSky();
  if (performance.now() - bulbAt > 80) { bulbAt = performance.now(); blinkBulbs(bulbAt / 1000); }
  updateScenery(performance.now() / 1000);
  if (!zoneOff.has('pool')) {
    waterTime.value = performance.now() / 1000; waterNight.value = dayMix;
  }
  sky.position.copy(camera.position);
  for (const c of clouds) c.position.x = c.position.x > 120 ? -120 : c.position.x + dt * 0.8;
  sun.position.set(pos.x + 12, pos.y + 22, pos.z + 14);
  sun.target.position.copy(pos);
  specterQuick.hidden = !joined;
  if (!joined && camLock?.specter) setCamLock(false);
  updateHealthBars();
  const hudNow = joined ? `${myName}  👥 ${others.size + 1}` : 'Ilagay ang pangalan';
  if (hudText.textContent !== hudNow) hudText.textContent = hudNow;
}

// ----- Hawak na block sa first person (nakakabit sa camera, gaya sa Minecraft) -----
let viewBlock = null;
function updateViewHand(show) {
  if (!viewBlock) {
    if (!show) return;
    viewBlock = new THREE.Mesh(plankGeo, woodPaint);
    viewBlock.scale.setScalar(0.2);
    camera.add(viewBlock); scene.add(camera);
  }
  viewBlock.visible = show;
  if (!show) return;
  const k = swingArc(myAnim), side = Math.min(0.6, camera.aspect * 0.28); // hindi lumalabas sa makitid na screen
  viewBlock.position.set(side - 0.18 * k, -0.28 - 0.05 * k, -0.7 - 0.2 * k);
  viewBlock.rotation.set(0.35 - 0.8 * k, 0.75 + 0.35 * k, 0);
}

// ----- Mga hook para sa Mod Menu (ang mismong code ay nasa server, hindi dito) -----
const directorApi = {
  camera, player, pos, send, tap, toast, blocks, planks, others,
  seats: SEATS, // para sa paghahanap ng daan: bukas ang pinto pag lumapit, at iwasan ang dalawang puwedeng puwesto ng nakabukas na pinto
  solids: () => [...solids.filter(s => s !== doorSolid && s !== leafSolid && !offSolids.has(s)), ...(zoneOff.has('house') ? [] : [[16.2, -4.2, 0.08, 0.8], [16.2, -5.8, 0.08, 0.8]])],
  get joined() { return joined; }, get name() { return myName; }, get id() { return myId; },
  get yaw() { return yaw; }, set yaw(v) { yaw = v; },
  get grounded() { return !!ground; }, get seated() { return !!seat; }, get sitArmed() { return sitArmed; },
  get resting() { return restGoal > 0 || myAnim.rest > 0.05; }, get restAmount() { return myAnim.rest; },
  get firstPerson() { return dist === 0 || (!zoneOff.has('house') && Math.abs(pos.x - 17) < 3.35 && Math.abs(pos.z + 8) < 3); },
  get basket() { return basket; }, get parrot() { return myParrot; },
  setRunning: on => running = on,
  jump: () => jumpPressed = true, duck: holdDuck, duckTap: () => duckTap = true,
  stand: () => seat && stand(), rest: goal => { restGoal = goal; restReleased = false; },
  swing: () => myAnim.swing = 1,
  holdPlank(on, at) {
    if (on && mine() && basket.held) send({ type: 'basket', action: 'hold' }); // isa lang ang hawak
    plankOn = on; pin = on && at ? { ...at, keep: 20 } : null;
  },
  drop: dropBasket, buyParrot,
};
const modApi = {
  directorApi, send, post, tap, toast, setSwitch, openPanel, bounce, stickers, customs, addOther, updatePingTags, chatBubble, addChat, playEmote,
  scene, camera, player, pos, others, blocks, planks, panelMesh, zoneOff, zoneKeys, $,
  setCamLock, releaseCam, toggleSpecter, setGunTable, setHeat,
  togglePingTags() {
    pingTags = !pingTags;
    try { localStorage.setItem('pingTags', pingTags ? '1' : '0'); } catch {}
    updatePingTags();
  },
  toggleTv() { tvDark = !tvDark; },
  get joined() { return joined; }, get name() { return myName; }, get myColor() { return myColor; },
  get camLock() { return camLock; }, get nightNext() { const t = skyTime(); return t >= DUSK && t < DAWN; },
  get frozenDay() { return frozenDay; }, get farSound() { return farSound; }, get noPing() { return pingOff; },
  get pingTags() { return pingTags; }, get war() { return war; }, get botScore() { return botScore; },
  get relayOn() { return !!relayToken; }, get tvDark() { return tvDark; }, get gunTableOn() { return gunTableOn; }, get heat() { return heat; },
};
let modLoading = null;
function loadMod(path) {
  modLoading ||= import(path + 'mod.js').then(m => m.install(modApi)).then(m => mod = m)
    .catch(error => { modLoading = null; console.warn(error); toast('Hindi na-load ang Mod Menu'); });
}

// Freeze: camera lang ang gumagalaw; walang physics, animation, o galaw ng ibang player
function frozenFrame(dt) {
  const input = readInput(dt);
  if (flying()) flySpecter(input, dt);
  else { yaw = camLock.yaw; pitch = camLock.pitch; aimCamLock(); }
  jumpPressed = restartPressed = duckTap = false;
  camera.updateMatrixWorld();
  sky.position.copy(camera.position);
  updateScreen();
  actHint.sprite.visible = tvHint.sprite.visible = false;
}

// ----- Wireframe na mundo: AI Test Mode (login o ?ai) at Triangle view (Mod Menu → Debug) -----
// Itsura lang ang binabago, hindi ang laro. Sa Triangle view, kita ang lahat ng triangle at may kulay ayon sa bigat.
const wires = new Map();
function heatWire(color) {
  if (!wires.has(color)) wires.set(color, new THREE.MeshBasicMaterial({ color, wireframe: true, fog: false }));
  return wires.get(color);
}
const trianglesOf = o => ((o.geometry.index || o.geometry.attributes.position)?.count || 0) / 3 * (o.isInstancedMesh ? o.count : 1);
const statBox = document.createElement('div');
statBox.style.cssText = 'position:fixed;right:12px;top:64px;z-index:3;pointer-events:none;padding:6px 10px;border-radius:10px;background:#000c;color:#fff;font:12px/1.5 monospace;white-space:pre;display:none';
document.body.append(statBox);
function aiSweep() { // inuulit para masakop din ang mga bagong player at gamit
  const decor = new Set([sky]);
  for (const c of clouds) c.traverse(o => decor.add(o));
  scene.traverse(o => {
    // AI Test Mode: tago ang damo, dahon, ulap at langit. Triangle view: kita lahat (maliban sa langit)
    const hide = heat ? o === sky : o.isInstancedMesh || o.isPoints || decor.has(o);
    if (hide) o.layers.disable(0); else o.layers.enable(0);
    if (!o.isMesh || o === panelMesh || o === sky) return; // ang langit ay kailangan ang sarili niyang materyal
    const real = o.userData.solid ||= o.material;
    if (heat) {
      const n = trianglesOf(o);
      o.material = heatWire(n >= 5000 ? 0xff4d4d : n >= 1000 ? 0xffd23f : 0x4ade80);
    } else {
      const base = [real].flat()[0].color;
      o.material = heatWire(new THREE.Color(base ? base.getHex() : 0xffffff).lerp(new THREE.Color('#ffffff'), 0.35).getHex());
    }
  });
  renderer.shadowMap.enabled = false;
  if (renderer.getPixelRatio() !== (heat ? 0.75 : 0.5)) renderer.setPixelRatio(heat ? 0.75 : 0.5);
  if (heat) {
    let total = 0, heavy = 0;
    scene.traverseVisible(o => {
      if (!o.isMesh || !o.layers.test(camera.layers)) return;
      const n = trianglesOf(o); total += n; if (n >= 5000) heavy++;
    });
    statBox.textContent = `△ triangles: ${Math.round(total).toLocaleString('en-US')}\ndraw calls: ${renderer.info.render.calls}\npula 5k+: ${heavy}  dilaw 1k+  berde magaan`;
  }
}
function restoreView() {
  clearInterval(aiTimer);
  for (const root of [scene, ...Object.values(zones).filter(z => !z.parent)]) root.traverse(o => {
    o.layers.enable(0);
    if (o.userData.solid) { o.material = o.userData.solid; delete o.userData.solid; }
  });
  scene.background = null;
  camera.far = 200; camera.updateProjectionMatrix();
  renderer.shadowMap.enabled = true;
  statBox.style.display = 'none';
}
function refreshView() {
  restoreView();
  if (!aiTest && !heat) { applyLite(); return; }
  scene.background = new THREE.Color('#101828');
  camera.far = heat ? 200 : 70; camera.updateProjectionMatrix();
  statBox.style.display = heat ? 'block' : 'none';
  aiSweep(); aiTimer = setInterval(aiSweep, 1000);
}
function setAiTest(on) {
  aiTest = on;
  document.body.classList.toggle('ai-test', on);
  refreshView();
  const button = document.getElementById('aiBtn');
  button.textContent = on ? '🤖 AI Test Mode: ON' : '🤖 AI Test Mode (magaan)';
  button.setAttribute('aria-pressed', String(on));
  const url = new URL(location.href);
  if (on) url.searchParams.set('ai', '1'); else url.searchParams.delete('ai');
  history.replaceState(null, '', url);
}
document.getElementById('aiBtn').addEventListener('click', () => setAiTest(!aiTest));
if (new URLSearchParams(location.search).has('ai')) setAiTest(true);

restart();
window.started = true;
{ // ihanda ang shader ng gabi habang naglo-load
  const was = lamps.map(l => l.visible);
  for (const l of lamps) l.visible = true;
  renderer.compile(scene, camera);
  lamps.forEach((l, i) => l.visible = was[i]);
}
let last = performance.now();
renderer.setAnimationLoop(now => {
  const elapsed = Math.max(0, (now - last) / 1000), dt = Math.min(elapsed, 0.1);
  mod?.frame();
  if (joined) mod?.bots.step(Math.min(0.2, elapsed), pingOff); // tuloy kahit naka-freeze ang camera mo
  if (camLock?.freeze && joined) frozenFrame(dt);
  else { // maliliit na hakbang para hindi bumagal o tumagos sa dingding
    const steps = Math.max(1, Math.ceil(dt / 0.034));
    for (let i = 0; i < steps; i++) update(dt / steps);
  }
  last = now;
  countFrame(now);
  updateLOD(dt);
  renderer.shadowMap.needsUpdate = !aiTest && !heat && shadowFrame++ % shadowEvery === 0;
  renderer.render(scene, camera);
  stickers.update();
});

// ----- Layout: ilipat ang mga button, naka-save sa device -----
{
  // isa-isa na ang mga button sa taas; nauuna ang nasa loob ng hotbar para mahila nang hiwalay
  const loose = [...$('bar').children, ...$('corner').children];
  loose.forEach((el, i) => el.id ||= `movable${i}`);
  const movable = ['hpHud', 'kdaHud', 'dropBtn', 'stick', 'jump', 'duck', 'sprint', 'hotbar', 'hud', 'gunScope', 'gunFire', 'gunShoulder', 'gunReload', 'gunScopeFire', 'knifeStab'].map($).filter(Boolean).concat(loose);
  const boxed = el => el.id === 'hpHud' || el.id === 'kdaHud'; // sa mga ito, background lang ang lumalabo
  let alpha = {}, picked = null;
  try { alpha = JSON.parse(localStorage.getItem('layoutAlpha')) || {}; } catch {}
  const paint = el => {
    const a = alpha[el.id];
    if (boxed(el)) el.style.background = `rgba(20,33,61,${(a ?? 93) / 100})`;
    else el.style.opacity = a === undefined ? '' : a / 100;
  };
  movable.forEach(paint);
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem('layout')) || {}; } catch {}
  const offsets = new Map(); // id -> [dx, dy] px na talagang nakalapat
  function place(el, dx, dy) {
    const [ox, oy] = offsets.get(el.id) || [0, 0], r = el.getBoundingClientRect();
    if (r.width) { // huwag palabasin sa screen
      const left = r.left - ox, top = r.top - oy;
      dx = THREE.MathUtils.clamp(dx, -left, Math.max(-left, innerWidth - left - r.width));
      dy = THREE.MathUtils.clamp(dy, -top, Math.max(-top, innerHeight - top - r.height));
    }
    offsets.set(el.id, [dx, dy]);
    el.style.transform = dx || dy ? `translate(${dx}px, ${dy}px)` : '';
  }
  const apply = () => movable.forEach(el => place(el, (saved[el.id]?.[0] || 0) * innerWidth, (saved[el.id]?.[1] || 0) * innerHeight));
  const panel = Object.assign(document.createElement('div'), { id: 'layoutBar', hidden: true });
  panel.innerHTML = '<span>Hilahin ang button; pindutin para palitan ang linaw</span><label style="display:flex;align-items:center;gap:6px;width:100%;justify-content:center"><span id="alphaName">Pumili muna</span><input type="range" id="alphaRange" min="20" max="100" step="5" disabled><b id="alphaValue"></b></label><button type="button" id="layoutReset">↺ Reset</button><button type="button" id="layoutDone">✔ Tapos</button>';
  document.body.append(panel);
  const open = document.createElement('button');
  open.type = 'button'; open.id = 'layoutBtn'; open.textContent = '🕹️ Layout';
  $('howto').before(open);
  let editing = false, drag = null;
  function setEditing(on) {
    editing = on; drag = null; panel.hidden = !on;
    if (on) {
      if (!$('hpHud').firstChild.textContent) $('hpHud').firstChild.textContent = '❤️ 100';
      $('kdaHud').textContent ||= '⚔️ K 0  💀 D 0  🤝 A 0';
    }
    document.body.classList.toggle('editLayout', on);
    if (on) { openPanel(null); endStick(); }
    apply();
  }
  tap(open, () => setEditing(true));
  tap($('layoutDone'), () => setEditing(false));
  tap($('layoutReset'), () => {
    saved = {}; alpha = {}; picked = null; $('alphaRange').disabled = true; $('alphaName').textContent = 'Pumili muna'; $('alphaValue').textContent = '';
    try { localStorage.removeItem('layout'); localStorage.removeItem('layoutAlpha'); } catch {}
    movable.forEach(paint); apply();
  });
  const pick = el => {
    picked = el;
    const range = $('alphaRange'), back = boxed(el);
    range.disabled = false; range.min = back ? 0 : 20; range.value = alpha[el.id] ?? (back ? 93 : 100);
    $('alphaName').textContent = back ? 'Background' : 'Linaw'; $('alphaValue').textContent = `${range.value}%`;
  };
  $('alphaRange').addEventListener('input', e => {
    if (!picked) return;
    alpha[picked.id] = +e.target.value; paint(picked); $('alphaValue').textContent = `${e.target.value}%`;
    try { localStorage.setItem('layoutAlpha', JSON.stringify(alpha)); } catch {}
  });
  // habang nag-e-edit, hindi gumagana ang mga button: hinihila lang
  const target = e => editing && movable.find(el => el.contains(e.target));
  addEventListener('pointerdown', e => {
    const el = target(e);
    if (!el) return;
    e.preventDefault(); e.stopPropagation();
    pick(el);
    const [x, y] = offsets.get(el.id) || [0, 0];
    drag = { el, id: e.pointerId, x: e.clientX - x, y: e.clientY - y };
  }, true);
  addEventListener('pointermove', e => {
    if (drag?.id !== e.pointerId) return;
    e.stopPropagation();
    place(drag.el, e.clientX - drag.x, e.clientY - drag.y);
  }, true);
  for (const type of ['pointerup', 'pointercancel']) addEventListener(type, e => {
    if (drag?.id !== e.pointerId) return;
    e.stopPropagation();
    const [x, y] = offsets.get(drag.el.id);
    saved[drag.el.id] = [x / innerWidth, y / innerHeight];
    try { localStorage.setItem('layout', JSON.stringify(saved)); } catch {}
    drag = null;
  }, true);
  addEventListener('click', e => { if (target(e)) { e.preventDefault(); e.stopPropagation(); } }, true);
  addEventListener('resize', apply);
  // ilapat ulit paglitaw ng isang button (may sukat na ito para hindi lumampas sa screen)
  const watch = new ResizeObserver(apply);
  movable.forEach(el => watch.observe(el));
}
