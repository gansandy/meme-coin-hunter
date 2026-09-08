// UJI ORDER STOP-LOSS MANDIRI GMGN (POST /v1/trade/strategy/create, limit_order/stop_loss) pada koin yang SUDAH dipegang.
// Dijalankan oleh USER (bukan bot) pada koin debu. Menambah field yang diminta pesan "missing X" sampai order dibuat
// atau ditolak. Setiap permintaan dicetak utuh. Jeda 6 dtk antar permintaan (batas laju GMGN).
//   cd /opt/memehunter && npx tsx src2/alat/uji-stop-gmgn.ts <chain> <alamat token> <turun % dari harga kini, mis. 30>
import { loadConfig } from "../config.js";
import { permintaanTandaTangan, walletUntuk, alamatToken, gasPrice } from "../dagang/gmgnTrade.js";
import { fetchTokenInfo } from "../collectors/gmgnOpen.js";
import type { Chain } from "../collectors/types.js";
import { rpc } from "../belajar/pantauWalletFomo.js";
loadConfig();
const tidur = (ms: number) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const chain = process.argv[2] as Chain, token = process.argv[3]!, turunPct = Number(process.argv[4] ?? 30);
  const from = walletUntuk(chain);
  if (!from) { console.log("wallet chain tidak ada"); process.exit(1); }
  const info = await fetchTokenInfo(chain, token, 0);
  const harga = info?.price ?? 0;
  if (!harga) { console.log("harga token tidak terbaca dari GMGN"); process.exit(1); }
  const pemicu = harga * (1 - turunPct / 100);
  console.log(`harga kini ${harga.toPrecision(4)} → pemicu stop ${pemicu.toPrecision(4)} (−${turunPct}%)`);
  const nativeAddr = chain === "solana" ? "So11111111111111111111111111111111111111112" : "0x0000000000000000000000000000000000000000";
  const body: Record<string, unknown> = { chain: chain === "robinhood" ? "robinhood" : chain, from_address: from, base_token: alamatToken(chain, token), quote_token: nativeAddr, order_type: "limit_order", sub_order_type: "stop_loss", check_price: pemicu.toString(), slippage: 10 };
  if (chain !== "solana") {
    // gas_price wajib untuk BSC (jawaban GMGN 8 Sep 14:33): ambil dari /v1/trade/gas_price, pakai tingkat "average"/"standard"
    const g = await gasPrice(chain).catch(() => null);
    const d = (g && (g as { ok?: boolean }).ok ? (g as { data?: Record<string, unknown> }).data : null) ?? {};
    let v: unknown = d["average"] ?? d["standard"] ?? d["fast"] ?? d["high"] ?? d["gas_price"] ?? d["gasPrice"];
    if (v && typeof v === "object") { const o = v as Record<string, unknown>; v = o["gas_price"] ?? o["gasPrice"] ?? o["value"] ?? o["price"]; }
    console.log("gas_price dari GMGN:", JSON.stringify(d).slice(0, 200), "→ dipakai:", String(v));
    if (v !== undefined && v !== null) body.gas_price = String(v);
  }
  const tebak = (f: string): unknown => {
    if (/ratio|percent|pct/i.test(f)) return 100;
    if (/price/i.test(f)) return pemicu.toString();
    if (/amount|value|qty|quantity/i.test(f)) return "100%";
    if (/expire|ttl|time|duration/i.test(f)) return Math.floor(Date.now() / 1000) + 24 * 3600;
    if (/side/i.test(f)) return "sell";
    if (/group|tag/i.test(f)) return "STMix";
    return 1;
  };
  if (chain !== "solana") {
    // amount_in wajib > 0 (jawaban GMGN 8 Sep 14:36): seluruh saldo token di wallet, satuan mentah (raw units)
    const pad = (a: string) => "0x" + "0".repeat(24) + a.slice(2).toLowerCase();
    const saldoHex = (await rpc(chain, "eth_call", [{ to: token, data: "0x70a08231" + pad(from).slice(2) }, "latest"])) as string;
    const decHex = (await rpc(chain, "eth_call", [{ to: token, data: "0x313ce567" }, "latest"])) as string;
    const saldo = BigInt(saldoHex || "0x0"), dec = parseInt(decHex || "0x12", 16) || 18;
    console.log(`saldo token di wallet: ${(Number(saldo) / 10 ** dec).toLocaleString()} (raw ${saldo.toString()}, desimal ${dec}) ≈ $${((Number(saldo) / 10 ** dec) * harga).toFixed(2)}`);
    if (saldo === 0n) { console.log("saldo nol — tidak ada yang bisa dipasangi stop"); process.exit(1); }
    body.amount_in = saldo.toString();
  }
  for (let i = 0; i < 8; i++) {
    const r = (await permintaanTandaTangan("POST", "/v1/trade/strategy/create", {}, body).catch((e) => ({ ok: false, http: 0, raw: String(e) }))) as { ok?: boolean; http?: number; raw?: string; msg?: string };
    const teks = String(r.raw ?? r.msg ?? "").replace(/\s+/g, " ");
    console.log(`\n#${i} kirim: ${JSON.stringify(body)}\n   jawab http ${r.http}: ${teks.slice(0, 600)}`);
    if (r.ok) { console.log("\n✅ ORDER STOP DIBUAT. Cek di GMGN → Limit Orders. Field yang dipakai: " + Object.keys(body).join(", ")); break; }
    if (r.http === 429) { console.log("kena batas laju — tunggu, jangan ulang dulu"); break; }
    const m = teks.match(/missing ([a-zA-Z_\.\[\]0-9]+)/);
    if (!m) { console.log("\nditolak dengan alasan di atas — kirim keluaran ini ke Claude."); break; }
    const f = m[1]!; body[f] = tebak(f);
    await tidur(6000);
  }
  process.exit(0);
})();
