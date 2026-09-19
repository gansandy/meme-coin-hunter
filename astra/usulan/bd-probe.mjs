import { gerbangBd } from './bd-pure.mts';
import { writeFileSync } from 'node:fs';
const p={liqHardUsd:10000,liqSoftUsd:20000,liqMcMinPct:3,mcapMinUsd:40000,mcapMaksUsd:500000,top10WarnPct:30,churnSwapPerHolderJam:5,churnVolMcKali:10,rugSkorMaks:60};
const base={mcapUsd:78500,liqUsd:21249,vol24Usd:292700,holder:1266,swapPerJam:8303,top10Pct:19.4,rug:{skor:1,keras:false,komponen:[]},mintAuthority:false,freezeAuthority:false,pajakMaksPct:0};
const results=[['PVP msg341 numbers, local rug surrogate',base],['unknown mint + known freeze, no rug',{...base,mintAuthority:null,freezeAuthority:false,rug:null}],['top10 31 percent only',{...base,swapPerJam:100,top10Pct:31}]].map(([name,input])=>{const h=gerbangBd(input,p);return {name,vonis:h.vonis,gates:h.baris.filter(x=>['churn_bot','top10','renounced'].includes(x.nama))};});
writeFileSync(new URL('./bd-probe-results.json',import.meta.url),JSON.stringify(results,null,2));
console.log(JSON.stringify(results,null,2));
