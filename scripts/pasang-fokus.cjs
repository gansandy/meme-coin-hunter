// FOKUS PIPA (perintah pemilik 19 Sep 2026): hentikan proyek yang tidak berhubungan dengan pipa Solana+Robinhood
// supaya tidak memakan API/kuota/CPU. Hanya mematikan saklar `aktif`/`pindai`; tidak menghapus data/tabel.
//   node scripts/pasang-fokus.cjs            → cetak rencana (tanpa menulis)
//   node scripts/pasang-fokus.cjs --terapkan → tulis (backup .bak-fokus-<ts>, chmod 600)
//   node scripts/pasang-fokus.cjs --pulihkan=<berkas backup> → kembalikan
const fs = require("fs"); const path = require("path");
const P = path.join(process.cwd(), "config", "config.json");
const arg = (n) => (process.argv.find((x) => x.startsWith("--" + n + "=")) || "").slice(n.length + 3) || null;
if (arg("pulihkan")) { fs.copyFileSync(arg("pulihkan"), P); fs.chmodSync(P, 0o600); console.log("dipulihkan dari", arg("pulihkan")); process.exit(0); }
const c = JSON.parse(fs.readFileSync(P, "utf8"));
const MATI = {
  "ARC (semua)": ["arcSiap", "arcTrader", "arcRadar", "arcNama", "arcInti", "arcPasar", "arcMikro", "arcSwap", "arcPeluncur", "trenches"],
  "Second wave & runner lama": ["sw", "runnerWatch", "mclaren"],
  "Varian paper yang rugi / tak terkait pipa": ["sc", "walletEmas", "mp", "mk", "absorpsi", "bd", "dayphase", "clawrena"],
  "Sumber mati / pemakan kuota LLM": ["pembacaAlpha", "saranAlpha", "sumberChina", "leakMe"],
};
const ubah = [];
for (const [grup, kunci] of Object.entries(MATI)) for (const k of kunci) {
  // config.json hanya menyimpan override; bagian yang tidak ada = pakai default kode → buat objeknya agar mati eksplisit.
  c[k] = c[k] && typeof c[k] === "object" ? c[k] : {};
  const sebelum = { aktif: c[k].aktif, pindai: c[k].pindai };
  c[k].aktif = false; if (k === "sw" || k === "runnerWatch" || k === "mclaren") c[k].pindai = false;
  ubah.push(`${grup} · ${k}: aktif ${sebelum.aktif ?? "(default)"} → false`);
}
// paper ikut-alert chain arc/bsc dihentikan; Solana & Robinhood tetap
if (c.uji && Array.isArray(c.uji.chains)) { const s = c.uji.chains.filter((x) => x === "solana" || x === "robinhood"); ubah.push(`uji.chains: ${JSON.stringify(c.uji.chains)} → ${JSON.stringify(s)}`); c.uji.chains = s; }
console.log(ubah.join("\n"));
if (!process.argv.includes("--terapkan")) { console.log("\n(RENCANA saja — tambah --terapkan untuk menulis)"); process.exit(0); }
const bak = P + ".bak-fokus-" + Date.now(); fs.copyFileSync(P, bak); fs.chmodSync(bak, 0o600);
fs.writeFileSync(P, JSON.stringify(c, null, 2)); fs.chmodSync(P, 0o600);
console.log("\nDITULIS. backup:", path.basename(bak), "— berlaku setelah restart bot.");
