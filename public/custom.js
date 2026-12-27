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

export function createCustomEmotes({ send, tap, toast, modMenu, draggable, stickers }) {
  const list = new Map(); // cid -> { item, button, still }
  const sounds = new Map(); // player id -> { audio, timer }
  // Web Audio: naka-decode na agad ang sound kaya walang delay pag pinindot
  const ctx = new AudioContext();
  for (const type of ['pointerdown', 'pointerup', 'keydown']) addEventListener(type, () => { if (ctx.state !== 'running') ctx.resume(); }, true);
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
  const mark = () => { for (const i of [img, snd]) i.parentElement.classList.toggle('on', !!i.value); };
  img.addEventListener('change', mark); snd.addEventListener('change', mark);
  const head = el('div', { className: 'head' }), title = el('span');
  head.append(title, close);
  box.append(head, name, picks, time, add, saved);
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
      send({ type: 'custom', name: name.value.trim() || 'Emote', img: await read(i), snd: s ? await read(s) : '', ms: Number(ms.value) });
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
    clearTimeout(e.timer); e.button.remove(); list.delete(cid); renderSaved();
  }

  function stop(id) {
    const s = sounds.get(id);
    if (!s) return;
    clearTimeout(s.timer); s.end(); sounds.delete(id);
  }

  return {
    remove,
    stop,
    async set(item) { // bago o binagong emote: awtomatikong nasa emotan
      let e = list.get(item.cid);
      if (!e) {
        const button = el('button', { type: 'button', className: 'custom' });
        button.append(el('img', { alt: '' }), el('span'));
        e = { button, still: '' };
        list.set(item.cid, e);
        panel.append(button);
        tap(button, () => { // dito lang gagalaw ang picture
          const pic = button.firstChild;
          clearTimeout(e.timer);
          pic.src = e.item.img;
          e.timer = setTimeout(() => pic.src = e.still, e.item.ms);
          send({ type: 'emote', emote: `c:${item.cid}` });
        });
      }
      e.item = item;
      if (e.snd !== item.snd) { e.snd = item.snd; e.buffer = null; decode(item.snd).then(buffer => {
        if (e.snd !== item.snd) return;
        e.buffer = buffer; e.skip = buffer ? silentLead(buffer) : 0;
      }); }
      e.button.lastChild.textContent = item.name;
      e.still ||= await firstFrame(item.img);
      e.button.firstChild.src = e.still;
      renderSaved();
    },
    play(id, cid) {
      const e = list.get(cid), item = e?.item;
      stop(id);
      if (!item) return;
      stickers.play(id, item.img, item.ms);
      if (!item.snd) return;
      let end;
      if (e.buffer) {
        const source = ctx.createBufferSource();
        source.buffer = e.buffer; source.connect(ctx.destination);
        if (ctx.state !== 'running') ctx.resume();
        source.start(0, e.skip);
        end = () => source.stop();
      } else { // kung hindi ma-decode ng browser
        const audio = new Audio(item.snd);
        audio.play().catch(() => {});
        end = () => audio.pause();
      }
      sounds.set(id, { end, timer: setTimeout(() => stop(id), item.ms) });
    },
  };
}
