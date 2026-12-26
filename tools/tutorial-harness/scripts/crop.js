const fs=await import('node:fs/promises');
const items=JSON.parse(await fs.readFile('/tmp/items.json','utf8'));
const p=await page.context().browser().newPage(); const out=[];
for(const [a,b] of items){
 const d=(await fs.readFile(`/tmp/shots/${a}.jpg`)).toString('base64');
 const r=await p.evaluate(async d=>{const i=new Image(); i.src='data:image/jpeg;base64,'+d; await i.decode(); const c=document.createElement('canvas'); c.width=i.width;c.height=i.height; const g=c.getContext('2d'); g.drawImage(i,0,0);
  let h=i.height; let x0=0,y0=0,w=i.width;
  if(i.width===1180&&i.height===960){ let last=420; for(let y=915;y>420;y--){const px=g.getImageData(200,y,640,1).data; let mn=255,mx=0; for(let k=0;k<px.length;k+=4){mn=Math.min(mn,px[k]);mx=Math.max(mx,px[k]);} if(mx-mn>45){last=y;break}} h=Math.min(925,last+40); y0=40; x0=45; w=1090; h-=y0; }
  const o=document.createElement('canvas'); o.width=w;o.height=h; o.getContext('2d').drawImage(c,x0,y0,w,h,0,0,w,h); return [o.toDataURL('image/webp',0.72).split(',')[1],w,h];},d);
 await fs.writeFile(`/home/user/sandbox/src/assets/shots/${b}.webp`,Buffer.from(r[0],'base64')); out.push(b+' '+r[1]+'x'+r[2]);
}
await p.close(); return out.join(', ')
