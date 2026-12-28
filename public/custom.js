// Costume (custom) emote: si Marvin ang gumagawa sa Mod Menu, lahat ang nakakagamit sa Emote
const MAX_IMG = 1024 * 1024, MAX_SND = 250 * 1024;

// Ilang segundo ang tahimik sa umpisa ng sound (karaniwan sa mp3), para laktawan
function silentLead(buffer) {
  const tracks = Array.from({ length: buffer.numberOfChannels }, (_, i) => buffer.getChannelData(i));
  let peak = 0;
  for (const t of tracks) for (let i = 0; i < t.length; i++) peak = Math.max(peak, Math.abs(t[i]));
  if (!peak) return 0;
  let first = buffer.length;
  for (const t of tracks) for (let i = 0; i < first; i++) if (Math.abs(t[i]) > peak * 0.03) first = i;
  return Math.max(0, first / buffer.sampleRate - 0.005);
}

// Haba ng bawat frame (ms) ng GIF o animated WebP
function frameTimes(b) {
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

export function createCustomEmotes({ send, tap, toast, modMenu, draggable, stickers }) {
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
  const style = el('style', { textContent: `
    #emotes { max-height:calc(100dvh - 76px); overflow-y:auto; }
    #emotes .custom { display:grid; justify-items:center; gap:2px; padding:4px; max-width:130px; }
    #emotes .custom img { width:56px; height:56px; object-fit:contain; }
    #emotes .custom span { max-width:100%; overflow:hidden; white-space:nowrap; text-overflow:ellipsis; }
    #customMenu { position:fixed; left:220px; top:122px; z-index:6; overflow-y:auto; max-height:calc(100dvh - 130px); background:#131b34; color:#eef1fb; border:1px solid #ffffff24; border-radius:16px; padding:8px; font:600 13px sans-serif; }
    #customMenu[hidden] { display:none; }
    #customMenu div { position:static; margin:0; padding:0; border:0; border-radius:0; background:none; }
    #customMenu .grab { display:block; padding:6px 4px; touch-action:none; cursor:move; }
    #customMenu .box { display:grid; gap:8px; width:240px; max-width:calc(100vw - 40px); }
    #customMenu .head { display:grid; grid-template-columns:1fr auto; align-items:center; }
    #customMenu input { min-width:0; width:100%; box-sizing:border-box; font:inherit; color:#fff; background:#0a0f21; border:1px solid #ffffff24; border-radius:8px; padding:6px; }
    #customMenu input[type=range] { padding:0; border:0; background:none; accent-color:#ffc93c; }
    #customMenu button { min-height:36px; border:0; border-radius:10px; background:#27325a; color:#fff; font:inherit; }
    #customMenu button.close { background:none; min-width:32px; }
    #customMenu button.add { background:#ffc93c; font-size:18px; }
    #customMenu .pair { display:grid; grid-template-columns:1fr 1fr; gap:8px; }
    #customMenu .pick { position:relative; display:grid; place-items:center; height:48px; font-size:22px; border:1px dashed #ffffff55; border-radius:10px; }
    #customMenu .pick input { position:absolute; inset:0; height:100%; opacity:0; }
    #customMenu .pick.on { border:2px solid #22c55e; background:#22c55e33; }
    #customMenu .time { display:grid; grid-template-columns:auto 1fr 68px; gap:6px; align-items:center; }
    #customMenu .row { display:grid; grid-template-columns:36px 1fr 68px 36px; gap:4px; align-items:center; }
    #customMenu .row img { width:36px; height:36px; object-fit:contain; }
    body.touchtv #customMenu { pointer-events:auto; }` });

  const open = el('button', { type: 'button', textContent: '🕺 Costume emote', className: 'switch' });
  open.setAttribute('role', 'switch'); open.setAttribute('aria-checked', 'false');
  const menu = el('div', { id: 'customMenu', hidden: true });
  const box = el('div', { className: 'box' }), saved = el('div', { className: 'box' });
  const name = el('input', { maxLength: 16, placeholder: 'Pangalan' });
  const img = el('input', { type: 'file', accept: 'image/webp,image/gif,.webp,.gif' });
  const snd = el('input', { type: 'file', accept: 'audio/*' });
  const ms = el('input', { type: 'number', min: 200, max: 10000, step: 1, value: 3000 });
  const slide = el('input', { type: 'range', min: 200, max: 10000, step: 100, value: 3000 });
  slide.oninput = () => ms.value = slide.value;
  ms.oninput = () => slide.value = ms.value;
  const add = el('button', { type: 'button', textContent: '➕', className: 'add', title: 'Idagdag sa emotan', ariaLabel: 'Idagdag sa emotan' });
  const close = el('button', { type: 'button', textContent: '✕', className: 'close', ariaLabel: 'Isara' });
  // Icon na lang ang file picker; nagiging berde pag may napili na
  const pick = (icon, hint, input) => { const l = el('label', { className: 'pick', textContent: icon, title: hint }); input.ariaLabel = hint; l.append(input); return l; };
  const picks = el('div', { className: 'pair' }), time = el('div', { className: 'time' });
  picks.append(pick('🖼️', 'Animation (.webp o .gif, hanggang 1 MB)', img), pick('🔊', 'Sound (hanggang 250 KB, pwedeng wala)', snd));
  ms.ariaLabel = slide.ariaLabel = 'Haba sa millisecond';
  time.append(el('span', { textContent: '⏱️' }), slide, ms);
  // Start at stop (segundo) ng video at ng sound; lumalabas pag may napiling file
  const cut = label => {
    const line = el('div'), text = el('span');
    const [a, z] = ['simula', 'dulo'].map(w => el('input', { type: 'range', min: 0, step: 10, value: 0, ariaLabel: `${label} ${w}` }));
    line.append(text, a, z); line.hidden = true;
    const c = { line, a, z,
      show() { text.textContent = `${label} (haba ${(a.max / 1000).toFixed(2)}s): ${(a.value / 1000).toFixed(2)}s hanggang ${(z.value / 1000).toFixed(2)}s`; },
      set(len, from = 0) { line.hidden = !len; a.max = z.max = Math.ceil(len / 10) * 10; a.value = from; z.value = z.max; c.show(); fit(); } };
    a.oninput = () => { if (+a.value > +z.value - 100) a.value = z.value - 100; c.show(); fit(); };
    z.oninput = () => { if (+z.value < +a.value + 100) z.value = +a.value + 100; c.show(); fit(); };
    return c;
  };
  const cuts = [cut('🎞️ Video'), cut('🔊 Sound')], [vid, aud] = cuts;
  // kusang itinutugma ang haba ng emote sa mas mahaba sa dalawa (pwede pang baguhin)
  const fit = () => {
    const len = Math.max(...cuts.map(c => c.line.hidden ? 0 : c.z.value - c.a.value));
    if (len) ms.value = slide.value = Math.min(10000, Math.max(200, Math.round(len)));
  };
  img.addEventListener('change', async () => {
    const f = img.files[0];
    vid.set(f ? frameTimes(new Uint8Array(await f.arrayBuffer())).reduce((x, y) => x + y, 0) : 0);
  });
  snd.addEventListener('change', async () => {
    const f = snd.files[0], buffer = f ? await decode(await read(f)) : null;
    aud.set(buffer ? buffer.duration * 1000 : 0, buffer ? Math.floor(silentLead(buffer) * 100) * 10 : 0);
  });
  const mark = () => { for (const i of [img, snd]) i.parentElement.classList.toggle('on', !!i.value); };
  img.addEventListener('change', mark); snd.addEventListener('change', mark);
  const head = el('div', { className: 'head' }), title = el('span');
  head.append(title, close);
  box.append(head, name, picks, ...cuts.map(c => c.line), time, add, saved);
  menu.append(box);
  document.head.append(style);
  document.body.append(menu);
  open.classList.add('opens');
  modMenu.querySelector('[data-mod-pane="tools"]').append(open);
  draggable(menu, 'Costume emote', 'customMenuAt', title);
  tap(open, () => menu.hidden = !menu.hidden);
  tap(close, () => menu.hidden = true);
  // sumusunod ang on/off ng switch kahit saan isinara ang menu
  new MutationObserver(() => open.setAttribute('aria-checked', String(!menu.hidden))).observe(menu, { attributeFilter: ['hidden'] });

  const read = file => new Promise((ok, fail) => {
    const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = fail; r.readAsDataURL(file);
  });
  add.addEventListener('click', async () => {
    const i = img.files[0], s = snd.files[0];
    if (!i) return toast('Pumili muna ng animation (.webp o .gif)');
    if (i.size > MAX_IMG) return toast('Masyadong malaki ang animation (hanggang 1 MB)');
    if (s && s.size > MAX_SND) return toast('Masyadong malaki ang sound (hanggang 250 KB)');
    try {
      send({ type: 'custom', name: name.value.trim() || 'Emote', img: await read(i), snd: s ? await read(s) : '', ms: Number(ms.value),
        ...(vid.line.hidden ? {} : { vs: +vid.a.value, ve: +vid.z.value }),
        ...(s && !aud.line.hidden ? { ss: +aud.a.value, se: +aud.z.value } : {}) });
      for (const c of cuts) c.line.hidden = true;
      name.value = img.value = snd.value = '';
    } catch { toast('Hindi mabasa ang file'); }
    mark();
  });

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

  function renderSaved() {
    saved.replaceChildren(...[...list].map(([cid, e]) => {
      const row = el('div', { className: 'row' });
      const time = el('input', { type: 'number', min: 200, max: 10000, value: e.item.ms, title: 'Millisecond' });
      time.onchange = () => send({ type: 'customms', cid, ms: Number(time.value) });
      const del = el('button', { type: 'button', textContent: '🗑️', title: 'Tanggalin' });
      del.onclick = () => send({ type: 'customdel', cid });
      row.append(el('img', { src: e.still, alt: '' }), el('span', { textContent: e.item.name }), time, del);
      return row;
    }));
  }

  function remove(cid) {
    const e = list.get(cid);
    if (!e) return;
    e.button.remove(); list.delete(cid); renderSaved();
  }

  function stop(id) {
    const s = sounds.get(id);
    if (!s) return;
    clearTimeout(s.timer); s.end(); sounds.delete(id);
  }

  return {
    remove,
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
      renderSaved();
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
