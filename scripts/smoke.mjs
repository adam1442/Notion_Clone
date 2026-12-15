import { JSDOM } from 'jsdom'; import fs from 'node:fs';
const html0 = fs.readFileSync('dist/index.html','utf8');
const m = html0.match(/<script type="module"[^>]*>([\s\S]*?)<\/script>/);
const code = m[1]; const html = html0.replace(m[0],'');
console.log('inlined woff2 fonts:', (html.match(/font\/woff2;base64/g)||[]).length, '| noindex:', /name="robots" content="noindex/.test(html), '| lang=fa:', /<html lang="fa"/.test(html));
const errs=[];
const dom = new JSDOM(html,{runScripts:'dangerously',pretendToBeVisual:true,url:'http://localhost/',beforeParse(w){
  w.matchMedia=()=>({matches:false,addEventListener(){},removeEventListener(){}});
  w.IntersectionObserver=class{observe(){}disconnect(){}unobserve(){}};
  w.scrollTo=()=>{}; w.Element.prototype.scrollIntoView=()=>{};
  w.addEventListener('error',e=>errs.push(e.message));
}});
const w=dom.window, d=w.document;
const tick=()=>new Promise(r=>setTimeout(r,50));
w.eval(code); await tick();
console.log('home h1:', d.querySelector('.hero h1')?.textContent.replace(/\s+/g,' ').trim());
console.log('sidebar groups:', d.querySelectorAll('#sidebar details[data-id]').length, '| leaf links:', d.querySelectorAll('#sidebar .nav-link[data-id]').length);
for (const id of ['Introduction','Getting-started/OpenGL','Getting-started/Creating-a-window','Getting-started/Hello-Window','Getting-started/Hello-Triangle','Getting-started/Shaders']) {
  w.location.hash='#/p/'+id; await tick();
  const a=d.querySelector('.article');
  console.log(id.padEnd(36),'imgs',a.querySelectorAll('figure img').length,'code',a.querySelectorAll('.code-block').length,'tabs',a.querySelectorAll('[data-tabs]').length,'notes',a.querySelectorAll('.box-translator').length,'toc',d.querySelectorAll('.toc a').length,'terms',a.querySelectorAll('bdi.term').length);
}
// tabs
w.location.hash='#/p/Getting-started/Hello-Triangle'; await tick();
const tab=d.querySelectorAll('[role=tab]')[1]; tab.click();
console.log('tab switch ->', tab.getAttribute('aria-selected'), '| panel hidden:', d.getElementById(tab.getAttribute('aria-controls')).hidden);
// shiki dual-theme + include fidelity
console.log('shiki spans with vars:', d.querySelectorAll('.shiki span[style*="--shiki-light"]').length>0, '| contains GL.DrawElements:', d.querySelector('.prose').textContent.includes('GL.DrawElements'));
// search
const { } = {};
d.querySelector('#searchBtn').click(); const inp=d.getElementById('palInput');
for (const q of ['مثلث','سلام پنجره','viewport','می‌شود','میشود','كد','Shader']) { inp.value=q; inp.dispatchEvent(new w.Event('input',{bubbles:true})); console.log('search',JSON.stringify(q),'->',[...d.querySelectorAll('#palList li[data-id]')].slice(0,3).map(l=>l.dataset.id).join(', ')||'(none)'); }
// glossary + theme + font + bookmark/read
w.location.hash='#/glossary'; await tick(); console.log('glossary items:', d.querySelectorAll('.gl-item').length);
w.location.hash='#/p/Introduction'; await tick();
d.getElementById('readBtn').click(); d.getElementById('bmBtn').click();
console.log('read/bookmark persisted:', w.localStorage.getItem('loglfa:v1'));
d.getElementById('themeBtn').click(); console.log('theme now:', d.documentElement.dataset.theme);
d.getElementById('fontUp').click(); console.log('font size var:', d.documentElement.style.getPropertyValue('--fs'));
console.log('footer links ok:', ['creativecommons.org/licenses/by-nc/4.0','creativecommons.org/licenses/by/4.0','twitter.com/JoeyDeVriez','learnopengl.com'].every(s=>d.querySelector('.site-footer').innerHTML.includes(s)));
console.log('JS errors:', errs.length?errs:'none');
process.exit(0);
