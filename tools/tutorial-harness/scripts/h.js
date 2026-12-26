const kp=page.locator('.kp-root');
const nav=async n=>{await kp.getByRole('button',{name:n,exact:true}).click(); await sleep(2500);};
const tab=async n=>{await kp.getByRole('tab',{name:n}).or(kp.getByRole('radio',{name:n})).first().click({timeout:4000}).catch(e=>log.push(n+' missing')); await sleep(1800);};
const click=async n=>{await kp.getByText(n).first().click({timeout:4000}).catch(e=>log.push(n+' missing')); await sleep(1500);};
const P=async n=>{await page.mouse.move(2,2); await kp.screenshot({path:'/home/user/sandbox/src/assets/shots/'+n+'.jpg',type:'jpeg',quality:75});};
const log=[];
