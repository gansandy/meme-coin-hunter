// 🛡 PEMANTAU DOMPET PENJAGA real-time (24 Okt 2026). Satu WebSocket Helius `logsSubscribe {mentions:[wallet]}` untuk tiap dompet
// di belajar/penjagaDompet.ts (terpisah dari jalur cepat QuickNode yang sudah penuh 100 wallet). Notifikasi → getTransaction
// (maxSupportedTransactionVersion 1) → bacaTxSolana → BELI dicatat (kv penjaga_dompet_beli, 500 terakhir) → putuskanAlarm:
// KERUMUNAN (≥ 2 penjaga beli mint sama ≤ 10 mnt) / TIER_A (penjaga A beli ≥ $200) → kartu ke topik conviction + token masuk
// penjaga_pantau. Pantauan saja: tidak membuka posisi. Rem: antrean ≤ 300, ≤ 3 getTransaction/dtk, dompet banjir (> 60 notif/mnt)
// dilepas 24 jam, kartu ≤ 8/jam.
import { getConfig } from "../config.js";
import { kvGetJson, kvSetJson } from "../db/database.js";
import { notifyPipa } from "../events.js";
import { logger } from "../util/logger.js";
import { rpcSolana, samarkanUrl } from "../dagang/solanaRpc.js";
import { hargaNativeUsd } from "../dagang/gmgnTrade.js";
import { fetchPairsForTokens } from "../collectors/dexscreener.js";
import { bacaTxSolana, type TxParsedSol } from "./pantauWalletCepat.js";
import { daftarDompetPenjaga, putuskanAlarm, ATURAN_ALARM, type AlarmPenjaga, type BeliPenjaga, type DompetPenjaga } from "../belajar/penjagaDompet.js";
import { PENJAGA, pantauPenjaga } from "../belajar/penjaga.js";

const KV_BELI = "penjaga_dompet_beli";
const MAKS_KARTU_JAM = 8;
const BANJIR_PER_MENIT = 60;

interface WsLike { readyState: number; send(d: string): void; close(): void; onopen: ((e: unknown) => void) | null; onmessage: ((e: { data: unknown }) => void) | null; onerror: ((e: unknown) => void) | null; onclose: ((e: unknown) => void) | null }

let sock: WsLike | null = null;
let kunci = "";
let sambungTerakhir = 0;
const idKe = new Map<number, DompetPenjaga>();
const subKe = new Map<number, DompetPenjaga>();
const hitung = new Map<number, { mulai: number; n: number }>();
const antrean: Array<{ sig: string; d: DompetPenjaga }> = [];
const sudah = new Set<string>();
let pekerja = false;
let beli: BeliPenjaga[] | null = null;
// disimpan di kv supaya restart tidak mengirim ulang kartu yang sama (24 Okt: PARK terkirim 2× sesudah restart)
let alarmTerakhir: Map<string, number> | null = null;
function peta(): Map<string, number> { if (!alarmTerakhir) alarmTerakhir = new Map(Object.entries(kvGetJson<Record<string, number>>("penjaga_dompet_alarm", {}))); return alarmTerakhir; }
let kartuJam: number[] = [];
export const statPenjagaDompet = { pesan: 0, tx: 0, beli: 0, alarm: 0, sambung: 0 };

function muatBeli(): BeliPenjaga[] { if (!beli) beli = kvGetJson<BeliPenjaga[]>(KV_BELI, []); return beli; }

/** URL WebSocket Helius: fomoWallet.wss.solana, selain itu turunan RPC Solana pertama yang Helius. */
function urlWs(): string | null {
  const cfg = getConfig();
  const w = cfg.fomoWallet.wss["solana"];
  if (w) return w;
  const rpc = (cfg.fomoWallet.rpc["solana"] ?? []).find((u) => /helius/i.test(u)) ?? cfg.fomoWallet.rpc["solana"]?.[0];
  return rpc && /^https:/i.test(rpc) ? rpc.replace(/^https:/i, "wss:") : null;
}

function banjir(): Record<string, number> { return kvGetJson<Record<string, number>>("penjaga_dompet_banjir", {}); }

function tutup(): void { if (sock) { try { sock.close(); } catch { /* abaikan */ } } sock = null; idKe.clear(); subKe.clear(); hitung.clear(); }

function pastikanSoket(daftar: DompetPenjaga[]): void {
  const k = daftar.map((d) => d.w).sort().join(",");
  if (sock && sock.readyState <= 1 && k === kunci) return;
  if (Date.now() - sambungTerakhir < 20_000) return;
  const url = urlWs();
  const Ctor = (globalThis as unknown as { WebSocket?: new (u: string) => WsLike }).WebSocket;
  if (!url || !Ctor || !daftar.length) return;
  tutup();
  sambungTerakhir = Date.now();
  kunci = k;
  let s: WsLike;
  try { s = new Ctor(url); } catch (err) { logger.warn(`penjaga-dompet: WebSocket gagal dibuka — ${String(err).slice(0, 80)}`); return; }
  sock = s;
  s.onopen = () => {
    statPenjagaDompet.sambung++;
    daftar.forEach((d, i) => { const id = 5000 + i; idKe.set(id, d); s.send(JSON.stringify({ jsonrpc: "2.0", id, method: "logsSubscribe", params: [{ mentions: [d.w] }, { commitment: "confirmed" }] })); });
    logger.info(`penjaga-dompet: WebSocket tersambung (${daftar.length} dompet, ${samarkanUrl(url)})`);
  };
  s.onmessage = (m) => {
    try {
      statPenjagaDompet.pesan++;
      const j = JSON.parse(String(m.data)) as { id?: number; result?: number; params?: { subscription?: number; result?: { value?: { signature?: string; err?: unknown } } } };
      if (typeof j.id === "number" && typeof j.result === "number") { const d = idKe.get(j.id); if (d) subKe.set(j.result, d); return; }
      const sub = j.params?.subscription, sig = j.params?.result?.value?.signature;
      if (sub === undefined || !sig || j.params?.result?.value?.err) return;
      const d = subKe.get(sub);
      if (!d) return;
      const now = Date.now();
      const h = hitung.get(sub);
      if (!h || now - h.mulai > 60_000) hitung.set(sub, { mulai: now, n: 1 });
      else if (++h.n > BANJIR_PER_MENIT) {
        subKe.delete(sub); hitung.delete(sub);
        try { s.send(JSON.stringify({ jsonrpc: "2.0", id: 9_500_000 + sub, method: "logsUnsubscribe", params: [sub] })); } catch { /* abaikan */ }
        const b = banjir(); b[d.w] = now; kvSetJson("penjaga_dompet_banjir", b);
        logger.warn(`penjaga-dompet: ${d.w} banjir notifikasi — dilepas 24 jam`);
        return;
      }
      const kk = `${sig}|${d.w}`;
      if (sudah.has(kk)) return;
      sudah.add(kk); if (sudah.size > 20_000) sudah.clear();
      if (antrean.length >= 300) antrean.shift();
      antrean.push({ sig, d });
      if (!pekerja) void kerjakan();
    } catch { /* pesan tidak terbaca */ }
  };
  s.onerror = () => { if (sock === s) tutup(); };
  s.onclose = () => { if (sock === s) tutup(); };
}

async function ambilTx(sig: string): Promise<TxParsedSol | null> {
  for (let i = 0; i < 4; i++) {
    try {
      const t = await rpcSolana<TxParsedSol | null>("getTransaction", [sig, { encoding: "jsonParsed", commitment: "confirmed", maxSupportedTransactionVersion: 1 }]);
      if (t?.meta) return t;
    } catch { /* coba lagi */ }
    await new Promise((r) => setTimeout(r, 500 * (i + 1)));
  }
  return null;
}

let solUsd: { t: number; v: number } | null = null;
async function hargaSol(): Promise<number | null> {
  if (solUsd && Date.now() - solUsd.t < 120_000) return solUsd.v;
  try { const v = await hargaNativeUsd("solana"); if (v) solUsd = { t: Date.now(), v }; } catch { /* abaikan */ }
  return solUsd?.v ?? null;
}

async function kerjakan(): Promise<void> {
  pekerja = true;
  try {
    while (antrean.length) {
      const { sig, d } = antrean.shift()!;
      try {
        statPenjagaDompet.tx++;
        const tx = await ambilTx(sig);
        const b = bacaTxSolana(tx, d.w);
        if (b.jenis === "beli" && b.token) {
          const sol = b.usdcKeluar >= 0.5 ? null : await hargaSol();
          const usd = b.usdcKeluar >= 0.5 ? b.usdcKeluar : sol !== null && b.solKeluar > 0 ? b.solKeluar * sol : null;
          const L = muatBeli();
          L.push({ w: d.w, tier: d.tier, mint: b.token, usd: usd === null ? null : Math.round(usd), ts: b.waktuBlok ?? Date.now(), sig });
          if (L.length > 500) L.splice(0, L.length - 500);
          kvSetJson(KV_BELI, L);
          statPenjagaDompet.beli++;
          await periksaAlarm();
        }
      } catch (err) { logger.debug(`penjaga-dompet: proses ${sig.slice(0, 8)} gagal — ${String(err).slice(0, 80)}`); }
      await new Promise((r) => setTimeout(r, 340));
    }
  } finally { pekerja = false; }
}

const esc = (s: string): string => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const fUsd = (x: number | null | undefined): string => x === null || x === undefined ? "?" : x >= 1e6 ? `$${(x / 1e6).toFixed(2)} jt` : x >= 1e3 ? `$${(x / 1e3).toFixed(1)}K` : `$${Math.round(x)}`;

/** Kartu Telegram untuk satu alarm (fungsi murni kecuali info token yang diberikan pemanggil). */
export function susunKartuAlarm(a: AlarmPenjaga, info: { simbol: string | null; mcap: number | null }): string {
  const judul = a.jenis === "KERUMUNAN"
    ? `🛡🚨 <b>ALARM KERUMUNAN PENJAGA</b> — ${new Set(a.beli.filter((b) => b.tier !== "T").map((b) => b.w)).size} dompet penjaga beli ≤ ${ATURAN_ALARM.jendelaMs / 60_000} mnt`
    : `🛡🅰️ <b>PENJAGA TIER S/A MASUK</b>`;
  const tot = a.beli.reduce((s, b) => s + (b.usd ?? 0), 0);
  const baris = a.beli.slice(0, 8).map((b) => `• tier ${b.tier} · ${fUsd(b.usd)}\n<code>${b.w}</code>`);
  return [
    judul,
    `<b>${esc(info.simbol ?? "?")}</b> · MC ${fUsd(info.mcap)} · total beli ${fUsd(tot)}`,
    `<code>${a.mint}</code>`,
    ...baris,
    `<a href="https://gmgn.ai/sol/token/${a.mint}">GMGN</a> · /penjaga ${a.mint}`,
    "<i>Dompet penjaga = hasil riset 53 token @cryptoiz_IDN (menahan ≥ 80 % saat turun ≥ 40 %). Data pantauan, bukan saran beli.</i>",
  ].join("\n");
}

async function periksaAlarm(): Promise<void> {
  const now = Date.now();
  kartuJam = kartuJam.filter((t) => now - t < 3_600_000);
  const pt = peta();
  for (const [m, t] of pt) if (now - t > 86_400_000) pt.delete(m);
  const alarm = putuskanAlarm(muatBeli(), now, pt);
  for (const a of alarm) {
    pt.set(a.mint, now);
    kvSetJson("penjaga_dompet_alarm", Object.fromEntries(pt));
    if (kartuJam.length >= MAKS_KARTU_JAM) { logger.info(`penjaga-dompet: alarm ${a.jenis} ${a.mint} (kartu dibatasi)`); continue; }
    let info = { simbol: null as string | null, mcap: null as number | null };
    try { const t = (await fetchPairsForTokens("solana", [a.mint], 20_000))[0]; if (t) info = { simbol: t.symbol ?? null, mcap: t.mcapUsd ?? null }; } catch { /* tanpa info */ }
    notifyPipa(PENJAGA.topik, susunKartuAlarm(a, info));
    kartuJam.push(now);
    statPenjagaDompet.alarm++;
    try { pantauPenjaga("solana", a.mint, `dompet:${a.jenis.toLowerCase()}`); } catch { /* abaikan */ }
    logger.info(`penjaga-dompet: kartu ${a.jenis} ${info.simbol ?? "?"} ${a.mint}`);
  }
}

/** Job 60 dtk: jaga soket tetap hidup dengan daftar dompet terbaru (tanpa dompet banjir 24 jam). */
export async function pantauPenjagaDompetTick(): Promise<void> {
  const b = banjir(), now = Date.now();
  const daftar = daftarDompetPenjaga().filter((d) => !(b[d.w] && now - b[d.w]! < 86_400_000));
  pastikanSoket(daftar);
  await Promise.resolve();
}

export function hentikanPenjagaDompet(): void { tutup(); antrean.length = 0; }

/** /penjaga: dompet penjaga (daftar riset) yang MASIH memegang token ini — saldo dicek via RPC, per tier. */
export async function cekDompetPenjagaToken(mint: string): Promise<{ tier: Record<string, number>; pegang: Array<{ w: string; tier: string }>; dicek: number }> {
  const daftar = daftarDompetPenjaga();
  const pegang: Array<{ w: string; tier: string }> = [];
  let dicek = 0;
  const { saldoTokenSolana } = await import("../dagang/solanaRpc.js");
  for (const d of daftar) {
    const s = await saldoTokenSolana(d.w, mint);
    if (s !== null) dicek++;
    if (s !== null && s > 0n) pegang.push({ w: d.w, tier: d.tier });
  }
  const tier: Record<string, number> = { S: 0, A: 0, B: 0, C: 0, T: 0 };
  for (const p of pegang) tier[p.tier] = (tier[p.tier] ?? 0) + 1;
  return { tier, pegang, dicek };
}

// ───────────── PINDAI TOKEN YANG DIJAGA (24 Okt 2026, job penjaga-pindai 15 mnt)
// Per dompet penjaga: getTokenAccountsByOwner (program SPL + Token-2022) = 2 panggilan RPC → semua token yang mereka pegang.
// Token dipegang ≥ 2 penjaga (A/B/C) → papan kv `penjaga_token_dijaga`; ≥ 3 penjaga & ≥ $300 → kartu 🛡 TOKEN DIJAGA (sekali per 12 jam).
const PROG = ["TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA", "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb"];
interface AkunTok { account?: { data?: { parsed?: { info?: { mint?: string; tokenAmount?: { uiAmount?: number | null } } } } } }

export function susunKartuDijaga(t: import("../belajar/penjagaDompet.js").TokenDijaga, judul = "🛡🟢 <b>TOKEN DIJAGA PENJAGA</b>"): string {
  return [
    `${judul} — ${t.nPenjaga} dompet penjaga pegang (S ${t.tier.S} · A ${t.tier.A} · C ${t.tier.C})`,
    `<b>${esc(t.simbol ?? "?")}</b> · MC ${fUsd(t.mcap)} · liq ${fUsd(t.liq)} · dipegang penjaga ${fUsd(t.usd)}`,
    `<code>${t.mint}</code>`,
    ...t.wallets.slice(0, 6).map((x) => `• tier ${x.tier} · ${fUsd(x.usd)}\n<code>${x.w}</code>`),
    `<a href="https://gmgn.ai/sol/token/${t.mint}">GMGN</a> · /penjaga ${t.mint}`,
    "<i>Patokan cryptoiz: turun 50–80 % dari ATH tapi penjaga masih banyak → sering memantul. Data pantauan, bukan saran beli.</i>",
  ].join("\n");
}

type TokenDijagaAth = import("../belajar/penjagaDompet.js").TokenDijaga & { ath?: number; turunPct?: number };

export async function pindaiTokenDijagaTick(_signal?: AbortSignal): Promise<{ dompet: number; token: number; kartu: number }> {
  const { daftarDompetPenjaga, kelompokkanDijaga, ATURAN_PINDAI } = await import("../belajar/penjagaDompet.js");
  const daftar = daftarDompetPenjaga();
  const pegang: import("../belajar/penjagaDompet.js").PeganganPenjaga[] = [];
  let ok = 0;
  for (const d of daftar) {
    let berhasil = false;
    for (const prog of PROG) {
      try {
        const r = await rpcSolana<{ value?: AkunTok[] }>("getTokenAccountsByOwner", [d.w, { programId: prog }, { encoding: "jsonParsed", commitment: "confirmed" }], 20_000);
        berhasil = true;
        for (const a of r?.value ?? []) {
          const info = a.account?.data?.parsed?.info;
          const j = info?.tokenAmount?.uiAmount ?? 0;
          if (info?.mint && j && j > 0) pegang.push({ w: d.w, tier: d.tier, mint: info.mint, jumlah: j });
        }
      } catch { /* dompet ini dilewati */ }
      await new Promise((r) => setTimeout(r, 150));
    }
    if (berhasil) ok++;
  }
  // harga hanya untuk mint yang dipegang ≥ 2 penjaga (hemat DexScreener)
  const hit = new Map<string, Set<string>>();
  for (const p of pegang) if (p.tier !== "T") (hit.get(p.mint) ?? hit.set(p.mint, new Set()).get(p.mint)!).add(p.w);
  const calon = [...hit].filter(([, s]) => s.size >= ATURAN_PINDAI.minPenjaga).map(([m]) => m);
  const harga = new Map<string, { harga: number | null; simbol: string | null; mcap: number | null; liq: number | null }>();
  const pair = new Map<string, string>();
  for (let i = 0; i < calon.length; i += 30) {
    try {
      for (const t of await fetchPairsForTokens("solana", calon.slice(i, i + 30), 60_000)) { harga.set(t.address, { harga: t.priceUsd ?? null, simbol: t.symbol ?? null, mcap: t.mcapUsd ?? null, liq: t.liquidityUsd ?? null }); if (t.pairAddress) pair.set(t.address, t.pairAddress); }
    } catch { /* tanpa harga */ }
  }
  const hasil = kelompokkanDijaga(pegang.filter((p) => calon.includes(p.mint)), harga).filter((t) => harga.has(t.mint) && (t.mcap ?? 0) > 0); // tanpa pasar/MC DexScreener = token mati/debu
  // kartu hanya untuk token yang BARU mencapai ambang dibanding scan sebelumnya; scan pertama = patokan (tanpa kartu)
  const lalu = kvGetJson<{ token?: Array<{ mint: string; nPenjaga: number }> } | null>("penjaga_token_dijaga", null);
  const nLalu = new Map((lalu?.token ?? []).map((t) => [t.mint, t.nPenjaga]));
  // ATH 30 hari (GeckoTerminal OHLCV jam, cache 6 jam per mint; ATH = maks(cache, harga kini)) untuk 40 token teratas → "turun dari ATH"
  const athKv = kvGetJson<Record<string, { ath: number; t: number }>>("penjaga_ath", {});
  let panggilGecko = 0;
  for (const t of hasil.slice(0, 40)) {
    const kini = harga.get(t.mint)?.harga ?? null;
    let c = athKv[t.mint];
    if ((!c || Date.now() - c.t > 6 * 3_600_000) && pair.get(t.mint) && panggilGecko < 25) {
      panggilGecko++;
      try {
        const r = await fetch(`https://api.geckoterminal.com/api/v2/networks/solana/pools/${pair.get(t.mint)}/ohlcv/hour?aggregate=1&limit=720&token=${t.mint}`, { signal: AbortSignal.timeout(15_000), headers: { accept: "application/json" } });
        if (r.ok) {
          const j = (await r.json()) as { data?: { attributes?: { ohlcv_list?: number[][] } } };
          const hi = (j.data?.attributes?.ohlcv_list ?? []).map((o) => Number(o[2])).filter((x) => x > 0);
          if (hi.length) c = athKv[t.mint] = { ath: Math.max(...hi), t: Date.now() };
        }
      } catch { /* tanpa ATH */ }
      await new Promise((r) => setTimeout(r, 2_200));
    }
    if (c && kini) { if (kini > c.ath) { c.ath = kini; } (t as TokenDijagaAth).ath = c.ath; (t as TokenDijagaAth).turunPct = Math.round((1 - kini / c.ath) * 100); }
  }
  for (const [m, c] of Object.entries(athKv)) if (Date.now() - c.t > 3 * 86_400_000) delete athKv[m];
  kvSetJson("penjaga_ath", athKv);
  kvSetJson("penjaga_token_dijaga", { pada: Date.now(), dompetDicek: ok, token: hasil.slice(0, 300) }); // simpan semua (patokan "baru" untuk kartu berikutnya)
  // kartu: token yang baru mencapai ambang
  const now = Date.now();
  const kirim = kvGetJson<Record<string, number>>("penjaga_token_dijaga_kartu", {});
  kartuJam = kartuJam.filter((t) => now - t < 3_600_000);
  let kartu = 0;
  for (const t of hasil) {
    if (t.nPenjaga < ATURAN_PINDAI.kartuMinPenjaga || (t.usd ?? 0) < ATURAN_PINDAI.kartuMinUsd) continue;
    if (!lalu || (nLalu.get(t.mint) ?? 0) >= ATURAN_PINDAI.kartuMinPenjaga) continue;
    if (kirim[t.mint] && now - kirim[t.mint]! < ATURAN_PINDAI.jedaKartuMs) continue;
    if (kartuJam.length >= MAKS_KARTU_JAM) break;
    notifyPipa(PENJAGA.topik, susunKartuDijaga(t));
    kirim[t.mint] = now; kartuJam.push(now); kartu++;
    try { pantauPenjaga("solana", t.mint, "dompet:dijaga"); } catch { /* abaikan */ }
  }
  for (const [m, t] of Object.entries(kirim)) if (now - t > 7 * 86_400_000) delete kirim[m];
  kvSetJson("penjaga_token_dijaga_kartu", kirim);
  logger.info(`penjaga-pindai: ${ok}/${daftar.length} dompet, ${pegang.length} pegangan, ${hasil.length} token dijaga ≥ ${ATURAN_PINDAI.minPenjaga} penjaga, kartu ${kartu}`);
  return { dompet: ok, token: hasil.length, kartu };
}
