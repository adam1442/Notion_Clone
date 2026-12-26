const kp=page.locator('.kp-root'); const log=[];
const nav=async n=>{await kp.getByRole('button',{name:n,exact:true}).first().click({timeout:5000}).catch(e=>log.push(n+' missing')); await sleep(2200);};
const tab=async n=>{await kp.getByRole('tab',{name:n}).or(kp.getByRole('radio',{name:n})).or(kp.getByRole('button',{name:n})).first().click({timeout:4000}).catch(e=>log.push(n+' missing')); await sleep(1800);};
const click=async n=>{await kp.getByText(n).first().click({timeout:4000}).catch(e=>log.push(n+' missing')); await sleep(1500);};
const P=async n=>{await page.mouse.move(2,2); await kp.screenshot({path:'/tmp/shots/'+n+'.jpg',type:'jpeg',quality:75});};
const txt=async(n=900)=>(await kp.innerText()).replace(/\n+/g,' | ').slice(0,n);
const S=async(n,max=3)=>{
 const info=await page.evaluate(()=>{document.querySelectorAll('[data-sc]').forEach(e=>e.removeAttribute('data-sc'));let best=null,a=0;for(const e of document.querySelectorAll('.kp-root *')){const s=getComputedStyle(e);if(/auto|scroll/.test(s.overflowY)&&e.scrollHeight>e.clientHeight+40){const x=e.clientWidth*e.clientHeight;if(x>a){a=x;best=e}}}if(!best)return null;best.dataset.sc='1';best.scrollTop=0;return [best.scrollHeight,best.clientHeight]});
 await sleep(500); await P(n);
 if(info){const [h,c]=info; for(let i=1;i<max && i*(c-60)<h-c+(c-60);i++){await page.evaluate(y=>{document.querySelector('[data-sc]').scrollTop=y},i*(c-60)); await sleep(600); await P(n+'-'+(i+1));}}
 log.push(n+':'+JSON.stringify(info));
};
const full=async()=>{await page.evaluate(()=>{document.querySelectorAll("style").forEach(s=>{if(/kp-root\{position:fixed|island-slot:has/.test(s.textContent)&&s.textContent.length<600)s.remove()})}); await page.addStyleTag({content:".island-slot:has(.kp-root){height:100%!important;max-height:none!important;flex:1 1 auto!important}.islands>*:not(:has(.kp-root)):not(.kp-root){display:none!important}"}); await sleep(900);};
const tl=async()=>{await kp.getByRole('button',{name:'Timeline'}).click({timeout:3000}).catch(e=>log.push('tl')); await sleep(800);};
const unfull=async()=>{await page.evaluate(()=>document.querySelectorAll('style').forEach(s=>{if(s.textContent.startsWith('.island-slot:has'))s.remove()})); await sleep(700);};
