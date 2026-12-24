import re
def sub(f,a,b,n=1):
    s=open(f).read(); assert a in s,(f,a); open(f,'w').write(s.replace(a,b,n))
def cut(f,start,end,new=''):
    s=open(f).read(); i=s.index(start); j=s.index(end,i); open(f,'w').write(s[:i]+new+s[j:])
H='public/index.html'; G='public/game.js'; S='server.js'
# remove games
cut(G,"// ----- Obby course","let audioCtx;","// ----- Sounds -----\n")
cut(G,"let score = 0","// ----- Blocky character","let coyote = 0, buffer = 0;\n\n")
sub(G," if (checkpoint) pos.set(...checkpoint);","")
cut(G,"  const step = joined","  const moving =")
sub(G,"""`${myName}  👥 ${others.size + 1}  🪙 ${score}` + (runStart ? `  ⏱ ${((performance.now() - runStart) / 1000).toFixed(1)}s` : best ? `  🏆 ${best.toFixed(1)}s` : '')""","`${myName}  👥 ${others.size + 1}`")
sub(G,"  clearRun(); score = 0; coins.forEach(c => c.visible = true);\n","")
sub(G,"  clearRun(); endStick();","  endStick();")
sub(G,"pick($('quit'), () => { clearRun(); restartPressed = true; });\n","")
sub(H,'  <button type="button" id="quit">🏁 Ulitin ang obby</button>\n','')
sub(H,'Shift takbo<br>Obby: umakyat mula sa berdeng bloke hanggang sa ginto. Dilaw ang checkpoint. (I-tap ito para isara.)','Shift takbo. Joystick: isagad para tumakbo.')
cut(S,"    if (p && m?.type === 'finish'","    if (p && m?.type === 'leave')")
# joystick run
sub(H,'<button id="run" type="button" aria-pressed="false">Takbo</button>\n','')
s=open(H).read(); s=re.sub(r"\n  (#run|\.touch #run|body\.lobby #run)[^\n]*","",s); s=s.replace("#jump, #run {","#jump {").replace("#use { right:214px; }","#stick.run { border-color:#ffc93c; } #stick.run #knob { background:#ffc93c; }"); open(H,'w').write(s)
cut(G,"$('run').addEventListener","$('jump').addEventListener")
sub(G,"running = false","running = false") if False else None
sub(G,"/ 45, z = (e.clientY - r.top - r.height / 2) / 45;","/ 40, z = (e.clientY - r.top - r.height / 2) / 40;")
sub(G,"  stick.x = x / len; stick.z = z / len;\n","  stick.x = x / len; stick.z = z / len;\n  stick.run = Math.hypot(x, z) >= 1;\n  $('stick').classList.toggle('run', stick.run);\n")
sub(G,"stick.x = stick.z = 0; stick.id = null;","stick.x = stick.z = 0; stick.run = false; stick.id = null; $('stick').classList.remove('run');")
sub(G,"  x += stick.x; z += stick.z;\n","  x += stick.x; z += stick.z;\n  let run = stick.run || keys.ShiftLeft || keys.ShiftRight;\n")
sub(G,"  if (pad) {\n","  if (pad) {\n    if (Math.hypot(pad.axes[0], pad.axes[1]) > 0.97) run = true;\n")
sub(G,"return { x: x / len, z: z / len };","return { x: x / len, z: z / len, run };")
sub(G,"const speed = running || keys.ShiftLeft || keys.ShiftRight ? 10.5 : 7;","const speed = input.run ? 10.5 : 7;")

# video link logic (server)
sub(S,"const video = { src: 'https://streamable.com/e/5nc1lr', playing: false };","""// `at` = seconds already played, `since` = when it last started, so everyone resumes at the same time
const video = { src: 'https://streamable.com/e/5nc1lr', playing: false, n: 0, at: 0, since: 0 };
const position = () => video.at + (video.playing ? (Date.now() - video.since) / 1000 : 0);""")
cut(S,"function embedLink","const videoMessage",r"""function embedLink(text) {
  let u;
  try { u = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`); } catch { return null; }
  const host = u.hostname.toLowerCase().replace(/^(www|m|music)\./, ''), parts = u.pathname.split('/').filter(Boolean);
  if (host === 'streamable.com') {
    const code = ['e', 's', 'o'].includes(parts[0]) ? parts[1] : parts[0];
    return /^[a-z0-9]+$/i.test(code || '') ? { src: `https://streamable.com/e/${code}`, at: 0 } : null;
  }
  let id;
  if (host === 'youtu.be') id = parts[0];
  else if (host === 'youtube.com' || host === 'youtube-nocookie.com')
    id = ['shorts', 'live', 'embed'].includes(parts[0]) ? parts[1] : u.searchParams.get('v');
  if (!/^[\w-]{11}$/.test(id || '')) return null;
  const t = (u.searchParams.get('t') || u.searchParams.get('start') || '').match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/);
  return { src: `https://www.youtube.com/embed/${id}`, at: t ? (+t[1] || 0) * 3600 + (+t[2] || 0) * 60 + (+t[3] || 0) : 0 };
}
""")
sub(S,"JSON.stringify({ type: 'video', ...video })","JSON.stringify({ type: 'video', src: video.src, playing: video.playing, n: video.n, at: Math.floor(position()) })")
cut(S,"      if (Date.now() - (ws.lastVideo || 0) < 1000) return;","      for (const c of wss.clients)","""      const reply = (ok, text) => ws.send(JSON.stringify({ type: 'link', ok, text }));
      if (Date.now() - (ws.lastVideo || 0) < 1000) return m.action === 'set' && reply(false, 'Sandali lang, subukan ulit');
      if (m.action === 'set') {
        const found = embedLink(String(m.url).trim().slice(0, 300));
        if (!found) return reply(false, 'Hindi ito gumaganang YouTube o Streamable link');
        Object.assign(video, found, { playing: true, since: Date.now(), n: video.n + 1 });
        reply(true, 'Naipasok ang video');
      } else {
        video.at = position();
        video.playing = !video.playing;
        video.since = Date.now();
      }
      ws.lastVideo = Date.now();
""")
sub(S,"if (!players.size) video.playing = false;","if (!players.size) { video.at = position(); video.playing = false; }")

# client
cut(G,"  const src = v.playing ?","}\nfunction updateScreen","""  // Reload only when the video changes or starts again
  const key = v.playing ? `${v.src}#${v.n}` : '';
  if (key === (tv.dataset.key || '')) return;
  tv.dataset.key = key;
  if (!key) return tv.removeAttribute('src');
  const start = v.src.includes('youtube') ? `&start=${v.at || 0}` : '';
  tv.src = `${v.src}?autoplay=1&playsinline=1${start}`;
""")
sub(G,"if (m.type === 'video') return setVideo(m);","""if (m.type === 'video') return setVideo(m);
    if (m.type === 'link') {
      toast(m.text);
      if (m.ok) { link.value = ''; link.blur(); menuOpen = false; }
      return;
    }""")
sub(G,"  if (link.value.trim()) send({ type: 'video', action: 'set', url: link.value });\n  link.value = ''; link.blur(); menuOpen = false;\n","""  if (!link.value.trim()) return toast('I-paste muna ang link');
  if (ws?.readyState !== 1) return toast('Walang koneksyon, subukan ulit');
  send({ type: 'video', action: 'set', url: link.value.trim() });
""")
# open the video panel from the menu too, not only beside the screen
sub(G,"  if (!near) menuOpen = false;\n","  if (!joined) menuOpen = false;\n")
sub(G,"dock.hidden = !(near && (menuOpen || touching));","dock.hidden = !(menuOpen || (near && touching));")
sub(G,"pick($('again')","""pick($('videoBtn'), () => { menuOpen = true; setTouch(false); });
pick($('closeDock'), () => menuOpen = false);
$('pasteBtn').addEventListener('click', async () => {
  try { link.value = (await navigator.clipboard.readText()).trim(); }
  catch { link.focus(); toast('Pindutin nang matagal ang kahon para mag-paste'); }
});
pick($('again')""")
sub(H,'<button type="button" id="howto">','<button type="button" id="videoBtn">📺 Maglagay ng video</button>\n  <button type="button" id="howto">')
sub(H,'<form id="linkform">','<form id="linkform"><button type="button" id="pasteBtn" aria-label="I-paste">📋</button>')
sub(H,'maxlength="200"','maxlength="300"')
sub(H,'Streamable o YouTube link"','YouTube o Streamable link"')
sub(H,'</nav>\n<div id="hud">','<button id="closeDock" type="button">✖ Isara</button>\n</nav>\n<div id="hud">')
sub(H,'</style>\n<body',"  #dock #closeDock { min-height:40px; }\n  body.lobby #videoBtn { display:none; }\n</style>\n<body")
s=open(H).read().replace('World v14','World v15'); open(H,'w').write(s)
