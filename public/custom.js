// Costume (custom) emote: pagpapakita at pag-play lang. Lahat ang nakakagamit sa Emote.
// Ilang segundo ang tahimik sa umpisa ng sound (karaniwan sa mp3), para laktawan
export function silentLead(buffer) {
  const tracks = Array.from({ length: buffer.numberOfChannels }, (_, i) => buffer.getChannelData(i));
  let peak = 0;
  for (const t of tracks) for (let i = 0; i < t.length; i++) peak = Math.max(peak, Math.abs(t[i]));
  if (!peak) return 0;
  let first = buffer.length;
  for (const t of tracks) for (let i = 0; i < first; i++) if (Math.abs(t[i]) > peak * 0.03) first = i;
  return Math.max(0, first / buffer.sampleRate - 0.005);
}

// Haba ng bawat frame (ms) ng GIF o animated WebP
export function frameTimes(b) {
  const out = [], u = i => b[i] | b[i + 1] << 8;
  if (b[0] === 0x52) { // WebP
    for (let i = 12; i + 8 <= b.length;) {
      const size = (u(i + 4) | u(i + 6) << 16) >>> 0;
      if (b[i] === 65 && b[i + 1] === 78 && b[i + 2] === 77 && b[i + 3] === 70) out.push((u(i + 20) | b[i + 22] << 16) || 100);
      i += 8 + size + (size & 1);
    }
  } else { // GIF
    const table = f => f & 128 ? 3 << ((f & 7) + 1) : 0, skip = i => { while (b[i]) i += b[i] + 1; return i + 1; };
    let i = 13 + table(b[10]), delay = 0;
    while (i < b.length && b[i] !== 0x3b) {
      if (b[i] === 0x21) { if (b[i + 1] === 0xf9) delay = u(i + 4) * 10; i = skip(i + 2); }
      else if (b[i] === 0x2c) { out.push(delay > 10 ? delay : 100); delay = 0; i = skip(i + 11 + table(b[i + 9])); }
      else break;
    }
  }
  return out;
}
const bytes = data => Uint8Array.from(atob(data.slice(data.indexOf(',') + 1)), c => c.charCodeAt(0));

export function createCustomEmotes({ send, tap, toast, stickers }) {
  let changed = () => {};
  const list = new Map(); // cid -> { item, button, still }
  const sounds = new Map(); // player id -> { audio, timer }
  // Web Audio: naka-decode na agad ang sound kaya walang delay pag pinindot
  const ctx = new AudioContext();
  // Kailangan ng tap bago payagan ng phone ang sound; tahimik na buffer ang pambukas (lalo sa iPhone)
  const unlock = () => {
    if (ctx.state === 'running') return;
    ctx.resume().catch(() => {});
    const quiet = ctx.createBufferSource(); quiet.buffer = ctx.createBuffer(1, 1, 22050); quiet.connect(ctx.destination); quiet.start();
  };
  for (const type of ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown']) addEventListener(type, unlock, true);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) ctx.resume().catch(() => {}); });
  const decode = async data => {
    if (!data) return null;
    const raw = atob(data.slice(data.indexOf(',') + 1));
    try { return await ctx.decodeAudioData(Uint8Array.from(raw, c => c.charCodeAt(0)).buffer); } catch { return null; }
  };
  const panel = document.getElementById('emotes');
  const el = (tag, props = {}) => Object.assign(document.createElement(tag), props);
  const read = file => new Promise((ok, fail) => {
    const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = fail; r.readAsDataURL(file);
  });
  const style = el('style', { textContent: `
    #emotes { max-height:calc(100dvh - 76px); overflow-y:auto; }
    #emotes .custom { display:grid; justify-items:center; gap:2px; padding:4px; max-width:130px; }
    #emotes .custom img { width:56px; height:56px; object-fit:contain; }
    #emotes .custom span { max-width:100%; overflow:hidden; white-space:nowrap; text-overflow:ellipsis; }
` });

  // Unang frame lang = picture na hindi gumagalaw
  const firstFrame = src => new Promise(ok => {
    const pic = new Image();
    pic.onload = () => {
      const c = el('canvas', { width: 112, height: 112 });
      const k = Math.min(112 / pic.width, 112 / pic.height), w = pic.width * k, h = pic.height * k;
      c.getContext('2d').drawImage(pic, (112 - w) / 2, (112 - h) / 2, w, h);
      ok(c.toDataURL());
    };
    pic.onerror = () => ok('');
    pic.src = src;
  });

  function remove(cid) {
    const e = list.get(cid);
    if (!e) return;
    e.button.remove(); list.delete(cid); changed();
  }

  function stop(id) {
    const s = sounds.get(id);
    if (!s) return;
    clearTimeout(s.timer); s.end(); sounds.delete(id);
  }

  document.head.append(style);

  return {
    remove,
    decode, read, entries: () => [...list],
    watch(fn) { changed = fn; fn(); },
    stop,
    names: () => [...list].map(([cid, e]) => [cid, e.item.name]),
    async set(item) { // bago o binagong emote: awtomatikong nasa emotan
      let e = list.get(item.cid);
      if (!e) {
        const button = el('button', { type: 'button', className: 'custom' });
        button.append(el('img', { alt: '' }), el('span'));
        e = { button, still: '' };
        list.set(item.cid, e);
        panel.append(button);
        tap(button, () => send({ type: 'emote', emote: `c:${item.cid}` })); // hindi gumagalaw ang picture
      }
      e.item = item;
      if (e.snd !== item.snd) { e.snd = item.snd; e.buffer = null; e.ready = decode(item.snd).then(buffer => {
        if (e.snd !== item.snd) return;
        e.buffer = buffer; e.skip = buffer ? silentLead(buffer) : 0;
      }); }
      e.times ||= frameTimes(bytes(item.img));
      e.button.lastChild.textContent = item.name;
      e.still ||= await firstFrame(item.img);
      e.button.firstChild.src = e.still;
      changed();
    },
    length: cid => list.get(cid)?.item.ms || 0,
    play(id, cid) {
      const e = list.get(cid), item = e?.item;
      stop(id);
      if (!item) return;
      stickers.play(id, item.img, item.ms, item.ve ? { from: item.vs, to: item.ve, times: e.times } : null);
      const from = item.se ? item.ss / 1000 : e.skip || 0, length = item.se ? (item.se - item.ss) / 1000 : undefined;
      if (!item.snd) return;
      const playing = { end: () => {} };
      sounds.set(id, playing);
      playing.timer = setTimeout(() => stop(id), Math.min(item.ms, length ? length * 1000 : item.ms));
      e.ready.then(async () => { // hintayin munang ma-decode at magising ang audio
        if (ctx.state !== 'running') await Promise.race([ctx.resume().catch(() => {}), new Promise(ok => setTimeout(ok, 300))]);
        if (sounds.get(id) !== playing) return;
        if (ctx.state !== 'running') toast('I-tap ang screen para marinig ang sound ng emote');
        if (e.buffer) {
          const source = ctx.createBufferSource();
          source.buffer = e.buffer; source.connect(ctx.destination);
          source.start(0, from, length);
          playing.end = () => source.stop();
        } else { // kung hindi ma-decode ng browser
          const audio = new Audio(item.snd);
          audio.currentTime = from;
          audio.play().catch(() => toast('Na-block ng phone ang sound. I-tap ang screen.'));
          playing.end = () => audio.pause();
        }
      });
    },
  };
}
