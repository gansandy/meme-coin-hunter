const path=require('path');
const R=path.resolve(__dirname,'..','..');
const o=require(path.join(R,'oos-hasil.json'));
const r=require(path.join(R,'audit','reimpl','reimpl-hasil.json'));
const map={terbuka:'open',mati:'dead',menunggu:'waiting',idle:'idle',tp:'tp',hari7:'hari7'};
function parse(s){ if(s==null) return null; const [st,x]=String(s).split(' '); return {state:map[st]||st,x:x==null?null:+x}; }
const out={mismatches:[],n:0};
for(const [u,ku] of [['runner','runner|detail'],['asof','asof_200k_1jt|detail']]){
  const od=o[ku], rd=r[u];
  if(od.length!==rd.length) out.mismatches.push({u,note:'length',o:od.length,r:rd.length});
  const rm=new Map(); rd.forEach((e,i)=>rm.set(e.ca+'#'+i,e));
  for(let i=0;i<od.length;i++){
    const a=od[i], b=rd[i];
    if(a.ca!==b.ca){out.mismatches.push({u,i,note:'ca order',o:a.ca,r:b.ca});continue;}
    const oex=a.status!=='dinilai', rex=!!b.excluded;
    if(oex!==rex){out.mismatches.push({u,ca:a.ca,note:'exclusion',o:a.alasan,r:b.reason||b.excludeReason});continue;}
    if(oex) continue;
    for(const arm of ['r80','r70','rk']){
      out.n++;
      const pa=parse(a[arm]), pb=b[arm];
      const bx=pb.x==null?null:pb.x;
      const bad = pa.state!==pb.state || ((pa.x!=null||bx!=null) && (pa.x==null||bx==null||Math.abs(pa.x-bx)>0.005));
      if(bad) out.mismatches.push({u,ca:a.ca,arm,o:a[arm],r:pb.state+' '+(bx==null?'':bx.toFixed(4))});
      else if(pa.x!=null && bx!=null && Math.abs(pa.x-bx)>0.0006) out.mismatches.push({u,ca:a.ca,arm,small:true,o:a[arm],r:bx});
    }
  }
}
// summary comparisons
const sum=[];
for(const [u,ko] of [['runner','runner|15m|praReg'],['asof','asof_200k_1jt|15m|praReg']]){
  const O=o[ko], S=r.summary[u];
  for(const arm of ['r80','r70','rk']){
    const a=O.perArm[arm], b=S[arm];
    sum.push({u,arm,n:[a.n,b.n],mean:[a.rata,b.meanNormal],stress:[a.rataStres,b.meanStress],median:[a.median,b.medianNormal],win:[a.menang,b.winRate],states:[JSON.stringify(a.keadaan),JSON.stringify(b.states)]});
  }
  sum.push({u,otherKeys:Object.keys(O).filter(k=>k!=='perArm'&&k!=='dikecualikan'),orig:Object.fromEntries(Object.entries(O).filter(([k])=>!['perArm','dikecualikan'].includes(k))),reimplDiff:[S.r80MinusRkNormal,S.r80MinusRkStress]});
}
console.log(JSON.stringify(out,null,1));
console.log(JSON.stringify(sum,null,1));
require('fs').writeFileSync(path.join(__dirname,'compare-hasil.json'),JSON.stringify({perSignal:out,summary:sum},null,1));
