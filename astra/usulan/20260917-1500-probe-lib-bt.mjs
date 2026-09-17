// Read-only diagnostic: actual lib-bt source, synthetic prices, no DB/network.
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
const sourcePath = process.argv[2];
if (!sourcePath) throw new Error('Pass the absolute path to src2/alat/lib-bt.ts');
const original = readFileSync(sourcePath, 'utf8');
const code = stripTypeScriptTypes(original.replace(/^import .*;\r?\n/gm, '')).replace(/\bexport /g, '');
const fakeRows = [1000, 20000, 65000, 80000].map(ts => ({ts, p: 1, liq: null, hold: null, mcap: null}));
class FakeDatabase { prepare() { return {all: (_id, from, to) => fakeRows.filter(s => s.ts >= from && s.ts <= to)}; } }
const api = new Function('Database', 'path', 'process', code + '\nreturn {simulasi,indeksMasuk,loadJalur,FEE_DEFAULT};')(
  FakeDatabase, {}, {env:{BT_DB:'synthetic-only'}}
);
const snap = (minutes, p) => ({ts:minutes*60000,p,liq:null,hold:null,mcap:null});
const exit = {sl:25,tp1:150,porsi:0.5,trail:30,ts:60};
const zero = {pct:0,tetap:0,slip:0};
const out = {sourcePath, sha256:createHash('sha256').update(original).digest('hex'), cases:{}};
const gap = api.simulasi([snap(0,100),snap(1,110),snap(20,1)],0,exit,40,zero);
assert.equal(gap.keluar,60000); assert.equal(gap.alasan,'data putus');
out.cases.gap = {result:gap, observation:'At minute 20 the engine sells retroactively at minute 1, before the crash.'};
assert.equal(api.indeksMasuk([snap(0,100),snap(1,1)],0),-1);
assert.equal(api.indeksMasuk([snap(0,100),snap(1,1),snap(2,1)],0),0);
out.cases.futureCoverage = 'The same entry is rejected with 2 total rows and accepted with 3.';
const delayed = api.indeksMasuk([snap(120,100),snap(121,100),snap(122,100)],45000);
assert.equal(delayed,0);
out.cases.entryExpiry = 'Entry requested at 45 seconds accepts first snapshot at 120 minutes.';
const a = api.loadJalur(7,0,90000), b = api.loadJalur(7,15000,95000);
assert.equal(a,b); assert.equal(b[0].ts,1000);
out.cases.cache = 'Query [15000,95000] reuses [0,90000] and includes timestamp 1000, outside its requested bounds.';
const tp = api.simulasi([snap(0,100),snap(1,210),snap(2,100)],0,{...exit,tp1:100,porsi:1},40,{pct:0,tetap:1,slip:0});
assert.equal(tp.net,36);
out.cases.fullTp = {result:tp, expectedNetIfOnlyBuyAndFullSale:37, observation:'After full TP, a later trailing condition charges an extra fixed fee and changes exit time.'};
console.log(JSON.stringify(out,null,2));
