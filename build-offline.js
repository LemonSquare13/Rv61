// Gumagawa ng public/offline.js mula sa server.js. Patakbuhin ulit pag binago ang server.js: node build-offline.js
import { readFileSync, writeFileSync } from 'node:fs';
const s = readFileSync('server.js', 'utf8');
const cut = (a, b) => s.slice(s.indexOf(a), s.indexOf(b));
writeFileSync('public/offline.js', `// Auto-generated mula sa server.js, huwag i-edit
const handlers = {};
const wss = { clients: new Set(), on: (_, f) => handlers.connection = f };
${cut('const players = new Map()', '// I-save ang sticker sa file')}
export function localSocket() {
  const on = {};
  const client = { readyState: 0, send: data => setTimeout(() => on.message?.(data)) };
  const peer = { readyState: 1, on: (t, f) => on[t] = f, ping() { this.alive = true; }, terminate() {},
    send: data => setTimeout(() => client.onmessage?.({ data })) };
  setTimeout(() => { client.readyState = 1; wss.clients.add(peer); handlers.connection(peer); client.onopen?.(); });
  return client;
}
`);
