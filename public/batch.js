// Pinagsasama ang mga piyesang hindi gumagalaw para mas kaunti ang draw call (mas mataas na FPS).
// Ang kulay ng bawat piyesa ay inililipat sa vertex color, kaya iisang material na lang bawat grupo.
import * as THREE from './three.js';

export function mergeGeos(list) { // [{ geo, matrix, color }]
  const pos = [], normal = [], uv = [], color = [], index = [];
  let base = 0;
  for (const p of list) {
    const g = p.geo.clone();
    if (p.matrix) g.applyMatrix4(p.matrix);
    const n = g.attributes.position.count, own = g.attributes.color, c = p.color;
    for (let i = 0; i < n; i++) {
      pos.push(g.attributes.position.getX(i), g.attributes.position.getY(i), g.attributes.position.getZ(i));
      normal.push(g.attributes.normal.getX(i), g.attributes.normal.getY(i), g.attributes.normal.getZ(i));
      uv.push(g.attributes.uv.getX(i), g.attributes.uv.getY(i));
      color.push((own ? own.getX(i) : 1) * (c ? c.r : 1), (own ? own.getY(i) : 1) * (c ? c.g : 1), (own ? own.getZ(i) : 1) * (c ? c.b : 1));
    }
    if (g.index) for (const i of g.index.array) index.push(base + i);
    else for (let i = 0; i < n; i++) index.push(base + i);
    base += n;
    g.dispose();
  }
  const out = new THREE.BufferGeometry();
  for (const [name, data, size] of [['position', pos, 3], ['normal', normal, 3], ['uv', uv, 2], ['color', color, 3]])
    out.setAttribute(name, new THREE.Float32BufferAttribute(data, size));
  out.setIndex(index);
  out.computeBoundingSphere();
  return out;
}

const CELL = 20; // hiwa-hiwalay bawat bahagi ng mapa para hindi iguhit ang nasa likod ng camera

// meshes: mga anak ng parent na hindi na gagalaw, magpapalit ng kulay, o itatago nang isa-isa.
// Ibinabalik ang listahan ng mga natira at ang mga pinagsama.
export function bake(parent, meshes, { skip = () => false, small = () => false, skins = [] } = {}) {
  const groups = new Map(), result = [];
  for (const m of meshes) {
    const mat = m.material;
    if (!m.isMesh || m.isInstancedMesh || m.children.length || !m.visible || Array.isArray(mat)
      || !mat.isMeshLambertMaterial || mat.transparent || mat.alphaTest || !m.geometry.attributes.uv || skip(m)) { result.push(m); continue; }
    const skin = skins.find(s => s[0] === mat), isSmall = small(m);
    const key = [mat.map?.uuid, mat.side, mat.emissive.getHex(), mat.emissiveIntensity, m.castShadow, m.receiveShadow, m.renderOrder,
      isSmall, !!skin, Math.floor(m.position.x / CELL), Math.floor(m.position.z / CELL)].join();
    if (!groups.has(key)) groups.set(key, { list: [], skin, isSmall });
    groups.get(key).list.push(m);
  }
  for (const { list, skin, isSmall } of groups.values()) {
    if (list.length < 2) { result.push(...list); continue; }
    const first = list[0], mat = first.material.clone();
    mat.color.set('#ffffff'); mat.vertexColors = true;
    const geo = mergeGeos(list.map(m => { m.updateMatrix(); return { geo: m.geometry, matrix: m.matrix, color: m.material.color }; }));
    const merged = new THREE.Mesh(geo, mat);
    merged.castShadow = first.castShadow; merged.receiveShadow = first.receiveShadow; merged.renderOrder = first.renderOrder;
    merged.userData.lodSmall = isSmall;
    if (skin) { // palitan sa listahan ng nagpapalit ng texture (Low/Medium)
      for (const m of list) { const i = skins.findIndex(s => s[0] === m.material); if (i >= 0) skins.splice(i, 1); }
      skins.push([mat, skin[1]]);
    }
    parent.remove(...list);
    for (const m of list) { m.geometry.dispose(); m.material.dispose(); }
    parent.add(merged);
    result.push(merged);
  }
  return result;
}
