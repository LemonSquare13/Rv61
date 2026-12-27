// Video sticker (animated WebP) sa taas ng ulo.
// Totoong <img> na nakapatong sa 3D screen, dahil unang frame lang ang kayang iguhit ng canvas.
const SHOW_MS = 4000; // gaano katagal nakalabas
const SIZE = 1.6;     // laki sa mundo (isang block = 1)
const HEIGHT = 3.25;  // taas mula paa, lampas sa pangalan
export const MAX_BYTES = 1024 * 1024;

export function createStickers({ camera, view, bodyOf }) {
  const layer = document.createElement('div');
  layer.id = 'stickers';
  // kailangang burahin ang itsura ng pangkalahatang "div" sa index.html, kung hindi puting takip ito sa buong screen
  layer.style.cssText = 'position:fixed;inset:0;overflow:hidden;pointer-events:none;z-index:1;margin:0;padding:0;border:0;border-radius:0;background:none';
  document.body.append(layer);
  const shown = new Map(); // player id -> { img, url, until }
  const head = camera.position.clone();
  let blob = null;

  function stop(id) {
    const s = shown.get(id);
    if (!s) return;
    s.img.remove(); URL.revokeObjectURL(s.url); shown.delete(id);
  }
  return {
    stop,
    set(data) {
      for (const id of [...shown.keys()]) stop(id);
      if (!data) return void (blob = null);
      const raw = atob(data.slice(data.indexOf(',') + 1));
      blob = new Blob([Uint8Array.from(raw, c => c.charCodeAt(0))], { type: 'image/webp' });
    },
    play(id, data, ms = SHOW_MS) { // data = sariling animation ng costume emote
      if (!data && !blob) return;
      stop(id);
      const img = new Image(), url = data ? '' : URL.createObjectURL(blob); // bagong URL = simula ulit ang animation
      img.src = url || data; img.alt = '';
      img.style.cssText = 'position:absolute;left:0;top:0;object-fit:contain;object-position:bottom;display:none';
      layer.append(img);
      shown.set(id, { img, url, until: performance.now() + ms });
    },
    update() {
      if (!shown.size) return;
      const now = performance.now(), w = view.clientWidth, h = view.clientHeight;
      camera.updateMatrixWorld();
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
        if (!visible) continue;
        const px = Math.min(220, Math.max(28, SIZE * camera.projectionMatrix.elements[5] * h / 2 / depth));
        s.img.style.width = s.img.style.height = `${px}px`;
        s.img.style.transform = `translate(${(head.x + 1) / 2 * w - px / 2}px, ${(1 - head.y) / 2 * h - px}px)`;
      }
    },
  };
}
