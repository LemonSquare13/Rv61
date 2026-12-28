// Itinataas ng 1 ang bersyon sa LAHAT ng lugar nang sabay. Patakbuhin: node bump.cjs
const fs = require('fs');
const now = fs.readFileSync(__dirname + '/public/index.html', 'utf8').match(/<small id="version">v(\d+)/)[1];
const next = +now + 1;
for (const [file, pattern] of [
  ['public/index.html', /(<title>Blocky World v|<strong>Blocky World v|<small id="version">v)\d+/g],
  ['README.md', /(Kasalukuyang bersyon: \*\*v)\d+/g],
  ['public/sw.js', /(const CACHE = 'blocky-v)\d+/g],
]) {
  const path = __dirname + '/' + file;
  fs.writeFileSync(path, fs.readFileSync(path, 'utf8').replace(pattern, (_, start) => start + next));
}
console.log('v' + next);
