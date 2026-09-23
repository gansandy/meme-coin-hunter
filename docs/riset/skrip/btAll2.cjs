// exit nyata untuk semua kelompok conviction (A–F) dari kol_alert.json + cache lilin v2; per token (sinyal pertama per kelompok)
const fs=require('fs');const semua=JSON.parse(fs.readFileSync('kol_alert.json')).filter(a=>a.ca&&a.chain&&a.chain!=='arc');const L=JSON.parse(fs.readFileSync('lilin-conv-v2.json'));
const beli=a=>/^(buy|beli)$/i.test(a.arah),jual=a=>/^(sell|jual)$/i.test(a.arah);const H=3600000;
const ev=[];const pk=new Map();for(const a of semua){const k=a.handle+'|'+a.chain+'|'+a.ca;(pk.get(k)??pk.set(k,[]).get(k)).push(a)}
for(const arr of pk.values()){arr.sort((x,y)=>x.pada-y.pada);const b0=arr.find(beli);if(!b0)continue;ev.push({kel:'A',chain:b0.chain,ca:b0.ca,t:b0.pada,h:b0.handle});
 let n=0,turun=false,prev=null,maks=null,fT=null;for(const a of arr){if(jual(a))break;if(!beli(a))continue;n++;if(prev&&a.mcap_usd&&a.mcap_usd<=prev*.85)turun=true;if(a.mcap_usd)prev=a.mcap_usd;
  if(n>3&&a.mcap_usd&&maks&&a.mcap_usd<=maks*.5&&(fT===null||a.mcap_usd<=fT*.7)){ev.push({kel:'F',chain:a.chain,ca:a.ca,t:a.pada,h:a.handle});fT=a.mcap_usd}
  if(a.mcap_usd)maks=Math.max(maks??0,a.mcap_usd);if(n===3){ev.push({kel:'B',chain:a.chain,ca:a.ca,t:a.pada,h:a.handle});if(turun)ev.push({kel:'C',chain:a.chain,ca:a.ca,t:a.pada,h:a.handle})}}}
const pt=new Map();for(const a of semua.filter(beli)){const k=a.chain+'|'+a.ca;(pt.get(k)??pt.set(k,[]).get(k)).push(a)}
for(const arr of pt.values()){arr.sort((x,y)=>x.pada-y.pada);const p=new Map();for(const a of arr)if(!p.has(a.handle))p.set(a.handle,a.pada);const u=[...p.entries()].sort((x,y)=>x[1]-y[1]);
 for(const [n,kel] of [[2,'D'],[3,'E']]){const x=u[n-1];if(x&&x[1]-u[0][1]<=24*H)ev.push({kel,chain:arr[0].chain,ca:arr[0].ca,t:x[1],h:x[0]})}}
function sim(c,tE,o){let i0=-1;for(let i=0;i<c.length;i++){const nx=c[i+1]?c[i+1].ts:c[i].ts+60;if(c[i].ts<=tE&&tE<nx){i0=i;break}}if(i0<0)return null;const pE=Math.max(c[i0].open,c[i0].close);let sisa=1,h=0,pk=pE,tp1=false;
 for(let i=i0+1;i<c.length;i++){const x=c[i];if(x.ts>tE+o.jam*3600)return h+sisa*x.open/pE;
  if(o.sl&&!tp1&&x.low<=pE*(1-o.sl/100))return h+sisa*(1-o.sl/100)*0.97;
  if(o.tp&&x.high>=pE*(1+o.tp/100))return h+sisa*(1+o.tp/100);
  if(o.tp1&&!tp1&&x.high>=pE*(1+o.tp1/100)){tp1=true;h+=o.porsi*(1+o.tp1/100);sisa-=o.porsi;pk=x.high}
  if(tp1){pk=Math.max(pk,x.high);const tr=Math.max(pk*(1-o.trail/100),pE);if(x.low<=tr)return h+sisa*tr/pE*0.98}}
 return h+sisa*c.at(-1).close/pE}
const EX={'2x_tanpaSL_7h':{sl:null,tp:100,jam:168},'3x_tanpaSL_7h':{sl:null,tp:200,jam:168},'1.5x_tanpaSL_7h':{sl:null,tp:50,jam:168},'2x_SL50_7h':{sl:50,tp:100,jam:168},'2x_tanpaSL_72j':{sl:null,tp:100,jam:72}};
const rob=v=>{const s=[...v].sort((a,b)=>a-b);const m=v.reduce((a,b)=>a+b,0)/v.length;const t=s.slice(0,-2);return `n${v.length} avg${Math.round(m*100)} med${Math.round(s[s.length>>1]*100)} tanpa2 ${Math.round(t.reduce((a,b)=>a+b,0)/Math.max(1,t.length)*100)} menang${Math.round(100*v.filter(x=>x>0).length/v.length)}%`};
const hasil={};const sudah=new Set();let ada=0;
for(const e of ev.sort((a,b)=>a.t-b.t)){const k=e.chain+'|'+e.ca+'|'+Math.floor(e.t/60000);const c=L[k];if(!c||!c.length)continue;ada++;const kk=e.kel+'|'+e.chain+'|'+e.ca;if(sudah.has(kk))continue;sudah.add(kk);
 for(const [x,o] of Object.entries(EX)){const g=sim(c,e.t/1000+120,o);if(g!=null)(hasil[e.kel+'|'+e.chain+'|'+x]??=[]).push([e.t,g])}}
console.log('peristiwa',ev.length,'berlilin',ada);
for(const [k,v] of Object.entries(hasil).sort()){if(v.length<8)continue;v.sort((a,b)=>a[0]-b[0]);const r=v.map(x=>x[1]);const h=r.length>>1;console.log(k.padEnd(34),rob(r),'| paruh',Math.round(r.slice(0,h).reduce((a,b)=>a+b,0)/h*100),Math.round(r.slice(h).reduce((a,b)=>a+b,0)/(r.length-h)*100))}
// model biaya eksplisit: pct 2,25 %/leg (fee bot 1 % + pool 1,25 %), tetap $0,207/tx Solana; net = (g×(1−p)² ×M − 2×tetap)/M − 1
for(const M of [5,20,50]){for(const x of ['2x_tanpaSL_7h','1.5x_tanpaSL_7h']){for(const kel of ['F','A']){const v=hasil[kel+'|solana|'+x];if(!v)continue;const r=v.map(([t,g])=>(g*0.9775*0.9775*M-2*0.207)/M-1);console.log(`modal $${M} ${kel} ${x}`,rob(r))}}}
