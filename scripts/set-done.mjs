// usage: node scripts/set-done.mjs "<id>" "<titleFa>"  -> marks a toc entry done
import fs from 'node:fs';
const [id, titleFa] = process.argv.slice(2);
const t = JSON.parse(fs.readFileSync('content/toc.json', 'utf8'));
let hit = false;
(function w(n){ if (Array.isArray(n)) n.forEach(w); else if (n && typeof n === 'object') { if (n.id === id && n.url) { n.status = 'done'; n.titleFa = titleFa; hit = true; } for (const k in n) if (Array.isArray(n[k])) w(n[k]); } })(t.items);
if (!hit) throw new Error('id not found ' + id);
fs.writeFileSync('content/toc.json', JSON.stringify(t, null, 2));
