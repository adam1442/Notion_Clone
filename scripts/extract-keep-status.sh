set -e
cd "$(dirname "$0")/.."
cp content/toc.json content/.toc.bak.json
IDS=$(node -e "
const t=require('./content/toc.json');const out=[];
(function w(n){ if(Array.isArray(n)) n.forEach(w); else if(n&&typeof n==='object'){ if(n.url&&n.status!=='todo') out.push(n.id); for(const k in n) if(Array.isArray(n[k])) w(n[k]);} })(t.items);
out.push(...process.argv[1].split(','));console.log(out.join(','))" "$1")
node scripts/extract.mjs "$IDS" 2>&1 | grep -E "$(echo $1 | tr ',' '|')|FAILED"
node -e "
const fs=require('fs');const old=require('./content/.toc.bak.json');const nw=JSON.parse(fs.readFileSync('content/toc.json','utf8'));
const m={};(function w(n){ if(Array.isArray(n)) n.forEach(w); else if(n&&typeof n==='object'){ if(n.url) m[n.id]=n; for(const k in n) if(Array.isArray(n[k])) w(n[k]);} })(old.items);
(function w(n){ if(Array.isArray(n)) n.forEach(w); else if(n&&typeof n==='object'){ if(n.url&&m[n.id]){ n.status=m[n.id].status; if(m[n.id].titleFa) n.titleFa=m[n.id].titleFa;} for(const k in n) if(Array.isArray(n[k])) w(n[k]);} })(nw.items);
fs.writeFileSync('content/toc.json',JSON.stringify(nw,null,2));"
for p in ${1//,/ }; do node scripts/dump-page.mjs "$p"; done
