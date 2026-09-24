const path=require('path');const R=path.resolve(__dirname,'..','..');
const r=require(path.join(R,'audit','reimpl','reimpl-hasil.json'));const o=require(path.join(R,'oos-hasil.json'));
const net=(x)=>(x*0.9875*0.9875*5-0.004)/5-1;
const res=[];
for(const [u,k] of [['runner','runner|15m|praReg'],['asof','asof_200k_1jt|15m|praReg']]) for(const arm of ['r80','r70','rk']){
  const v=r[u].filter(e=>!e.excluded&&e[arm].x!=null).map(e=>net(e[arm].x)).sort((a,b)=>a-b);
  const n=v.length, upper=v[n>>1], avg=n%2?v[(n-1)/2]:(v[n/2-1]+v[n/2])/2;
  const tanpa2=v.slice(0,-2).reduce((a,b)=>a+b,0)/(n-2);
  const oo=o[k].perArm[arm];
  res.push({u,arm,n,origMedian:oo.median,upperMiddleFromReimpl:upper,avgMedianReimpl:avg,origTanpa2:oo.tanpa2,tanpa2FromReimpl:tanpa2});
}
// per-opportunity difference with excluded kept in denominator (literal prereg wording)
const denom=[];
for(const u of ['runner','asof']){const ev=r[u].filter(e=>!e.excluded);const v=(e,a,k)=>e[a].x==null?0:net(e[a][k]);
 const s=ev.reduce((a,e)=>a+v(e,'r80','x')-v(e,'rk','x'),0), ss=ev.reduce((a,e)=>a+v(e,'r80','xStress')-v(e,'rk','xStress'),0);
 denom.push({u,nEval:ev.length,nAll:r[u].length,diffEval:s/ev.length,diffAll:s/r[u].length,diffStressEval:ss/ev.length,diffStressAll:ss/r[u].length});}
console.log(JSON.stringify({res,denom},null,1));
require('fs').writeFileSync(path.join(__dirname,'median-check.json'),JSON.stringify({res,denom},null,1));
