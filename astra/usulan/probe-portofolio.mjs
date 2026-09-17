import fs from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import assert from 'node:assert/strict';
const path = 'C:/Users/Sandy/Meme Coin Hunter/src2/alat/lib-portofolio.ts';
const js = stripTypeScriptTypes(fs.readFileSync(path, 'utf8'));
const { replaySatuRekening } = await import('data:text/javascript;base64,' + Buffer.from(js).toString('base64'));
const signals = Array.from({length: 6}, (_, i) => ({
  id: String(i), chain: 'synthetic', waktu: i * 10,
  jalankan: modal => ({pada: i*10, keluar: i*10+5, net: 0, netTanpaFee: 0,
    alasan: 'synthetic unresolved', status: 'unresolved', netStres: -modal,
    eksposur: modal, biaya: 0, arus: [{ts: i*10+5, kas: modal}], tanda: []})
}));
const base = replaySatuRekening(signals, {ukuranTetap: 8});
const stress = replaySatuRekening(signals, {ukuranTetap: 8, stres: true});
assert.equal(base.ekuitasStres, -8);
assert.equal(stress.saldoAkhir, 8);
assert.equal(stress.nMasuk, 4);
console.log(JSON.stringify({syntheticOnly: true, base: {balance: base.saldoAkhir, reportedStress: base.ekuitasStres, entries: base.nMasuk}, replayStress: {balance: stress.saldoAkhir, entries: stress.nMasuk, skippedCapital: stress.nDilewatiModal}}));
