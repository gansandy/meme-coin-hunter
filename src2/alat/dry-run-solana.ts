// DRY RUN SOLANA LIVE (10 Sep 2026) — pemeriksaan READONLY jalur live Solana, TANPA mengirim swap dan TANPA menulis DB:
// wallet Solana GMGN, RPC Helius (URL disamarkan), saldo SOL, saldo SPL + desimal satu mint contoh, quote beli $5 via
// GMGN route (butuh kunci API dagang — ada di server), signature terakhir wallet (bahan rekonsiliasi). Hanya beberapa
// panggilan Helius (getBalance, getTokenAccountsByOwner, getTokenSupply, getSignaturesForAddress ×1, getTransaction ×1).
//   cd /opt/memehunter && npx tsx src2/alat/dry-run-solana.ts [mint contoh] [usd quote, bawaan 5]
import { loadConfig, getConfig } from "../config.js";
import { siapTrade, walletUntuk, alamatToken, quoteTrade, hargaNativeUsd, keUnit, ambil, kunciApiTrade } from "../dagang/gmgnTrade.js";
import { WSOL, akunTokenSolana, desimalMintSolanaRpc, lamportKeSol, ringkasTxSolana, saldoNativeSolana, saldoTokenSolana, samarkanUrl, signaturWallet, urlRpcSolana } from "../dagang/solanaRpc.js";
loadConfig();
const ok = (b: boolean | null, nama: string, info: string) => console.log(`${b === null ? "▫️" : b ? "✅" : "❌"} ${nama}: ${info}`);
const singkat = (a: string) => (a.length > 14 ? `${a.slice(0, 6)}…${a.slice(-4)}` : a);
(async () => {
  // Mint contoh bawaan: USDC (pasti ada di semua RPC; saldo boleh 0 — yang diuji adalah jalurnya)
  const mint = process.argv[2] ?? "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
  const usd = Number(process.argv[3] ?? 5);
  const t = getConfig().gmgnTrade;
  const wallet = walletUntuk("solana");
  ok(!!wallet, "wallet Solana (gmgnTrade.walletSolana)", wallet ? singkat(wallet) : "belum diisi");
  const urls = urlRpcSolana();
  ok(urls.length > 1, "RPC Solana (fomoWallet.rpc.solana + publik)", urls.map(samarkanUrl).join(" | "));
  ok(t.chains.includes("solana"), "gmgnTrade.chains memuat solana", t.chains.join(",") + (t.chains.includes("solana") ? "" : " (belum — ini yang diharapkan sebelum dinyalakan)"));
  ok(null, "varianChain.solana / modalChainUsd.solana", `${JSON.stringify(t.varianChain["solana"] ?? null)} / ${t.modalChainUsd["solana"] ?? "-"}`);
  if (!wallet) { console.log("Berhenti: wallet belum ada."); process.exit(1); }

  let t0 = Date.now();
  const lamport = await saldoNativeSolana(wallet);
  const hargaSol = await hargaNativeUsd("solana").catch(() => null);
  const sol = lamport !== null ? lamportKeSol(lamport) : null;
  ok(sol !== null, "saldo SOL (getBalance)", sol !== null ? `${sol.toFixed(4)} SOL ≈ $${hargaSol ? (sol * hargaSol).toFixed(2) : "?"} (SOL $${hargaSol?.toFixed(2) ?? "?"}, ${Date.now() - t0} ms)` : "RPC tidak menjawab");

  t0 = Date.now();
  const des = await desimalMintSolanaRpc(mint);
  ok(des !== null, `desimal mint ${singkat(mint)} (getTokenSupply)`, des !== null ? `${des} (${Date.now() - t0} ms)` : "gagal");
  t0 = Date.now();
  const saldo = await saldoTokenSolana(wallet, mint);
  const akun = saldo !== null ? await akunTokenSolana(wallet, mint) : [];
  ok(saldo !== null, "saldo SPL (getTokenAccountsByOwner)", saldo !== null ? `${saldo.toString()} mentah = ${des !== null ? (Number(saldo) / 10 ** des).toString() : "?"} token, ${akun.length} akun token (${Date.now() - t0} ms)` : "RPC tidak menjawab");

  t0 = Date.now();
  try {
    const sigs = await signaturWallet(wallet, 3);
    ok(true, "signature wallet (getSignaturesForAddress, 3 terbaru)", sigs.length ? sigs.map((s) => `${s.signature.slice(0, 10)}… slot ${s.slot}${s.err ? " GAGAL" : ""}`).join(", ") + ` (${Date.now() - t0} ms)` : `wallet belum bertransaksi (${Date.now() - t0} ms)`);
    const s0 = sigs.find((s) => !s.err);
    if (s0) {
      t0 = Date.now();
      const r = await ringkasTxSolana(s0.signature, wallet, mint);
      ok(r !== null, "ringkas tx terbaru (getTransaction jsonParsed)", r ? `Δ SOL ${lamportKeSol(r.deltaLamport).toFixed(6)}, token ${singkat(mint)} keluar ${r.tokenKeluar.toString()}, gagal ${r.gagal} (${Date.now() - t0} ms)` : "tidak terbaca");
    }
  } catch (err) { ok(false, "signature wallet", String(err).slice(0, 160)); }

  const s = siapTrade();
  ok(!!kunciApiTrade(), "kunci API dagang GMGN", kunciApiTrade() ? "terpasang" : "tidak ada (quote GMGN dilewati)");
  if (kunciApiTrade() && hargaSol) {
    const amount = keUnit(usd / hargaSol, 9);
    t0 = Date.now();
    const q = await quoteTrade("solana", wallet, WSOL, alamatToken("solana", mint), amount, t.slippageBeliPct);
    const tx = ((q.data as { tx?: Record<string, unknown> } | null)?.tx ?? {}) as Record<string, unknown>;
    const hop = Array.isArray(tx.path) ? (tx.path as unknown[]).length - 1 : Array.isArray(tx.steps) ? (tx.steps as unknown[]).length : 0;
    const outUnit = ambil(q.data, ["output_amount"]);
    ok(q.ok, `quote beli $${usd} SOL→${singkat(mint)} (GMGN route, tidak dikirim)`, q.ok ? `masuk ${amount} lamport, keluar ${String(outUnit ?? "?")} mentah ≈$${tx.amount_out_usd ?? "?"}, ${hop} hop, harga ${tx.token_out_usd_price ?? "?"}, desimal quote ${tx.amount_out_decimals ?? "?"} (${Date.now() - t0} ms)` : `GAGAL: ${q.msg?.slice(0, 160)} (HTTP ${q.http})`);
    if (!q.ok && q.raw) console.log("   mentah:", q.raw.slice(0, 300));
  }
  if (!s.siap) console.log("Catatan siapTrade:", s.alasan.join("; "));
  console.log("\nDRY RUN Solana selesai — tidak ada swap yang dikirim, DB tidak disentuh.");
  process.exit(0);
})();
