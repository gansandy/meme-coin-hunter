// uji exit nyata sinyal F (averaging turun) vs A (semua beli pertama KOL) — lilin 1m/15m/1h, masuk = close lilin berisi t+2 mnt
const fs=require('fs');const F=JSON.parse(fs.readFileSync('hasil-F.json'));const L=JSON.parse(fs.readFileSync('lilin-conv-v2.json'));
const idx={};for(const k of Object.keys(L)){const [c,ca,m]=k.split('|');(idx[c+'|'+ca]??=[]).push([+m,L[k]])}
const EX={X1:{sl:30,tp:100,jam:168},X2:{sl:40,tp1:100,porsi:.5,trail:30,jam:168},X3:{sl:null,tp:100,jam:168},X4:{sl:50,tp:50,jam:72},X5:{sl:25,tp1:50,porsi:.5,trail:25,jam:72},X6:{sl:null,tp:200,jam:168}};
function sim(c,tE,o){const i0=c.findIndex(x=>x.ts<=tE&&tE<x.ts+(c[c.indexOf(x)+1]?.ts-x.ts||60));if(i0<0)return null;const pE=c[i0].close;let sisa=1,h=0,pk=pE,tp1=false;
 for(let i=i0+1;i<c.length;i++){const x=c[i];if(x.ts>tE+o.jam*3600)return h+sisa*x.open/pE;
  if(o.sl&&!tp1&&x.low<=pE*(1-o.sl/100))return h+sisa*(1-o.sl/100)*0.97;
  if(o.tp&&x.high>=pE*(1+o.tp/100))return h+sisa*(1+o.tp/100);
  if(o.tp1&&!tp1&&x.high>=pE*(1+o.tp1/100)){tp1=true;h+=o.porsi*(1+o.tp1/100);sisa-=o.porsi;pk=x.high}
  if(tp1){pk=Math.max(pk,x.high);const tr=Math.max(pk*(1-o.trail/100),pE);if(x.low<=tr)return h+sisa*tr/pE*0.98}}
 return h+sisa*c.at(-1).close/pE}
const rob=v=>{const s=[...v].sort((a,b)=>a-b);const m=v.reduce((a,b)=>a+b,0)/v.length;const t=s.slice(0,-2);return `n${v.length} avg${Math.round(m*100)} med${Math.round(s[s.length>>1]*100)} tanpa2 ${Math.round(t.reduce((a,b)=>a+b,0)/t.length*100)} menang${Math.round(100*v.filter(x=>x>0).length/v.length)}%`};
const grup={};for(const f of F){const cand=idx[f.chain+'|'+f.ca];if(!cand)continue;const tm=Math.floor(f.t/60000);const best=cand.sort((a,b)=>Math.abs(a[0]-tm)-Math.abs(b[0]-tm))[0];if(Math.abs(best[0]-tm)>5)continue;const c=best[1];const tE=f.t/1000+120;
 for(const [k,o] of Object.entries(EX)){const g=sim(c,tE,o);if(g==null)continue;(grup[f.kel.slice(0,1)+'|'+f.chain+'|'+k]??=[]).push(g*0.96-1)}}
for(const [k,v] of Object.entries(grup).sort())console.log(k,rob(v));
// rincian F solana X3/X6: per sinyal, paruh waktu, per handle, per token
const rinci=[];for(const f of F){if(f.chain!=='solana'||!f.kel.startsWith('F'))continue;const cand=idx[f.chain+'|'+f.ca];if(!cand)continue;const tm=Math.floor(f.t/60000);const best=cand.sort((a,b)=>Math.abs(a[0]-tm)-Math.abs(b[0]-tm))[0];if(Math.abs(best[0]-tm)>5)continue;
 const tE=f.t/1000+120;rinci.push({h:f.handle,ca:f.ca.slice(0,6),t:f.t,x3:sim(best[1],tE,EX.X3)*0.96-1,x6:sim(best[1],tE,EX.X6)*0.96-1,x7:sim(best[1],tE,{sl:null,tp1:100,porsi:.5,trail:50,jam:168})*0.96-1,p7:f.p7})}
rinci.sort((a,b)=>a.t-b.t);const h=rinci.length>>1;
console.log('paruh1 X3',rob(rinci.slice(0,h).map(r=>r.x3)),'| paruh2',rob(rinci.slice(h).map(r=>r.x3)));
console.log('X7 (TP modal 2x 50% + moonbag trailing 50%, tanpa SL)',rob(rinci.map(r=>r.x7)));
const perH={};for(const r of rinci)(perH[r.h]??=[]).push(r.x3);console.log(Object.entries(perH).map(([k,v])=>k+':'+v.length+':'+Math.round(v.reduce((a,b)=>a+b,0)/v.length*100)).join(' '));
const tok=new Set(rinci.map(r=>r.ca));console.log('token unik',tok.size,'dari',rinci.length);
console.log(rinci.map(r=>`${new Date(r.t).toISOString().slice(5,16)} ${r.h} ${r.ca} x3 ${Math.round(r.x3*100)} p7 ${r.p7?.toFixed(1)}`).join('\n'));
// per token (sinyal F pertama saja) + gaya uji kertas (50 % di 2×, sisa moonbag 6× / 14×, tanpa SL)
const EX2={X3:EX.X3,X6:EX.X6,M6:{sl:null,tp1:100,porsi:.5,trail:99.9,tp:500,jam:168},M14:{sl:null,tp1:100,porsi:.5,trail:99.9,tp:1300,jam:168},X3_72j:{sl:null,tp:100,jam:72},X3_24j:{sl:null,tp:100,jam:24}};
for(const ch of ['solana','robinhood','bsc']){const sudah=new Set();const hasil={};for(const f of [...F].sort((a,b)=>a.t-b.t)){if(f.chain!==ch||!f.kel.startsWith('F')||sudah.has(f.ca))continue;const cand=idx[f.chain+'|'+f.ca];if(!cand)continue;const tm=Math.floor(f.t/60000);const best=cand.sort((a,b)=>Math.abs(a[0]-tm)-Math.abs(b[0]-tm))[0];if(Math.abs(best[0]-tm)>5)continue;sudah.add(f.ca);
 for(const [k,o] of Object.entries(EX2)){const g=sim(best[1],f.t/1000+120,o);if(g!=null)(hasil[k]??=[]).push(g*0.96-1)}}
 for(const [k,v] of Object.entries(hasil))console.log('PER TOKEN',ch,k,rob(v))}
