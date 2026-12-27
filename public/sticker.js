import * as THREE from './three.js';
// Animation ng costume emote (WebP/GIF) sa taas ng ulo.
// Totoong <img> na nakapatong sa 3D screen, dahil unang frame lang ang kayang iguhit ng canvas.
const SIZE = 1.6;     // laki sa mundo (isang block = 1)
const HEIGHT = 3.25;  // taas mula paa, lampas sa pangalan

export function createStickers({ camera, view, scene, bodyOf, ignore }) {
  const layer = document.createElement('div');
  layer.id = 'stickers';
  // kailangang burahin ang itsura ng pangkalahatang "div" sa index.html, kung hindi puting takip ito sa buong screen
  layer.style.cssText = 'position:fixed;inset:0;overflow:hidden;pointer-events:none;z-index:1;margin:0;padding:0;border:0;border-radius:0;background:none';
  document.body.append(layer);
  const shown = new Map(); // player id -> { img, until, open, checkAt }
  const head = camera.position.clone(), forward = camera.position.clone();
  const ray = new THREE.Raycaster(), at = new THREE.Vector2();
  const GRID = 5; // 5x5 na piraso: ang natatakpan lang ang nawawala
  let solid = [], solidAt = 0;

  // Mga puwedeng tumakip: nakikitang mesh na hindi see-through at hindi masyadong maliit
  function collect() {
    const skip = new Set([camera, ...ignore()]);
    solid = [];
    (function walk(o) {
      if (!o.visible || skip.has(o)) return;
      if (o.isMesh && !o.isInstancedMesh && [o.material].flat().every(m => !m.transparent && m.depthWrite)) {
        if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
        if (o.geometry.boundingSphere.radius * Math.max(o.scale.x, o.scale.y, o.scale.z) >= 0.4) solid.push(o);
      }
      o.children.forEach(walk);
    })(scene);
  }

  // Isang bit kada piraso: true = walang nakaharang mula sa camera
  function look(left, top, px, depth, w, h) {
    camera.getWorldDirection(forward);
    return Array.from({ length: GRID * GRID }, (_, i) => {
      at.set((left + (i % GRID + 0.5) * px / GRID) / w * 2 - 1, 1 - (top + (Math.floor(i / GRID) + 0.5) * px / GRID) / h * 2);
      ray.setFromCamera(at, camera);
      ray.far = Math.max(0, depth / ray.ray.direction.dot(forward) - 0.3);
      return !ray.intersectObjects(solid, false).length;
    });
  }

  function stop(id) {
    shown.get(id)?.img.remove();
    shown.delete(id);
  }
  // Iginuguhit ang mga frame mula clip.from hanggang clip.to, paulit-ulit
  async function animate(id, s, data, { from, to, times }) {
    try {
      const raw = Uint8Array.from(atob(data.slice(data.indexOf(',') + 1)), c => c.charCodeAt(0));
      const decoder = new ImageDecoder({ data: raw, type: data.slice(5, data.indexOf(';')) });
      await decoder.completed;
      const start = performance.now(), g = s.img.getContext('2d');
      let last = -1;
      while (shown.get(id) === s) {
        let t = from + (performance.now() - start) % Math.max(1, to - from), i = 0;
        while (i < times.length - 1 && t >= times[i]) t -= times[i++];
        if (i !== last) {
          const { image } = await decoder.decode({ frameIndex: i });
          if (last < 0) { s.img.width = image.displayWidth; s.img.height = image.displayHeight; }
          g.clearRect(0, 0, s.img.width, s.img.height); g.drawImage(image, 0, 0); image.close();
          last = i;
        }
        await new Promise(requestAnimationFrame);
      }
      decoder.close();
    } catch (error) { console.log('Costume emote:', error.message); }
  }
  return {
    stop,
    play(id, data, ms, clip) {
      stop(id);
      const cutting = clip && window.ImageDecoder;
      const img = cutting ? document.createElement('canvas') : new Image();
      if (!cutting) { img.src = data; img.alt = ''; }
      img.style.cssText = 'position:absolute;left:0;top:0;object-fit:contain;object-position:bottom;display:none';
      layer.append(img);
      const s = { img, until: performance.now() + ms, open: null, checkAt: 0 };
      shown.set(id, s);
      if (cutting) animate(id, s, data, clip);
    },
    update() {
      if (!shown.size) return;
      const now = performance.now(), w = view.clientWidth, h = view.clientHeight;
      camera.updateMatrixWorld();
      if (now >= solidAt) { solidAt = now + 500; collect(); }
      for (const [id, s] of shown) {
        const body = bodyOf(id);
        if (!body || now > s.until) { stop(id); continue; }
        head.setFromMatrixPosition(body.matrixWorld);
        head.y += HEIGHT;
        head.applyMatrix4(camera.matrixWorldInverse);
        const depth = -head.z;
        head.applyMatrix4(camera.projectionMatrix);
        const visible = body.visible && depth > 0.5 && Math.abs(head.x) < 1.5 && Math.abs(head.y) < 1.5;
        s.img.style.display = visible ? '' : 'none';
        if (!visible) { s.checkAt = 0; continue; }
        const px = Math.min(220, Math.max(28, SIZE * camera.projectionMatrix.elements[5] * h / 2 / depth));
        const left = (head.x + 1) / 2 * w - px / 2, top = (1 - head.y) / 2 * h - px;
        s.img.style.width = s.img.style.height = `${px}px`;
        s.img.style.transform = `translate(${left}px, ${top}px)`;
        if (now >= s.checkAt) { s.checkAt = now + 66; s.open = look(left, top, px, depth, w, h); }
        const cell = px / GRID;
        s.img.style.visibility = s.open.some(Boolean) ? '' : 'hidden';
        s.img.style.clipPath = s.open.every(Boolean) ? '' : `path("${s.open.map((ok, i) =>
          ok ? `M${(i % GRID) * cell} ${Math.floor(i / GRID) * cell}h${cell}v${cell}h${-cell}z` : '').join('')}")`;
      }
    },
  };
}
