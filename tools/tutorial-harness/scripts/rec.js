const text=()=>page.evaluate(()=>document.body.innerText);
const kp=page.locator('.kp-root');
const showProf=async()=>{ if(!(await kp.count())){ await page.keyboard.press('Control+Alt+Shift+O'); await sleep(1200);} };
await page.reload(); await sleep(2000);
await page.keyboard.press('Control+Alt+Shift+O'); await sleep(2000);
await shot('03-start');
await page.getByRole('radio',{name:'Advanced'}).click({timeout:3000}); await sleep(800);
await shot('04-advanced');
await page.getByRole('button',{name:'Start recording'}).first().click({timeout:5000}); await sleep(600);
await shot('05-building');
for (let i=0;i<40;i++){ if(/Running · PID/.test(await text())) break; await sleep(400);}
await sleep(800); await shot('05b-run'); await showProf(); await shot('06-recording');
const log=[];
await showProf(); await kp.getByRole('button',{name:'Live',exact:true}).click({timeout:5000}).catch(e=>log.push(e.message));
const b = page.getByRole('button',{name:'Take a heap snapshot'}).first();
for (let i=0;i<16 && !((await b.count()) && await b.isEnabled({timeout:500}).catch(()=>false));i++) await sleep(500);
await sleep(2000); await shot('07-live');
await b.click({timeout:5000}).catch(e=>log.push(e.message)); await sleep(2500); await shot('08-snapshot-taken');
await sleep(9000); await page.getByRole('button',{name:'Mark moment'}).click({timeout:2000}).catch(()=>{});
await b.click({timeout:5000}).catch(e=>log.push(e.message)); await sleep(2500); await shot('09-live2');
return log.join()+errors.join()
