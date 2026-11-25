// CEK RH OTOMATIS (27 Okt 2026, boss: "dari alert rh lakukan crawlscan dan cek project … hasilnya keluarkan di alert").
// Jalan di server "Browser" (100.110.122.97), BUKAN di server bot (1 core). Hanya membaca, tanpa GMGN:
//   1. pantau beli 6 wallet RH (sama dengan job bot alarm-wallet-rh) lewat eth_getLogs Transfer;
//   2. tiap token yang dibeli ≥ minUsd → periksa holder (ala CrawlScan + telusur dev 2 lompatan), dev, pasar (DexScreener),
//      proyek (web hidup, CA di web, umur domain) → kirim SATU alert ntfy "🔎 CEK RH" ke topik yang sama.
// Data holder dari SATU eth_getLogs Transfer berfilter alamat token (RPC RH menerima rentang ±2 jt blok bila ada filter alamat).
// Alert beli cepat tetap dari bot (alarm-wallet-rh); alert ini menyusul ±20–60 dtk kemudian.
import fs from "node:fs";
import dns from "node:dns/promises";
import net from "node:net";
import http from "node:http";
import https from "node:https";

const KONFIG = {
  rpc: "https://rpc.mainnet.chain.robinhood.com",
  ntfy: "https://ntfy.sh",
  topik: process.env.NTFY_TOPIK || "",
  minUsd: 5,
  jedaPantauMs: 4_000,
  jedaRpcMs: 400,
  cekUlangMenit: 30,
  blokRiwayat: 20_000_000,         // ±23 hari ke belakang (dibelah otomatis bila RPC menolak)
  dirData: "/var/lib/cek-rh",
  wallet: {
    "0x0fc735ce54de29d20aedef289e9f0c1551de2608": "RH scalper 0fc7",
    "0xa8603745beb925370089ec2af4e220d239b17466": "RH WR 60",
    "0x0691aacf572a4b5ccf2bdf8e58e0c8f7fdb912f2": "RH 0691",
    "0xb43d2bd7364fb4e222fec81dbd6df602e84323c8": "RH cuan",
    "0x76caddc13621f215a4043cb193f61f1ec971847a": "Sachi",
    "0x2f2f3da70d420b6a68d3dca5b1d71ad0c108c185": "RH 2f2f",
    "0x7f7c73aad4d210ec65bccb341df090cd63d49aaa": "RH 7f7c",
    "0x6e0950bb553820c294fe31dc2d6a6e68a56f5c3d": "RH good tech",
  },
};
const T_TRANSFER = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
const PM = "0x8366a39cc670b4001a1121b8f6a443a643e40951";
const WETH = "0x0bd7d308f8e1639fab988df18a8011f41eacad73", USDG = "0x5fc5360d0400a0fd4f2af552add042d716f1d168";
const NOL = "0x0000000000000000000000000000000000000000", DEAD = "0x000000000000000000000000000000000000dead";

// ---------------------------------------------------------------------------------------------------------------------
// FUNGSI MURNI (diuji di uji-cek-rh.mjs)
// ---------------------------------------------------------------------------------------------------------------------
export const pad = (a) => "0x" + a.toLowerCase().replace(/^0x/, "").padStart(64, "0");
export const dariTopic = (t) => "0x" + String(t || "").slice(-40).toLowerCase();

/** Log Transfer token → peta holder: saldo, didapat lewat beli/transfer, blok pertama, jual (ke pool). */
export function bangunHolder(logs, pool) {
  const H = new Map(), kaki = [];
  const ambil = (a) => { if (!H.has(a)) H.set(a, { saldo: 0n, beli: 0n, terima: 0n, jual: 0n, kirim: 0n, blokPertama: null }); return H.get(a); };
  let blokMint = null;
  for (const l of logs) {
    const dari = dariTopic(l.topics[1]), ke = dariTopic(l.topics[2]), n = BigInt(l.data === "0x" ? 0 : l.data), blok = parseInt(l.blockNumber, 16);
    if (dari === NOL && blokMint === null) blokMint = blok;
    if (dari !== NOL) { const d = ambil(dari); d.saldo -= n; if (ke === NOL || ke === DEAD) d.bakar = (d.bakar ?? 0n) + n; else if (pool.has(ke)) d.jual += n; else d.kirim += n; }
    const k = ambil(ke); k.saldo += n;
    if (pool.has(dari) || dari === NOL) k.beli += n; else k.terima += n;
    if (k.blokPertama === null) k.blokPertama = blok;
    if (!pool.has(dari) && !pool.has(ke) && dari !== NOL && ke !== DEAD) kaki.push({ dari, ke, n, blok });
  }
  return { H, kaki, blokMint };
}

/** Union-find sederhana: wallet yang saling transfer token digabung jadi satu "operator". */
export function operator(holderTop, kaki) {
  const induk = new Map(holderTop.map((a) => [a, a]));
  const cari = (a) => { while (induk.get(a) !== a) a = induk.get(a); return a; };
  for (const k of kaki) if (induk.has(k.dari) && induk.has(k.ke)) induk.set(cari(k.dari), cari(k.ke));
  const grup = new Map();
  for (const a of holderTop) { const r = cari(a); grup.set(r, [...(grup.get(r) ?? []), a]); }
  return [...grup.values()];
}

/** Telusur token dev sampai 2 lompatan: wallet penerima dan berapa yang akhirnya dijual ke pool. */
export function jejakDev(dev, kaki, H) {
  if (!dev) return { wallet: [], jual: 0n, pegang: 0n };
  const l1 = new Set(kaki.filter((k) => k.dari === dev).map((k) => k.ke));
  const l2 = new Set(kaki.filter((k) => l1.has(k.dari)).map((k) => k.ke));
  const semua = [...new Set([...l1, ...l2])].filter((a) => a !== dev);
  let jual = 0n, pegang = 0n;
  for (const a of [dev, ...semua]) { const h = H.get(a); if (h) { jual += h.jual; pegang += h.saldo > 0n ? h.saldo : 0n; } }
  return { wallet: semua, jual, pegang };
}

/** Skor 0–100 (100 = bersih) + label + alasan, bobot meniru CrawlScan (operator 35, virgin 25, transfer 20, sniper 10, konsentrasi 10). */
export function skor(f) {
  let s = 100; const why = [];
  const kurangi = (n, alasan) => { if (n > 0.5) { s -= n; why.push(alasan); } };
  kurangi(Math.min(35, f.dampakDumpPct * 1.2), `dump operator terbesar −${f.dampakDumpPct.toFixed(0)} %`);
  kurangi(Math.min(25, f.virginPct * 1.5), `${f.virginPct.toFixed(0)} % float di wallet perawan`);
  kurangi(Math.min(20, f.transferPct * 1.2), `${f.transferPct.toFixed(0)} % float didapat lewat transfer`);
  kurangi(Math.min(10, f.sniperPct), `${f.sniperPct.toFixed(0)} % float sniper ≤30 dtk`);
  kurangi(Math.max(0, Math.min(10, (f.top10Pct - 25) / 3)), `top 10 pegang ${f.top10Pct.toFixed(0)} %`);
  if (f.devJualUsd > 50) { s -= 15; why.push(`dev & jaringannya sudah jual ±$${Math.round(f.devJualUsd)}`); }
  if (f.pack >= 3) { s -= 10; why.push(`${f.pack} wallet baru beli di blok yang sama`); }
  s = Math.max(0, Math.round(s));
  return { s, label: s >= 80 ? "CLEAN" : s >= 60 ? "OK" : s >= 35 ? "RISKY" : "DANGER", why };
}

// ---------------------------------------------------------------------------------------------------------------------
// JARINGAN
// ---------------------------------------------------------------------------------------------------------------------
let rpcTerakhir = 0;
async function rpc(method, params) {
  for (let i = 0; i < 4; i++) {
    const tunggu = rpcTerakhir + KONFIG.jedaRpcMs - Date.now();
    if (tunggu > 0) await new Promise((r) => setTimeout(r, tunggu));
    rpcTerakhir = Date.now();
    try {
      const r = await fetch(KONFIG.rpc, { method: "POST", headers: { "Content-Type": "application/json" }, signal: AbortSignal.timeout(20_000),
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
      if (r.status === 429) { await new Promise((x) => setTimeout(x, 3000 * (i + 1))); continue; }
      const j = await r.json();
      if (j.error) throw new Error(j.error.message);
      return j.result;
    } catch (e) { if (i === 3) throw e; await new Promise((x) => setTimeout(x, 1500)); }
  }
}
const panggil = async (to, data) => { try { return await rpc("eth_call", [{ to, data }, "latest"]); } catch { return null; } };
const alamatDari = (hex) => (hex && hex.length >= 66 ? "0x" + hex.slice(-40).toLowerCase() : null);
const teksDari = (hex) => { try { const h = hex.replace(/^0x/, ""); const n = parseInt(h.slice(64, 128), 16); return Buffer.from(h.slice(128, 128 + n * 2), "hex").toString("utf8").replace(/[^\x20-\x7e]/g, ""); } catch { return "?"; } };
/** eth_getLogs berfilter alamat; bila RPC menolak/kosong-aneh, rentang dibelah dua (maks 5 tingkat). */
async function logsToken(ca, dari, sampai, tingkat = 0) {
  try {
    const r = await rpc("eth_getLogs", [{ address: ca, topics: [T_TRANSFER], fromBlock: "0x" + dari.toString(16), toBlock: "0x" + sampai.toString(16) }]);
    if (Array.isArray(r)) return r;
    throw new Error("bukan array");
  } catch (e) {
    if (tingkat >= 12 || sampai - dari < 200) throw e;
    const t = Math.floor((dari + sampai) / 2);
    return [...(await logsToken(ca, dari, t, tingkat + 1)), ...(await logsToken(ca, t + 1, sampai, tingkat + 1))];
  }
}
/** Pons V2: socials() → [twitter, telegram, discord, website, farcaster] (tuple string dinamis). */
function dekodeSosial(hex) {
  try {
    const h = hex.replace(/^0x/, ""), w = (i) => parseInt(h.slice(i * 64, i * 64 + 64), 16);
    return [0, 1, 2, 3, 4].map((i) => { const o = w(i) * 2, n = parseInt(h.slice(o, o + 64), 16); return Buffer.from(h.slice(o + 64, o + 64 + n * 2), "hex").toString("utf8"); });
  } catch { return []; }
}
const getJson = async (u, ms = 12_000) => { try { const r = await fetch(u, { signal: AbortSignal.timeout(ms) }); return r.ok ? await r.json() : null; } catch { return null; } };

let ethUsd = { nilai: 0, pada: 0 };
async function hargaEth() {
  if (Date.now() - ethUsd.pada < 300_000 && ethUsd.nilai) return ethUsd.nilai;
  const j = await getJson("https://api.coingecko.com/api/v3/simple/price?ids=ethereum&vs_currencies=usd");
  if (j?.ethereum?.usd) ethUsd = { nilai: j.ethereum.usd, pada: Date.now() };
  return ethUsd.nilai || 2500;
}

async function umurDomain(url) {
  try {
    const d = new URL(url).hostname.replace(/^www\./, "");
    const tld = d.split(".").pop();
    const sumber = tld === "xyz" ? `https://rdap.centralnic.com/xyz/domain/${d}` : `https://rdap.org/domain/${d}`;
    const r = await fetch(sumber, { redirect: "follow", signal: AbortSignal.timeout(12_000) });
    const j = r.ok ? await r.json() : null;
    const reg = j?.events?.find((e) => e.eventAction === "registration")?.eventDate;
    return reg ? (Date.now() - Date.parse(reg)) / 86_400_000 : null;
  } catch { return null; }
}

/** FUNGSI MURNI: IP privat/lokal/Tailscale/link-local (tidak boleh di-fetch — URL web token diisi pembuat token, server ini punya
 *  Chrome DevTools 127.0.0.1:9222 & noVNC di Tailscale). */
export function ipTerlarang(ip) {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split(".").map(Number);
    return a === 0 || a === 10 || a === 127 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || a >= 224;
  }
  const v = ip.toLowerCase();
  if (v.startsWith("::ffff:")) return ipTerlarang(v.slice(7));
  return v === "::" || v === "::1" || v.startsWith("fc") || v.startsWith("fd") || v.startsWith("fe8") || v.startsWith("fe9") || v.startsWith("fea") || v.startsWith("feb");
}
async function urlAman(u) {
  let p; try { p = new URL(u); } catch { return false; }
  if (p.protocol !== "http:" && p.protocol !== "https:") return false;
  const host = p.hostname.replace(/^\[|\]$/g, "");
  if (net.isIP(host)) return false; // web proyek asli memakai nama domain; IP mentah (termasuk ::ffff:hex) ditolak
  try { const ips = await dns.lookup(host, { all: true }); return ips.length > 0 && ips.every((x) => !ipTerlarang(x.address)); } catch { return false; }
}
/** Lookup DNS yang menolak IP terlarang — dipakai SAAT menyambung, jadi IP yang dicek = IP yang dipakai (anti DNS rebinding). */
function lookupAman(host, opts, cb) {
  dns.lookup(host, { all: true }).then((ips) => {
    const ok = ips.filter((x) => !ipTerlarang(x.address));
    if (!ok.length || ok.length !== ips.length) return cb(new Error("ip ditolak"));
    if (opts && opts.all) cb(null, ok); else cb(null, ok[0].address, ok[0].family);
  }, cb);
}
/** GET satu URL: redirect manual (maks 3, tiap lompatan divalidasi), hanya teks/HTML, isi dibaca maks 2 MB lalu diputus. */
async function fetchAman(url) {
  let u = url;
  for (let i = 0; i < 4; i++) {
    if (!(await urlAman(u))) throw new Error("url ditolak");
    const hasil = await new Promise((selesai, gagal) => {
      const mod = u.startsWith("https:") ? https : http;
      const req = mod.get(u, { lookup: lookupAman, timeout: 12_000, signal: AbortSignal.timeout(15_000), headers: { "User-Agent": "Mozilla/5.0", Accept: "text/html" } }, (res) => {
        const lok = res.statusCode >= 300 && res.statusCode < 400 ? res.headers.location : null;
        const jenis = String(res.headers["content-type"] || "text/html");
        if (lok || !/text|html|json/.test(jenis)) { res.resume(); return selesai({ status: res.statusCode, lok, isi: "" }); }
        const potong = []; let n = 0;
        res.on("data", (c) => { n += c.length; if (n > 2_000_000) { res.destroy(); return; } potong.push(c); });
        res.on("close", () => selesai({ status: res.statusCode, lok: null, isi: Buffer.concat(potong).toString("utf8") }));
        res.on("error", gagal);
      });
      req.on("timeout", () => req.destroy(new Error("timeout")));
      req.on("error", gagal);
    });
    if (!hasil.lok) return hasil;
    u = new URL(hasil.lok, u).toString();
  }
  throw new Error("redirect terlalu banyak");
}

async function cekWeb(url, ca) {
  if (!url) return null;
  try {
    const r = await fetchAman(url);
    const html = r.isi.toLowerCase();
    return { status: r.status, caDiWeb: html.includes(ca.toLowerCase()), umurHari: await umurDomain(url) };
  } catch { return { status: 0, caDiWeb: false, umurHari: await umurDomain(url) }; }
}

// ---------------------------------------------------------------------------------------------------------------------
// ANALISA SATU TOKEN
// ---------------------------------------------------------------------------------------------------------------------
async function analisa(ca) {
  const [symHex, devHex, curveHex, supHex, decHex, sosHex] = await Promise.all([
    panggil(ca, "0x95d89b41"), panggil(ca, "0xd5f39488"), panggil(ca, "0x7165485d"), panggil(ca, "0x18160ddd"), panggil(ca, "0x313ce567"), panggil(ca, "0x53cd512a")]);
  const sosial = sosHex ? dekodeSosial(sosHex) : [];
  const sym = (symHex ? teksDari(symHex) : "?").replace(/[^A-Za-z0-9$_. -]/g, "").slice(0, 20) || "?";
  const dev = alamatDari(devHex), curve = alamatDari(curveHex);
  const dec = decHex ? parseInt(decHex, 16) : 18, sup = supHex ? BigInt(supHex) : 10n ** 27n;
  const top = parseInt(await rpc("eth_blockNumber", []), 16);
  const logs = await logsToken(ca, Math.max(0, top - KONFIG.blokRiwayat), top);
  const pool = new Set([PM, NOL, DEAD, ca.toLowerCase(), ...(curve ? [curve] : [])]);
  // kontrak di antara pemegang terbesar & pengirim token ke 40 holder teratas = kurva/router/pool → bukan "orang"
  let tahap = bangunHolder(logs, pool);
  const calon = new Set([...tahap.H.entries()].filter(([a, h]) => !pool.has(a) && h.saldo > 0n).sort((x, y) => (y[1].saldo > x[1].saldo ? 1 : -1)).slice(0, 40).map(([a]) => a));
  for (const l of logs) { const ke = dariTopic(l.topics[2]); if (calon.has(ke)) calon.add(dariTopic(l.topics[1])); }
  for (const a of [...calon].slice(0, 80)) { if (pool.has(a)) continue; try { const kode = await rpc("eth_getCode", [a, "latest"]); if (kode && kode.length > 2) pool.add(a); } catch {} }
  const { H, kaki, blokMint } = bangunHolder(logs, pool);
  // float beredar = suplai minus yang ada di pool/kurva/burn
  let diPool = 0n; for (const a of pool) { const h = H.get(a); if (h && h.saldo > 0n) diPool += h.saldo; }
  const float = sup - diPool > 0n ? sup - diPool : 1n;
  const pct = (n) => Number((n * 10000n) / float) / 100;
  const holder = [...H.entries()].filter(([a, h]) => !pool.has(a) && h.saldo > 0n).sort((x, y) => (y[1].saldo > x[1].saldo ? 1 : -1));
  const top20 = holder.slice(0, 20);
  const nonce = {};
  for (const [a] of top20) { try { nonce[a] = parseInt(await rpc("eth_getTransactionCount", [a, "latest"]), 16); } catch { nonce[a] = null; } }
  const ops = operator(top20.map(([a]) => a), kaki);
  const opSaldo = ops.map((g) => g.reduce((s, a) => s + H.get(a).saldo, 0n)).sort((x, y) => (y > x ? 1 : -1));
  const dex = await getJson(`https://api.dexscreener.com/latest/dex/tokens/${ca}`);
  const pair = (dex?.pairs ?? []).filter((p) => p.chainId === "robinhood").sort((a, b) => (b.liquidity?.usd ?? 0) - (a.liquidity?.usd ?? 0))[0];
  // harga/MC/likuiditas utama dari GeckoTerminal (juga paham kurva Pons yang belum bonding); DexScreener untuk transaksi & tautan
  const gt = (await getJson(`https://api.geckoterminal.com/api/v2/networks/robinhood/tokens/${ca}`))?.data?.attributes;
  const harga = gt?.price_usd ? Number(gt.price_usd) : pair ? Number(pair.priceUsd) : null;
  const mc = gt?.fdv_usd ? Number(gt.fdv_usd) : pair?.marketCap ?? pair?.fdv ?? null;
  const liq = Math.max(Number(gt?.total_reserve_in_usd ?? 0), Number(pair?.liquidity?.usd ?? 0)) || null;
  const graduasi = gt?.launchpad_details ? (gt.launchpad_details.completed ? "sudah bonding" : `kurva ${Number(gt.launchpad_details.graduation_percentage).toFixed(0)} %`) : null;
  const usdToken = (n) => (harga ? (Number(n) / 10 ** dec) * harga : 0);
  const opTerbesarUsd = opSaldo[0] ? usdToken(opSaldo[0]) : 0;
  const dampakDumpPct = liq && opTerbesarUsd ? (opTerbesarUsd / (liq / 2 + opTerbesarUsd)) * 100 : 0;
  const virgin = top20.filter(([a]) => nonce[a] !== null && nonce[a] <= 1).reduce((s, [, h]) => s + h.saldo, 0n);
  const transfer = top20.filter(([, h]) => h.terima > h.beli).reduce((s, [, h]) => s + h.saldo, 0n);
  const sniper = blokMint === null ? 0n : top20.filter(([, h]) => h.blokPertama !== null && h.blokPertama - blokMint <= 300).reduce((s, [, h]) => s + h.saldo, 0n);
  const top10 = top20.slice(0, 10).reduce((s, [, h]) => s + h.saldo, 0n);
  const perBlok = {}; for (const [a, h] of top20) if (nonce[a] !== null && nonce[a] <= 3 && h.beli > 0n) perBlok[h.blokPertama] = (perBlok[h.blokPertama] ?? 0) + 1;
  const pack = Math.max(0, ...Object.values(perBlok));
  const jd = jejakDev(dev, kaki, H);
  const f = { dampakDumpPct, virginPct: pct(virgin), transferPct: pct(transfer), sniperPct: pct(sniper), top10Pct: pct(top10),
    devJualUsd: usdToken(jd.jual), pack };
  const web = pair?.info?.websites?.[0]?.url || sosial[3] || null;
  const x = pair?.info?.socials?.find((s) => s.type === "twitter")?.url || sosial[0] || null;
  return {
    ca, sym, dev, graduasi, top20: top20.length, operator: ops.length, mc, liq, f, sk: skor(f),
    devWallet: jd.wallet, devPegangPct: pct(jd.pegang), devJualUsd: f.devJualUsd,
    riwayatLengkap: blokMint !== null,
    umurJam: pair?.pairCreatedAt ? (Date.now() - pair.pairCreatedAt) / 3_600_000 : null,
    h1: pair?.txns?.h1 ?? null, vol1: pair?.volume?.h1 ?? null,
    web: web ? { url: web, ...(await cekWeb(web, ca)) } : null, x,
  };
}

function susun(a, pembeli) {
  const k = (n) => (n == null ? "?" : n >= 1e6 ? `$${(n / 1e6).toFixed(1)}jt` : `$${(n / 1e3).toFixed(1)}K`);
  const ikon = { CLEAN: "🟢", OK: "🟡", RISKY: "🟠", DANGER: "🔴" }[a.sk.label];
  const baris = [
    `${pembeli} beli · MC ${k(a.mc)} · liq ${k(a.liq)}${a.graduasi ? " · " + a.graduasi : ""} · umur ${a.umurJam == null ? "?" : a.umurJam < 48 ? a.umurJam.toFixed(1) + " j" : (a.umurJam / 24).toFixed(1) + " hr"}`,
    `Holder: ${a.top20} teratas → ${a.operator} orang · dump terbesar −${a.f.dampakDumpPct.toFixed(0)} % · sniper ${a.f.sniperPct.toFixed(0)} % · perawan ${a.f.virginPct.toFixed(0)} % · transfer ${a.f.transferPct.toFixed(0)} %${a.f.pack >= 3 ? ` · PACK ${a.f.pack}` : ""}`,
    a.dev ? `Dev: ${a.devJualUsd > 50 ? `⚠️ jaringan dev jual ±$${Math.round(a.devJualUsd)}` : "tidak jual"}${a.devWallet.length ? ` · token dev ke ${a.devWallet.length} wallet (pegang ${a.devPegangPct.toFixed(1)} %)` : ""}` : "Dev: tidak terbaca (bukan Pons V2?)",
    a.x ? `X: @${((h) => (/^[A-Za-z0-9_]{1,15}$/.test(h) ? h : "?"))(String(a.x).replace(/^https?:\/\/(www\.)?(x|twitter)\.com\//, "").split(/[/?]/)[0])}` : "X: tidak ada",
    a.web ? `Web: ${a.web.status === 200 ? "✅ hidup" : `❌ ${a.web.status}`} · CA di web ${a.web.caDiWeb ? "✅" : "—"} · domain ${a.web.umurHari == null ? "?" : a.web.umurHari.toFixed(0) + " hr"}` : "Web: tidak ada",
    a.h1 ? `1 jam: ${a.h1.buys} beli / ${a.h1.sells} jual · vol ${k(a.vol1)}` : "",
    a.sk.why.length ? `⚠️ ${a.sk.why.slice(0, 3).join("; ")}` : "Tidak ada tanda bahaya holder.",
    a.riwayatLengkap ? "" : "(riwayat > 23 hari, holder dihitung sebagian)",
    `CA: ${a.ca}`,
  ].filter(Boolean);
  return { title: `🔎 CEK RH · ${a.sym} · ${ikon} ${a.sk.s} ${a.sk.label}`, message: baris.join("\n") };
}

async function kirim(isi, ca) {
  if (!KONFIG.topik) { console.log(isi.title + "\n" + isi.message); return; }
  const url = `https://gmgn.ai/robinhood/token/0xalpha_${ca}`;
  const r = await fetch(KONFIG.ntfy, { method: "POST", headers: { "Content-Type": "application/json" }, signal: AbortSignal.timeout(10_000),
    body: JSON.stringify({ topic: KONFIG.topik, priority: 4, tags: ["mag"], ...isi, click: url, actions: [{ action: "view", label: "Buka di GMGN", url, clear: true }] }) });
  if (!r.ok) console.error("ntfy", r.status);
}

// ---------------------------------------------------------------------------------------------------------------------
// PANTAU BELI WALLET → ANTRE → CEK
// ---------------------------------------------------------------------------------------------------------------------
const memoriFile = `${KONFIG.dirData}/memori.json`;
const memori = (() => { try { return JSON.parse(fs.readFileSync(memoriFile, "utf8")); } catch { return { kursor: 0, dicek: {} }; } })();
const simpan = () => { try { fs.mkdirSync(KONFIG.dirData, { recursive: true }); fs.writeFileSync(memoriFile, JSON.stringify(memori)); } catch (e) { console.error("simpan", e.message); } };
const antre = new Map(); // token → nama pembeli

async function usdBeli(tx, wallet) {
  const t = await rpc("eth_getTransactionByHash", [tx]);
  if (!t || t.from.toLowerCase() !== wallet) return null;   // airdrop / kiriman orang lain
  const rc = await rpc("eth_getTransactionReceipt", [tx]);
  let eth = Number(BigInt(t.value || "0x0")) / 1e18, usdg = 0;
  for (const l of rc?.logs ?? []) {
    if (l.topics[0] !== T_TRANSFER || dariTopic(l.topics[1]) !== wallet) continue;
    const n = Number(BigInt(l.data === "0x" ? 0 : l.data));
    if (l.address.toLowerCase() === WETH) eth += n / 1e18; else if (l.address.toLowerCase() === USDG) usdg += n / 1e6;
  }
  return eth * (await hargaEth()) + usdg;
}

async function pantau() {
  const top = parseInt(await rpc("eth_blockNumber", []), 16);
  const dari = memori.kursor && top - memori.kursor < 6000 ? memori.kursor : top - 50;
  const logs = await rpc("eth_getLogs", [{ topics: [T_TRANSFER, null, Object.keys(KONFIG.wallet).map(pad)], fromBlock: "0x" + dari.toString(16), toBlock: "0x" + top.toString(16) }]);
  for (const l of logs) {
    const token = l.address.toLowerCase(), w = dariTopic(l.topics[2]);
    if (token === WETH || token === USDG) continue;
    const terakhir = memori.dicek[token] ?? 0;
    if (Date.now() - terakhir < KONFIG.cekUlangMenit * 60_000 || antre.has(token)) continue;
    const usd = await usdBeli(l.transactionHash, w).catch(() => null);
    if (usd === null || usd < KONFIG.minUsd) continue;
    antre.set(token, `${KONFIG.wallet[w]} ($${Math.round(usd)})`);
  }
  memori.kursor = top + 1;
}

async function prosesAntre() {
  for (const [token, pembeli] of [...antre]) {
    antre.delete(token);
    memori.dicek[token] = Date.now();
    try { await kirim(susun(await analisa(token), pembeli), token); console.log(new Date().toISOString(), "cek", token, pembeli); }
    catch (e) { console.error("analisa", token, e.message); }
  }
  for (const [t, w] of Object.entries(memori.dicek)) if (Date.now() - w > 7 * 86_400_000) delete memori.dicek[t];
}

if (process.argv[2] === "--cek") {           // uji manual: node cekRh.mjs --cek <CA>  (tanpa topik → cetak ke layar)
  const a = await analisa(process.argv[3].toLowerCase());
  await kirim(susun(a, process.argv[4] || "uji"), a.ca);
} else if (process.argv[1]?.endsWith("cekRh.mjs")) {
  console.log("cek-rh mulai, wallet", Object.keys(KONFIG.wallet).length, "topik", KONFIG.topik ? "ada" : "KOSONG (cetak saja)");
  for (;;) {
    try { await pantau(); await prosesAntre(); simpan(); } catch (e) { console.error("putaran", e.message); }
    await new Promise((r) => setTimeout(r, KONFIG.jedaPantauMs));
  }
}
