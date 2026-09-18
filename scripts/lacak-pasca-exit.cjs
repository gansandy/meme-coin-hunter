#!/usr/bin/env node
// PELACAKAN HARGA PASCA-EXIT untuk baris `keputusan_manual` (18 Sep 2026).
//
// Pertanyaan yang ingin dijawab — bukan sekarang, tapi setelah cukup banyak baris: **apakah keluar di resistance
// lebih baik daripada menahan?** Karena itu setiap keputusan manual yang sudah ditutup dicatat harganya pada
// +1 / +6 / +24 / +72 jam SESUDAH exit. Satu baris = satu kasus. SATU KASUS BUKAN KESIMPULAN.
//
// Sifat: idempoten & tanpa state sendiri — dijalankan cron tiap 10 menit; tiap jalan hanya mengisi pos waktu yang
// SUDAH lewat dan MASIH kosong, lalu berhenti. Satu panggilan RPC per pos waktu yang jatuh tempo (biasanya nol).
// Tidak menyentuh bot, tidak mengirim Telegram.
//
//   node scripts/lacak-pasca-exit.cjs [--root=/opt/memehunter] [--db=…] [--rpc=https://rpc.mainnet.arc.io] [--verbose]
const path = require("node:path");

const arg = (nama, bawaan = null) => {
  const p = process.argv.slice(2).find((a) => a.startsWith(`--${nama}=`));
  return p ? p.slice(nama.length + 3) : bawaan;
};
const verbose = process.argv.slice(2).includes("--verbose");
const akar = arg("root", process.cwd());
const RPC = arg("rpc", "https://rpc.mainnet.arc.io");
const POS = [["harga_1j", 1], ["harga_6j", 6], ["harga_24j", 24], ["harga_72j", 72]];

// Harga pool v3 dari slot0 (sqrtPriceX96). token0 = USDC (6 des), token1 = token (18 des) — pola pool ARGUS/arc.
async function hargaRpc(pool) {
  const r = await fetch(RPC, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_call", params: [{ to: pool, data: "0x3850c7bd" }, "latest"] }),
    signal: AbortSignal.timeout(25_000),
  });
  const j = await r.json();
  if (!j.result || j.result.length < 66) throw new Error(`slot0 kosong: ${JSON.stringify(j.error ?? j.result)}`);
  const sq = Number(BigInt("0x" + j.result.slice(2, 66))) / 2 ** 96;
  const p = sq * sq;                       // amount1/amount0 dalam satuan mentah
  if (!(p > 0)) throw new Error("sqrtPrice 0");
  return 1e12 / p;                         // 10^(18−6) / (token1 per token0) = USD per token
}

async function hargaGecko(chain, pool) {
  const r = await fetch(`https://api.geckoterminal.com/api/v2/networks/${chain}/pools/${pool}`, {
    headers: { accept: "application/json" }, signal: AbortSignal.timeout(25_000),
  });
  const j = await r.json();
  const v = Number(j?.data?.attributes?.base_token_price_usd);
  if (!(v > 0)) throw new Error("gecko tidak memberi harga");
  return v;
}

(async () => {
  const Database = require(path.join(akar, "node_modules", "better-sqlite3"));
  const db = new Database(arg("db", path.join(akar, "data", "hunter.db")));
  db.pragma("busy_timeout = 15000");
  const ada = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='keputusan_manual'").get();
  if (!ada) { if (verbose) console.log("tabel keputusan_manual belum ada — berhenti"); return; }

  const baris = db.prepare("SELECT * FROM keputusan_manual WHERE lacak_aktif = 1 AND lacak_anchor IS NOT NULL").all();
  const kini = Date.now();
  for (const b of baris) {
    let terisi = 0;
    for (const [kolom, jam] of POS) {
      if (b[kolom] != null) { terisi++; continue; }
      const jatuh = b.lacak_anchor + jam * 3_600_000;
      if (kini < jatuh) continue;
      let harga = null, sumber = "";
      try { harga = await hargaRpc(b.pool); sumber = "rpc-slot0"; }
      catch (e1) {
        try { harga = await hargaGecko(b.chain, b.pool); sumber = "geckoterminal"; }
        catch (e2) { console.error(`${b.symbol} ${kolom}: GAGAL (${String(e1)} | ${String(e2)})`); continue; }
      }
      // Telat dicatat tetap dicatat APA ADANYA: `*_pada` menyimpan waktu pembacaan nyata, bukan waktu ideal.
      db.prepare(`UPDATE keputusan_manual SET ${kolom} = ?, ${kolom}_pada = ?, catatan = COALESCE(catatan,'') || ? WHERE id = ?`)
        .run(harga, kini, ` | ${kolom}=${harga.toPrecision(6)} (${sumber}, telat ${Math.round((kini - jatuh) / 60000)} mnt)`, b.id);
      console.log(`${b.symbol ?? b.ca} ${kolom} = ${harga.toPrecision(6)} (${sumber}), vs keluar ${b.keluar_harga ?? "?"}`);
      terisi++;
    }
    if (terisi === POS.length) {
      db.prepare("UPDATE keputusan_manual SET lacak_aktif = 0 WHERE id = ?").run(b.id);
      console.log(`${b.symbol ?? b.ca}: pelacakan 72 jam SELESAI`);
    }
  }
  db.close();
})().catch((e) => { console.error("GAGAL", String(e)); process.exit(1); });
