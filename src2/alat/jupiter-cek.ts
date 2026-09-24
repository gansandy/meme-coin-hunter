// CEK EKSEKUTOR JUPITER (24 Sep 2026) — SEMUA perintah TANPA mengirim transaksi (hanya baca RPC, quote/swap Jupiter, simulateTransaction).
//
//   npx tsx src2/alat/jupiter-cek.ts pubkey                        pubkey dari file kunci (gmgnTrade.cv.jupiter.fileKunci) — BUKAN kunci
//   npx tsx src2/alat/jupiter-cek.ts saldo [mint]                  saldo SOL (+ token mint) wallet Jupiter
//   npx tsx src2/alat/jupiter-cek.ts simulasi-beli <mint> <usd>    quote → bangun swap → simulateTransaction (tidak ditandatangani, tidak dikirim)
//   npx tsx src2/alat/jupiter-cek.ts simulasi-jual <mint> <porsi>  porsi 0–1 dari saldo token wallet; sama, tanpa kirim
//
// Wallet = config jupiter.pubkeySimulasi bila diisi, selain itu pubkey dari file kunci. Kunci privat tidak pernah dicetak; URL RPC disamarkan.
import { configJupiter, jalurFileKunci, muatKeypair, pubkeyUntukSimulasi, LAMPORT_PER_SOL } from "../dagang/jupiterSolana.js";
import { simulasiBeliMentah, simulasiJualMentah } from "../dagang/eksekutorJupiter.js";
import { saldoNativeSolana, saldoTokenSolana, samarkanUrl, urlRpcSolana } from "../dagang/solanaRpc.js";

const [perintah, a1, a2] = process.argv.slice(2);

async function utama(): Promise<number> {
  const cj = configJupiter();
  console.log(`RPC: ${samarkanUrl(urlRpcSolana()[0] ?? "-")} · file kunci: ${jalurFileKunci(cj.fileKunci)} · slippage ${cj.slippageBps} bps · prioritas maks ${cj.maksPrioritasLamports} lamport`);
  switch (perintah) {
    case "pubkey": {
      const kp = await muatKeypair(cj.fileKunci);
      console.log(`pubkey: ${kp.publicKey.toBase58()}`);
      return 0;
    }
    case "saldo": {
      const pk = await pubkeyUntukSimulasi();
      const sol = await saldoNativeSolana(pk);
      console.log(`wallet ${pk}: ${sol === null ? "SOL tak terbaca" : `${(Number(sol) / LAMPORT_PER_SOL).toFixed(6)} SOL`}`);
      if (a1) {
        const t = await saldoTokenSolana(pk, a1);
        console.log(`token ${a1}: ${t === null ? "tak terbaca" : `${t} (satuan mentah)`}`);
      }
      return 0;
    }
    case "simulasi-beli": {
      const usd = Number(a2);
      if (!a1 || !(usd > 0)) { console.log("pakai: simulasi-beli <mint> <usd>"); return 2; }
      const r = await simulasiBeliMentah(a1, usd);
      console.log(r.ringkas);
      if (r.log.length) console.log(r.log.map((l) => `  ${l}`).join("\n"));
      console.log("TIDAK ada transaksi dikirim.");
      return r.ok ? 0 : 1;
    }
    case "simulasi-jual": {
      const porsi = Number(a2);
      if (!a1 || !(porsi > 0 && porsi <= 1)) { console.log("pakai: simulasi-jual <mint> <porsi 0–1>"); return 2; }
      const r = await simulasiJualMentah(a1, porsi);
      console.log(r.ringkas);
      if (r.log.length) console.log(r.log.map((l) => `  ${l}`).join("\n"));
      console.log("TIDAK ada transaksi dikirim.");
      return r.ok ? 0 : 1;
    }
    default:
      console.log("perintah: pubkey | saldo [mint] | simulasi-beli <mint> <usd> | simulasi-jual <mint> <porsi>");
      return 2;
  }
}

utama().then((k) => process.exit(k), (err) => { console.error(`galat: ${(err as Error).message}`); process.exit(1); });
