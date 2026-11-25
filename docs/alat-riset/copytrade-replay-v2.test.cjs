'use strict';
const assert=require('node:assert/strict');const {replay,replayRetrace,evaluateTwoPeriods}=require('./copytrade-replay-v2.cjs');
const eq=(a,b)=>assert.ok(Math.abs(a-b)<1e-9,`${a} != ${b}`);
const base={E:1,t0:0,ev:[[0,'buy',100,1]],c:[[1,1,1,1],[3,.1,.1,.1]]};
// A wallet transfer is not executable sale proceeds for the follower.
eq(replay({...base,ev:[...base.ev,[2,'transferOut',100,1]]},{follow:true,endTime:3}).pnlIncludingMark,replay(base,{follow:true,endTime:3}).pnlIncludingMark);
// A sale beyond the configured horizon cannot improve this period's PnL.
const h={E:1,t0:0,ev:[[0,'buy',100,1],[86401,'sell',100,3]],c:[[1,1,1,1],[86400,.5,.5,.5]]};
eq(replay(h,{follow:true,endTime:86400}).pnlIncludingMark,-7.65);
// Fixed costs apply to entry and EACH partial sale.
const f={E:1,t0:0,ev:[[0,'buy',100,1],[2,'sell',50,1],[3,'sell',50,1]],c:[[1,1,1,1]]};
const fr=replay(f,{follow:true,buyFeePct:.01,sellFeePct:.02,buyFixedUSD:.1,sellFixedUSD:.1,endTime:3});eq(fr.pnlIncludingMark,-.75);assert.equal(fr.actions.length,2);
// Add-ons change leader inventory, not follower position size.
const a={E:1,t0:0,ev:[[0,'buy',100,1],[2,'buy',100,1],[3,'sell',100,1]],c:[[1,1,1,1]]};eq(replay(a,{follow:true,endTime:3}).openFraction,.5);
// Close-only mode does not use the low for SL; OHLC mode reports ambiguity.
const k={E:1,t0:0,ev:[[0,'buy',100,1]],c:[[2,2,.5,1.2]]};
assert.equal(replay(k,{sl:.7,tps:[[1.5,1]],endTime:2,candleMode:'close'}).closed,false);
assert.ok(replay(k,{sl:.7,tps:[[1.5,1]],endTime:2,candleMode:'ohlc-stop-first'}).warnings.includes('same_candle_tp_sl_order_unknown_stop_first'));
assert.throws(()=>evaluateTwoPeriods([],{}, {start:0,split:0,end:1}));
const periods=evaluateTwoPeriods([{...f,t0:0},{...f,t0:10,ev:[[10,'buy',100,1],[12,'sell',100,2]],c:[[11,1,1,1]]}],{follow:true},{start:0,split:10,end:20});assert.deepEqual(periods.periods.map(p=>p.count),[1,1]);
// Retrace-entry mode: leader buys at 10, price spikes to 20, retraces to 10 while leader holds, then pumps to 25.
const rt={leaderEntry:10,E:15,t0:0,ev:[[0,'buy',100,10],[10,'sell',100,25]],c:[[2,20,14,18,500],[4,15,10,10,400],[8,25,10,25,600]]};
const rtOk=replayRetrace(rt,{follow:true,endTime:12,retrace:{maxWaitSec:60,targetRatio:1.05,minSpikeRatio:1.5,minCandleVolUSD:200,entrySlippagePct:0}});
assert.equal(rtOk.entered,true);assert.equal(rtOk.entryTime,4);eq(rtOk.entryPrice,10);assert.ok(rtOk.pnlIncludingMark>0);
// Retrace skipped when leader already sold before price returned to 10.
const rtSold={leaderEntry:10,E:15,t0:0,ev:[[0,'buy',100,10],[3,'sell',100,18]],c:[[2,20,14,18,500],[4,15,10,10,400]]};
const rtSkip=replayRetrace(rtSold,{follow:true,endTime:12,retrace:{maxWaitSec:60,targetRatio:1.05,minSpikeRatio:1.5,requireLeaderStillHolding:true}});
assert.equal(rtSkip.entered,false);assert.equal(rtSkip.skipReason,'leader_already_sold');
// Retrace skipped when volume dried up.
const rtDry={leaderEntry:10,E:15,t0:0,ev:[[0,'buy',100,10]],c:[[2,20,14,18,500],[4,15,10,10,50]]};
const rtDryRes=replayRetrace(rtDry,{follow:true,endTime:12,retrace:{maxWaitSec:60,targetRatio:1.05,minSpikeRatio:1.5,minCandleVolUSD:200}});
assert.equal(rtDryRes.entered,false);assert.equal(rtDryRes.skipReason,'low_volume');
// evaluateTwoPeriods tracks entered vs skipped in retrace mode.
const rtP=evaluateTwoPeriods([rt,{...rt,t0:100,ev:[[100,'buy',100,10],[110,'sell',100,25]],c:[[102,20,14,18,500],[104,15,10,10,400],[108,25,10,25,600]]},{...rtSold,t0:120,ev:[[120,'buy',100,10],[123,'sell',100,18]],c:[[122,20,14,18,500],[124,15,10,10,400]]}],{follow:true,retrace:{maxWaitSec:60,targetRatio:1.05,minSpikeRatio:1.5}},{start:0,split:50,end:200});
assert.deepEqual(rtP.periods.map(p=>[p.enteredCount,p.skippedCount]),[[1,0],[1,1]]);
assert.equal(rtP.positiveBoth,true);
console.log('PASS: transfer, horizon, fixed fees, partial sales, addon inventory, candle ambiguity, explicit periods, retrace-entry');
