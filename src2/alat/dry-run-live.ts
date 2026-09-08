// DRY RUN jalur beli live — menjalankan semua panggilan luar yang dipakai beliLive (kunci GMGN, wallet, saldo, gas,
// keamanan, info token, volume DEX, quote, daftar order strategi) TANPA mengirim swap. Aman dijalankan kapan pun.
//   cd /opt/memehunter && npx tsx src2/alat/dry-run-live.ts <chain> <alamat token>
import { loadConfig, getConfig } from "../config.js";
import { siapTrade, walletUntuk, alamatToken, quoteTrade, gasPrice, daftarStrategi, hargaNativeUsd } from "../dagang/gmgnTrade.js";
import { fetchSecurityOpen, fetchTokenInfo } from "../collectors/gmgnOpen.js";
import type { Chain } from "../collectors/types.js";
loadConfig();
const NATIVE: Record<string, string> = { robinhood: "0x0000000000000000000000000000000000000000", bsc: "0x0000000000000000000000000000000000000000", base: "0x0000000000000000000000000000000000000000", solana: "So11111111111111111111111111111111111111112" };
const ok = (b: boolean | null, nama: string, info: string) => console.log(`${b === null ? "▫️" : b ? "✅" : "❌"} ${nama}: ${info}`);
(async () => {
  const chain = process.argv[2] as Chain; const ca = process.argv[3]!;
  const t = getConfig().gmgnTrade; const u = getConfig().uji;
  const s = siapTrade(); ok(s.siap, "kunci API & wallet GMGN", s.siap ? "siap" : s.alasan.join("; "));
  const from = walletUntuk(chain); ok(!!from, "wallet chain", from ? `${from.slice(0, 6)}…${from.slice(-4)}` : "tidak ada");
  const rpc = getConfig().fomoWallet.rpc[chain]?.[0];
  let saldo: number | null = null;
  if (rpc && from) { try { const r = await fetch(rpc, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_getBalance", params: [from, "latest"] }) }); const j = (await r.json()) as { result?: string }; saldo = Number(BigInt(j.result ?? "0x0")) / 1e18; } catch { saldo = null; } }
  const hargaNative = await hargaNativeUsd(chain).catch(() => null);
  ok(saldo !== null && hargaNative !== null ? saldo * hargaNative >= t.modalPerPosisiUsd + 2.5 : null, "saldo native", saldo !== null ? `${saldo.toFixed(4)} ≈ $${hargaNative ? (saldo * hargaNative).toFixed(2) : "?"} (butuh $${(t.modalPerPosisiUsd + 2.5).toFixed(1)})` : "RPC tidak menjawab");
  let t0 = Date.now(); const g = await gasPrice(chain).catch(() => null); ok(!!g && (g as { ok?: boolean }).ok !== false, "harga gas GMGN", `${Date.now() - t0} ms`);
  t0 = Date.now(); const sec = await fetchSecurityOpen(chain, ca).catch(() => null); const pajak = Math.max(sec?.buyTaxPct ?? 0, sec?.sellTaxPct ?? 0);
  ok(sec ? sec.isHoneypot !== true && pajak <= u.pajakMaksPct : null, "keamanan segar", sec ? `honeypot ${sec.isHoneypot}, pajak ${sec.buyTaxPct ?? "?"}/${sec.sellTaxPct ?? "?"}% (${Date.now() - t0} ms)` : "tidak ada data");
  if (chain === "bsc") {
    t0 = Date.now(); const info = await fetchTokenInfo(chain, ca, 0).catch(() => null);
    ok(info ? !!info.launchpad || (info.liquidity ?? 0) >= t.bscLiqMinNonLaunchpadUsd : null, "launchpad / likuiditas", info ? `launchpad "${info.launchpad ?? ""}", liq $${Math.round(info.liquidity ?? 0)} (${Date.now() - t0} ms)` : "tidak ada data");
    ok(info ? (info.top10Pct ?? 0) * 100 <= t.top10MaksPct : null, `top-10 ≤ ${t.top10MaksPct}%`, info ? `${((info.top10Pct ?? 0) * 100).toFixed(0)}%` : "?");
    t0 = Date.now(); try { const r = await fetch(`https://api.dexscreener.com/tokens/v1/bsc/${ca}`, { signal: AbortSignal.timeout(4000) }); const arr = (await r.json()) as Array<{ volume?: { m5?: number } }>; ok(true, "volume DEX 5 mnt", `$${Math.round(arr[0]?.volume?.m5 ?? 0)} (${Date.now() - t0} ms)`); } catch { ok(false, "volume DEX 5 mnt", "DexScreener tidak menjawab"); }
  }
  if (from && hargaNative) {
    const amount = BigInt(Math.round((t.modalPerPosisiUsd / hargaNative) * 1e18)).toString();
    t0 = Date.now(); const q = await quoteTrade(chain, from, NATIVE[chain]!, alamatToken(chain, ca), amount, t.slippageBeliPct);
    const tx = ((q.data as { tx?: Record<string, unknown> })?.tx ?? {}) as Record<string, unknown>;
    const hop = Array.isArray(tx.path) ? (tx.path as unknown[]).length - 1 : Array.isArray(tx.steps) ? (tx.steps as unknown[]).length : 0;
    ok(q.ok, "quote beli $" + t.modalPerPosisiUsd, q.ok ? `keluar ≈$${tx.amount_out_usd ?? "?"}, ${hop} hop, harga ${tx.token_out_usd_price ?? "?"} (${Date.now() - t0} ms)` : `GAGAL: ${q.msg?.slice(0, 120)} (HTTP ${q.http})`);
  }
  t0 = Date.now(); const d = await daftarStrategi(chain).catch(() => null); ok(!!d && (d as { ok?: boolean }).ok !== false, "daftar order strategi GMGN", `${Date.now() - t0} ms`);
  console.log("\nDRY RUN selesai — tidak ada swap yang dikirim.");
  process.exit(0);
})();
