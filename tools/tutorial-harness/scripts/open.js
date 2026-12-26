await page.setViewportSize({width:1280,height:800});
await page.goto('http://localhost:4599/'); await sleep(2000);
await page.evaluate(()=>localStorage.setItem('kekenik:settings', JSON.stringify({schemaVersion:2,values:{'trust.trustedPaths':['/tmp/work/ShopDemo'],'profiler.lowMemoryMode':'off'}})));
await page.evaluate(()=>localStorage.setItem('kekenik:profiler.tour','seen'));
await page.reload(); await sleep(2000);
await page.getByRole('button',{name:'Open Folder'}).first().click(); await sleep(3000);
await page.keyboard.press('Control+Alt+Shift+O'); await sleep(2500);
await page.getByRole('button',{name:'Skip tour'}).click({timeout:2000}).catch(()=>{}); await sleep(3000);
return (await page.locator('.kp-root').innerText()).slice(0,1200)+errors.join()
