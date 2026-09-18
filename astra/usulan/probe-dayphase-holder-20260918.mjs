import fs from 'node:fs';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import {stripTypeScriptTypes} from 'node:module';
const path='C:/Users/Sandy/Meme Coin Hunter/src2/keputusan/dayPhase.ts';
const source=fs.readFileSync(path,'utf8');
const pure=source.replace(/^import .*;\r?\n/gm,'');
const {nilaiHolder}=await import('data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(pure)).toString('base64'));
const T=Date.UTC(2026,8,18,10),H=3600000;
const row=(titik,sourceAsOf,nHolder)=>({titik,sourceAsOf,nHolder,metode:'same-method',sumber:'synthetic',fetchedAt:T,feedSehat:true,supplyTotal:1000000});
const input={holderHistoriJam:72};
const cases={
 valid: nilaiHolder([row('histori72j',T-72*H,100),row('kini',T,101)],T,input),
 futureSource: nilaiHolder([row('histori72j',T-72*H,100),row('kini',T+H,101)],T,input),
 staleSource: nilaiHolder([row('histori72j',T-172*H,100),row('kini',T-100*H,101)],T,input),
 false72hLabel: nilaiHolder([row('histori72j',T-H,100),row('kini',T,101)],T,input)
};
// These assert existing defects, not correctness. After repair the last three should be missing_history.
for(const result of Object.values(cases)) assert.equal(result.status,'stabil');
const report={syntheticOnly:true,sourceSha256:crypto.createHash('sha256').update(source).digest('hex'),cases};
fs.writeFileSync(new URL('./probe-dayphase-holder-20260918-results.json',import.meta.url),JSON.stringify(report,null,2));
console.log(JSON.stringify({sourceSha256:report.sourceSha256,statuses:Object.fromEntries(Object.entries(cases).map(([k,v])=>[k,v.status]))},null,2));
