// ledger episode F Solana per token (reproduksi angka F22) → CSV
const fs=require('fs');const semua=JSON.parse(fs.readFileSync('kol_alert.json')).filter(a=>a.ca&&a.chain==='solana');const L=JSON.parse(fs.readFileSync('lilin-conv-v2.json'));
const beli=a=>/^(buy|beli)$/i.test(a.arah),jual=a=>/^(sell|jual)$/i.test(a.arah);const ev=[];const pk=new Map();
for(const a of semua){const k=a.handle+'|'+a.ca;(pk.get(k)??pk.set(k,[]).get(k)).push(a)}
for(const arr of pk.values()){arr.sort((x,y)=>x.pada-y.pada);let n=0,maks=null,fT=null;for(const a of arr){if(jual(a))break;if(!beli(a))continue;n++;if(n>3&&a.mcap_usd&&maks&&a.mcap_usd<=maks*.5&&(fT===null||a.mcap_usd<=fT*.7)){ev.push({ca:a.ca,t:a.pada,mc:a.mcap_usd,mcMaks:maks,n,h:a.handle,id:a.id});fT=a.mcap_usd}if(a.mcap_usd)maks=Math.max(maks??0,a.mcap_usd)}}
const baris=['alert_id,pada_utc,handle,ca,beli_ke,mc_sinyal,mc_beli_tertinggi,lilin_masuk_utc,res_lilin_s,harga_masuk,keluar,keluar_utc,kotor_x,bersih_5usd,cakupan_jam'];const sudah=new Set();
for(const e of ev.sort((a,b)=>a.t-b.t)){if(sudah.has(e.ca))continue;const c=L['solana|'+e.ca+'|'+Math.floor(e.t/60000)];if(!c)continue;sudah.add(e.ca);
 const tE=e.t/1000+120;let i0=-1;for(let i=0;i<c.length;i++){const nx=c[i+1]?c[i+1].ts:c[i].ts+60;if(c[i].ts<=tE&&tE<nx){i0=i;break}}if(i0<0){baris.push([e.id,new Date(e.t).toISOString(),e.h,e.ca,e.n,e.mc,e.mcMaks,'','','','TANPA_LILIN','','','',''].join(','));continue}
 const pE=Math.max(c[i0].open,c[i0].close);const res=(c[i0+1]?.ts??c[i0].ts+60)-c[i0].ts;let keluar='AKHIR_DATA',tk=c.at(-1).ts,g=c.at(-1).close/pE;
 for(let i=i0+1;i<c.length;i++){const x=c[i];if(x.ts>tE+168*3600){keluar='HARI_7';tk=x.ts;g=x.open/pE;break}if(x.high>=pE*2){keluar='TP_2X';tk=x.ts;g=2;break}}
 baris.push([e.id,new Date(e.t).toISOString(),e.h,e.ca,e.n,Math.round(e.mc),Math.round(e.mcMaks),new Date(c[i0].ts*1000).toISOString(),res,pE,keluar,new Date(tk*1000).toISOString(),g.toFixed(4),((g*0.9775*0.9775*5-0.414)/5-1).toFixed(4),((c.at(-1).ts-tE)/3600).toFixed(1)].join(','))}
fs.writeFileSync(process.argv[2],baris.join('\n')+'\n');console.log(baris.length-1,'baris');console.log(baris.slice(1).map(b=>b.split(',')).filter(b=>b[10]==='AKHIR_DATA').length,'berakhir sebelum 7 hari (cakupan kurang)');
