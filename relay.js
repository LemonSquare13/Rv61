// Experimental: YouTube -> server -> iisang player (ang naka-Mod Menu na may RELAY_KEY). Server lang ito, wala sa offline.
import { execFile } from 'node:child_process';
import { Readable } from 'node:stream';
import { existsSync } from 'node:fs';
import { writeFile, rename } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const NAME = { win32: 'yt-dlp.exe', darwin: 'yt-dlp_macos', linux: 'yt-dlp_linux' }[process.platform];
const BIN = process.env.YTDLP || fileURLToPath(new URL(process.platform === 'win32' ? './yt-dlp.exe' : './yt-dlp', import.meta.url));
let downloading;
// Kusang dina-download ang yt-dlp sa unang gamit
const ready = () => !NAME && !process.env.YTDLP ? Promise.reject(new Error(`Hindi suportado ang relay sa ${process.platform}`)) : existsSync(BIN) ? Promise.resolve() : downloading ||= (async () => {
  console.log('Dina-download ang yt-dlp…');
  const res = await fetch(`https://github.com/yt-dlp/yt-dlp/releases/latest/download/${NAME}`);
  if (!res.ok) throw new Error(`Hindi ma-download ang yt-dlp: HTTP ${res.status}`);
  await writeFile(`${BIN}.part`, Buffer.from(await res.arrayBuffer()), { mode: 0o755 });
  await rename(`${BIN}.part`, BIN);
})().finally(() => downloading = null);
const cache = new Map(); // id -> { at, url }
const resolve = id => new Promise((ok, no) => {
  const hit = cache.get(id);
  if (hit && Date.now() - hit.at < 3600000) return ok(hit.url);
  execFile(BIN, ['--no-playlist', '--js-runtimes', `node:${process.execPath}`, '-f', '18/b[ext=mp4][vcodec!=none][acodec!=none]',
    '-g', `https://www.youtube.com/watch?v=${id}`], { timeout: 60000 }, (error, out, err) => {
    if (error) return no(new Error(String(err || error.message).trim().split('\n').pop().slice(0, 200)));
    const url = out.trim().split('\n')[0];
    cache.set(id, { at: Date.now(), url });
    ok(url);
  });
});

const PAGE = `<!doctype html><meta charset="utf-8"><style>html,body,video{margin:0;width:100%;height:100%;background:#000}p{position:fixed;inset:0;margin:auto;height:2em;color:#fff;font:20px sans-serif;text-align:center}</style>
<video playsinline autoplay></video><p>Kinukuha ng server ang video…</p><script>
const q = new URLSearchParams(location.search), v = document.querySelector('video'), p = document.querySelector('p');
const paused = () => q.get('paused') === '1';
const play = () => v.play().catch(() => { v.muted = true; v.play().catch(() => {}); });
v.src = '/relay?t=' + q.get('t') + '&v=' + q.get('v');
v.onloadedmetadata = () => { v.currentTime = Number(q.get('start')) || 0; p.hidden = true; paused() ? v.pause() : play(); };
v.onerror = async () => { p.hidden = false; const r = await fetch(v.src, { headers: { Range: 'bytes=0-1' } }); p.textContent = r.ok ? 'Hindi ma-play ang video' : await r.text(); };
const tell = () => parent.postMessage(JSON.stringify({ event: 'infoDelivery', info: { currentTime: v.currentTime, duration: v.duration || 0 } }), location.origin);
v.ontimeupdate = tell;
addEventListener('message', e => {
  if (e.origin !== location.origin) return;
  const d = JSON.parse(e.data), a = d.args?.[0];
  if (d.event === 'listening') tell();
  else if (d.func === 'playVideo') play();
  else if (d.func === 'pauseVideo') v.pause();
  else if (d.func === 'seekTo') v.currentTime = a;
  else if (d.func === 'setVolume') v.volume = a / 100;
  else if (d.func === 'mute') v.muted = true;
  else if (d.func === 'unMute') v.muted = false;
});
</script>`;

// allowed(token, id): may hawak ba ng token na ito, at ito ba ang video na nasa TV
export async function relay(req, res, allowed) {
  const u = new URL(req.url, 'http://x'), token = u.searchParams.get('t'), id = u.searchParams.get('v') || '';
  if (!/^[\w-]{11}$/.test(id) || !allowed(token, id)) { res.writeHead(403); return res.end('Bawal'); }
  if (u.pathname === '/relay-player') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    return res.end(PAGE);
  }
  const abort = new AbortController();
  res.on('close', () => abort.abort());
  try {
    const up = await fetch((await ready(), await resolve(id)), { headers: req.headers.range ? { Range: req.headers.range } : {}, signal: abort.signal });
    if (!up.ok) { cache.delete(id); throw new Error(`YouTube: HTTP ${up.status}`); }
    const head = { 'Cache-Control': 'no-store' };
    for (const name of ['content-type', 'content-length', 'content-range', 'accept-ranges']) if (up.headers.get(name)) head[name] = up.headers.get(name);
    res.writeHead(up.status, head);
    Readable.fromWeb(up.body).on('error', () => res.destroy()).pipe(res);
  } catch (error) {
    console.log('Relay:', error.message);
    if (!res.headersSent) res.writeHead(502, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end(error.message);
  }
}
