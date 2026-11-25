'use strict';
// Pure offline evaluator. No HTTP, wallet signing, storage mutation or trading.
function replay(x,cfg={}){
 const size=cfg.positionUSD??15,end=cfg.endTime??x.t0+86400;
 if(!(x.E>0&&size>0&&Number.isFinite(end)&&end>=x.t0))throw Error('Invalid entry, size or horizon');
 const feeBuy=cfg.buyFeePct??0,feeSell=cfg.sellFeePct??.02;
 const fixedBuy=cfg.buyFixedUSD??0,fixedSell=cfg.sellFixedUSD??0;
 const slip=cfg.stopSlippagePct??.03,mode=cfg.candleMode??'close';
 if(!['close','ohlc-stop-first'].includes(mode))throw Error('Unknown candle mode');
 const tps=cfg.tps??[];
 if(tps.some((t,i)=>!(t[0]>1&&t[1]>0&&t[1]<=1)||(i&&t[0]<=tps[i-1][0])))throw Error('Invalid TP ladder');
 const warnings=new Set(),actions=[];
 let q=1,cash=-size*(1+feeBuy)-fixedBuy,hold=0,last=x.E,lastTime=x.t0,step=0;
 // Same-second events lack intra-slot ordering: retain input order, flag the ambiguity.
 const leader=(x.ev??[]).map((e,i)=>({kind:'leader',e,i})).filter(z=>z.e[0]>=x.t0&&z.e[0]<=end);
 for(const z of leader)if(z.e[0]===x.t0&&z.e[1]==='buy')hold+=z.e[2];
 const ls=leader.filter(z=>!(z.e[0]===x.t0&&z.e[1]==='buy'));
 const cs=(x.c??[]).map((e,i)=>({kind:'candle',e,i})).filter(z=>z.e[0]>x.t0&&z.e[0]<=end);
 const timeline=[...ls,...cs].sort((a,b)=>a.e[0]-b.e[0]||(a.kind===b.kind?a.i-b.i:a.kind==='candle'?-1:1));
 const counts=new Map();for(const z of timeline)counts.set(z.e[0],(counts.get(z.e[0])??0)+1);
 if([...counts.values()].some(n=>n>1))warnings.add('same_timestamp_order_unverified');
 function sell(f,ratio,reason,time){if(q<=1e-12)return;const sold=q*Math.min(1,Math.max(0,f));if(sold<=0)return;const proceeds=size*sold*ratio*(1-feeSell)-fixedSell;cash+=proceeds;q-=sold;actions.push({reason,time,fractionOfInitial:sold,priceRatio:ratio,proceeds});}
 for(const z of timeline){
  const [time,...rest]=z.e;
  if(z.kind==='leader'){
   const [type,amount,price]=rest;
   if(type==='buy'){hold+=amount;continue;}
   if(type==='transferOut'){hold=Math.max(0,hold-amount);warnings.add('leader_transfer_out_inventory_unverified');continue;}
   if(type!=='sell')continue;
   const fraction=hold>0?Math.min(1,amount/hold):0;
   if(amount>hold+1e-8)warnings.add('leader_sell_exceeds_observed_inventory');
   hold=Math.max(0,hold-amount);
   if(price>0){last=price;lastTime=time;}
   if(cfg.follow&&fraction>0)sell(fraction,(price>0?price:last)/x.E,'follow',time);
  }else{
   const [high,low,close]=rest;if(!(high>0&&low>0&&close>0)){warnings.add('invalid_candle_skipped');continue;}
   last=close;lastTime=time;
   const sl=cfg.sl??0,stopTouched=sl>0&&(mode==='close'?close:low)<=sl*x.E;
   const tpTouched=step<tps.length&&(mode==='close'?close:high)>=tps[step][0]*x.E;
   if(mode==='ohlc-stop-first'&&stopTouched&&tpTouched)warnings.add('same_candle_tp_sl_order_unknown_stop_first');
   if(stopTouched){sell(1,Math.min(sl,close/x.E)*(1-slip),'stop',time);continue;}
   while(step<tps.length&&(mode==='close'?close:high)>=tps[step][0]*x.E&&q>1e-12){sell(tps[step][1],tps[step][0],'tp'+(step+1),time);step++;}
  }
 }
 if(lastTime<end)warnings.add('no_price_at_horizon');
 if(!cs.length)warnings.add('no_candles_in_horizon');
 const mark=q*size*(last/x.E)*(1-feeSell)-(q>1e-12?fixedSell:0);
 return {positionUSD:size,endTime:end,cashFlow:cash,openFraction:q,lastPrice:last,lastPriceTime:lastTime,markedLiquidation:Math.max(0,mark),pnlIncludingMark:cash+Math.max(0,mark),closed:q<=1e-12,actions,warnings:[...warnings],evidence:'offline_hypothetical_not_actual_execution'};
}
function replayRetrace(x,cfg={}){
 const r=cfg.retrace??{};
 const leaderPx=x.leaderEntry??x.E;
 const end=cfg.endTime??x.t0+86400;
 if(!(leaderPx>0&&Number.isFinite(end)&&end>=x.t0))throw Error('Invalid leaderEntry or horizon');
 const maxWait=r.maxWaitSec??600;
 const targetRatio=r.targetRatio??1.05;
 const minSpike=r.minSpikeRatio??1.15;
 const requireHold=r.requireLeaderStillHolding??true;
 const minHoldFrac=r.minLeaderHoldFraction??.5;
 const minVol=r.minCandleVolUSD??0;
 const slipEntry=r.entrySlippagePct??.02;
 const mode=cfg.candleMode??'close';
 const waitEnd=Math.min(end,x.t0+maxWait);
 const targetPx=leaderPx*targetRatio;
 const spikePx=leaderPx*minSpike;
 const leader=(x.ev??[]).map((e,i)=>({kind:'leader',e,i})).filter(z=>z.e[0]>=x.t0&&z.e[0]<=waitEnd);
 let initHold=0;for(const z of leader)if(z.e[0]===x.t0&&z.e[1]==='buy')initHold+=z.e[2];
 let hold=initHold,spiked=minSpike<=0,sawLowVol=false,leaderExited=false;
 const ls=leader.filter(z=>!(z.e[0]===x.t0&&z.e[1]==='buy'));
 const cs=(x.c??[]).map((e,i)=>({kind:'candle',e,i})).filter(z=>z.e[0]>x.t0&&z.e[0]<=waitEnd);
 const timeline=[...ls,...cs].sort((a,b)=>a.e[0]-b.e[0]||(a.kind===b.kind?a.i-b.i:a.kind==='candle'?-1:1));
 for(const z of timeline){
  const [time,...rest]=z.e;
  if(z.kind==='leader'){
   const [type,amount]=rest;
   if(type==='buy'){hold+=amount;if(initHold===0)initHold=amount;}
   else if(type==='sell'||type==='transferOut'){
    hold=Math.max(0,hold-amount);
    if(requireHold&&initHold>0&&hold/initHold<minHoldFrac)leaderExited=true;
   }
  }else{
   const [high,low,close,vol]=rest;
   if(!(high>0&&low>0&&close>0))continue;
   if(high>=spikePx)spiked=true;
   const touched=(mode==='close'?close:low)<=targetPx;
   if(!spiked||!touched)continue;
   if(leaderExited)return {entered:false,skipReason:'leader_already_sold',pnlIncludingMark:0,cashFlow:0,closed:true,actions:[],warnings:['retrace_skipped_leader_sold'],evidence:'offline_hypothetical_not_actual_execution'};
   if(minVol>0&&vol!=null&&vol<minVol){sawLowVol=true;continue;}
   const rawFill=mode==='close'?close:Math.min(targetPx,high);
   const entryPx=rawFill*(1+slipEntry);
   // Replay from tFill with leader's remaining inventory preserved.
   const futureEv=(x.ev??[]).filter(e=>e[0]>time&&e[0]<=end);
   const synthEv=hold>0?[[time,'buy',hold,rawFill],...futureEv]:futureEv;
   const futureC=(x.c??[]).filter(c=>c[0]>time&&c[0]<=end);
   const res=replay({...x,E:entryPx,t0:time,ev:synthEv,c:futureC},{...cfg,endTime:end});
   return {...res,entered:true,skipReason:null,entryTime:time,entryPrice:entryPx,waitSec:time-x.t0,leaderHoldFracAtEntry:initHold>0?hold/initHold:null};
  }
 }
 const skipReason=leaderExited?'leader_already_sold':(!spiked?'no_spike_before_retrace':(sawLowVol?'low_volume':'no_retrace_in_window'));
 return {entered:false,skipReason,pnlIncludingMark:0,cashFlow:0,closed:true,actions:[],warnings:['retrace_not_filled'],evidence:'offline_hypothetical_not_actual_execution'};
}
function evaluateTwoPeriods(entries,cfg,{start,split,end}){
 if(!(start<split&&split<end))throw Error('Explicit chronological period boundaries required');
 const periods=[[start,split],[split,end]].map(([lo,hi])=>{
  const data=entries.filter(x=>x.t0>=lo&&x.t0<hi).sort((a,b)=>a.t0-b.t0);
  let streak=0,maxLossStreak=0;const skipReasons={};
  const rows=data.map(x=>{
   const runCfg={...cfg,endTime:Math.min(x.t0+86400,hi-1)};
   const v=cfg.retrace?replayRetrace(x,runCfg):{...replay(x,runCfg),entered:true,skipReason:null};
   if(!v.entered){skipReasons[v.skipReason]=(skipReasons[v.skipReason]??0)+1;}
   else if(v.pnlIncludingMark<0){streak++;maxLossStreak=Math.max(maxLossStreak,streak);}
   else streak=0;
   return v;
  });
  const entered=rows.filter(r=>r.entered);
  return {start:lo,endExclusive:hi,count:rows.length,enteredCount:entered.length,skippedCount:rows.length-entered.length,skipReasons,pnlIncludingMark:entered.reduce((s,r)=>s+r.pnlIncludingMark,0),closed:entered.filter(r=>r.closed).length,open:entered.filter(r=>!r.closed).length,maxLossStreak,rows};
 });
 return {periods,positiveBoth:periods.every(p=>p.enteredCount>0&&p.pnlIncludingMark>0),warning:'Two positive periods do not establish out-of-sample validity if parameters were selected using both.'};
}
module.exports={replay,replayRetrace,evaluateTwoPeriods};
