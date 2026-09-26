// TOPIK ⚡ EARLY — cara Ponyin untuk NEW PAIR (23 Sep 2026, pemilik: "harus beberapa detik bisa dicek semua").
// Pemicu: alpha PERTAMA (beli KOL copyfomo/leaderboard/degentape atau call grup) pada token berumur ≤ early.umurMaksMenit.
// Cek (GMGN paralel, ±0,5 dtk): tolak keras = saringan pertama Conviction (rug keras, bot, bundler, top-10, perputaran bot,
// scam transfer-in, global fee Solana < 0,8 SOL/$10k MC) + 4 BENDERA Ponyin (instant scalping: ≥ 2 = skip, 1 = kirim ⚠):
//   ① wallet fresh banyak  ② saldo SOL top holder kecil (farming)  ③ holder curiga (>2 %/wallet, saldo seragam, funder sama)
//   ④ sudah pump jauh sejak sinyal.
// Kartu → topik early; dicatat ke buku_call (sumber 'early') supaya hasilnya dinilai otomatis.
import { getDb, kvGet, kvSet, kvGetJson, kvSetJson } from "../db/database.js";
import { getConfig } from "../config.js";
import type { Chain } from "../collectors/types.js";
import { fetchSecurityOpen, fetchTokenInfo, fetchTopHoldersMentah, fetchTopTradersMentah } from "../collectors/gmgnOpen.js";
import { nilaiSaringan, labelPendek } from "./conviction.js";
import { nilaiHolderNewPair, type HolderMentah, type NilaiHolder } from "./bukuCallWallet.js";
import { bacaRaporKol } from "./kolRapor.js";
import { ambilPosisi, teksPosisi, ukuranBeliUsd } from "./posisiKol.js";
import { notifyPipa } from "../events.js";
import { denganTautan } from "../pipa/kartu.js";
import { logger } from "../util/logger.js";
import { daftarTopTier } from "./topTier.js";
import { cekAkunX, nilaiAkunX } from "./akunX.js";
import { bacaPilihanJempol, uraiPesanBdy, type PesanBdy, ZONA_ATAS_X, ZONA_BAWAH_X } from "../dagang/bdy.js";
import { cekTigaPertama, cekCopycat, feeSolSetara, tambahPantau, anchorPantau } from "./earlyEntry.js";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const k$ = (v: number | null | undefined) => (v === null || v === undefined ? "?" : v >= 1e6 ? `${(v / 1e6).toFixed(2)}M` : `${Math.round(v / 1e3)}k`);
const num = (v: unknown): number | null => { if (v === null || v === undefined || v === "") return null; const n = Number(v); return Number.isFinite(n) ? n : null; };

export interface BenderaPonyin { fresh: boolean; saldoKecil: boolean; holderCuriga: boolean; sudahPump: boolean; teks: string[] }

/** FUNGSI MURNI: 4 bendera instant-scalping Ponyin. */
export function benderaPonyin(
  d: { freshRate: number | null; medianSaldoTop: number | null; holder: NilaiHolder | null; mcSekarang: number | null; mcSinyal: number | null; chain: string },
  b: { freshMaks: number; saldoMinSol: number; pumpMaks: number },
): BenderaPonyin {
  const t: string[] = [];
  const fresh = d.freshRate !== null && d.freshRate >= b.freshMaks;
  if (fresh) t.push(`① wallet fresh ${(d.freshRate! * 100).toFixed(0)}%`);
  const saldoKecil = d.chain === "solana" && d.medianSaldoTop !== null && d.medianSaldoTop < b.saldoMinSol;
  if (saldoKecil) t.push(`② saldo top holder kecil (median ${d.medianSaldoTop!.toFixed(2)} SOL)`);
  const holderCuriga = d.holder?.label === "curiga";
  if (holderCuriga) t.push(`③ holder curiga: ${d.holder!.alasan.join("; ")}`);
  const sudahPump = !!(d.mcSekarang && d.mcSinyal && d.mcSekarang / d.mcSinyal >= b.pumpMaks);
  if (sudahPump) t.push(`④ sudah ${(d.mcSekarang! / d.mcSinyal!).toFixed(1)}× sejak sinyal`);
  return { fresh, saldoKecil, holderCuriga, sudahPump, teks: t };
}

export interface ChurnBot { swapPerHolderJam: number | null; volMc: number | null; bendera: boolean; wash: boolean; teks: string | null }

/** FUNGSI MURNI: ⑤ churn bot ala badidogbot — swap 1 jam ÷ holder dan volume 1 jam ÷ MC (field GMGN price.swaps_1h / price.volume_1h). */
export function churnBot(d: { swaps1h: number | null; holder: number | null; volume1h: number | null; mcap: number | null },
  b: { churnSwapPerHolderJam: number; churnVolMcMaks: number; volMcTolak: number }): ChurnBot {
  const sph = d.swaps1h !== null && d.holder && d.holder > 0 ? d.swaps1h / d.holder : null;
  const vm = d.volume1h !== null && d.mcap && d.mcap > 0 ? d.volume1h / d.mcap : null;
  const t: string[] = [];
  if (sph !== null && sph > b.churnSwapPerHolderJam) t.push(`swap/holder ${sph.toFixed(1)}/jam (>${b.churnSwapPerHolderJam})`);
  if (vm !== null && vm > b.churnVolMcMaks) t.push(`vol/MC ${vm.toFixed(1)}× (>${b.churnVolMcMaks})`);
  return { swapPerHolderJam: sph, volMc: vm, bendera: t.length > 0, wash: vm !== null && vm > b.volMcTolak, teks: t.length ? `⑤ churn bot: ${t.join(", ")}` : null };
}

export interface Baris { id: number; sumber: string; msg_id: number | null; caller: string; jenis_caller: string; chain: string; ca: string; pada: number; mc_teks: number | null; aksi: string; teks: string | null }

/**
 * CA BAGUS DARI BADI → pemicu EARLY (26 Sep 2026, pemilik: "CA bagus dari Badi dimasukkan ke early gancrypto, tetap ikut filter early").
 * "CA bagus" = PILIHAN Badidoyo yang sama dengan varian BDY (dagang/bdy.ts uraiPesanBdy): CA di topik "CA grade A" dari pengirim
 * bdy.pengirim atau kartu TokenScan "First Call by mrbadidoyo @". Semua saringan early tetap berlaku (umur, forensik, 6 bendera).
 * Kursor sendiri (kv early_badi_kursor, id badi_pesan); baris backfill diabaikan. id negatif = asal badi_pesan (tidak memajukan kursor buku_call).
 */
export function pilihanBadiBaru(db: ReturnType<typeof getDb>): Baris[] {
  // 👍 Badidoyo pada pesan badidogbot (26 Sep 2026, migrasi 152): aturan & kursor sendiri (early_reaksi_kursor) — lihat bdy.uraiReaksiBdy.
  // pada = saat 👍 TERLIHAT (bukan waktu pesan), jadi saringan "alpha basi > 10 mnt" early tetap bermakna.
  const jempol: Baris[] = bacaPilihanJempol("early_reaksi_kursor", db).flatMap((j) => j.aksi.ca.map((ca) => ({
    id: -j.pesanId, sumber: "memebadi", msg_id: j.msgId, caller: "badidoyo (👍 badidog)", jenis_caller: "manusia", chain: "solana", ca, pada: j.pada,
    mc_teks: j.aksi.acuanMc, aksi: "call", teks: j.aksi.sym ? `$${j.aksi.sym}` : null,
  })));
  return [...pilihanPesanBadi(db), ...jempol];
}

function pilihanPesanBadi(db: ReturnType<typeof getDb>): Baris[] {
  try {
    const k = Number(kvGet("early_badi_kursor") ?? NaN);
    if (!Number.isFinite(k)) { kvSet("early_badi_kursor", String((db.prepare("SELECT MAX(id) m FROM badi_pesan").get() as { m: number | null }).m ?? 0)); return []; }
    const rows = db.prepare(`SELECT id, pada_pesan, kanal, msg_id, pengirim, teks, ca_json, ticker, mcap_saat FROM badi_pesan
      WHERE id > ? AND backfill = 0 ORDER BY id LIMIT 200`).all(k) as Array<PesanBdy>;
    if (!rows.length) return [];
    kvSet("early_badi_kursor", String(rows[rows.length - 1]!.id));
    const pengirim = getConfig().bdy.pengirim;
    const out: Baris[] = [];
    for (const r of rows) {
      const a = uraiPesanBdy(r, pengirim);
      if (a?.jenis !== "pilih") continue;
      for (const ca of a.ca) out.push({ id: -r.id, sumber: "memebadi", msg_id: r.msg_id, caller: a.pemicu === "first_call" ? "badidoyo (First Call)" : "badidoyo (CA grade A)", jenis_caller: "manusia", chain: "solana", ca, pada: r.pada_pesan, mc_teks: a.acuanMc, aksi: "call", teks: a.sym ? `$${a.sym}` : null });
    }
    return out;
  } catch { return []; } // tabel badi_pesan belum ada
}

export async function earlyTick(nowMs = Date.now()): Promise<{ baru: number; kartu: number; ditolak: number; tua: number }> {
  const cfg = getConfig().early;
  const out = { baru: 0, kartu: 0, ditolak: 0, tua: 0 };
  if (!cfg.aktif) return out;
  const db = getDb();
  const kursor = Number(kvGet("early_kursor") ?? NaN);
  if (!Number.isFinite(kursor)) { kvSet("early_kursor", String((db.prepare("SELECT MAX(id) m FROM buku_call").get() as { m: number | null }).m ?? 0)); return out; }
  const rows = db.prepare(
    `SELECT id, sumber, msg_id, caller, jenis_caller, chain, ca, pada, mc_teks, aksi, teks FROM buku_call
     WHERE id > ? AND chain IS NOT NULL AND aksi IN ('buy','call') AND jenis_caller != 'bot' AND sumber NOT IN ('conviction','early') ORDER BY id LIMIT 2000`,
  ).all(kursor) as Baris[];
  rows.unshift(...pilihanBadiBaru(db)); // pilihan Badidoyo didahulukan (sedikit, dan jangan terpotong maksCekPerTick)
  if (!rows.length) return out;
  let idSelesai = kursor; // kursor maju hanya sampai baris yang benar-benar diproses (batas per tick)
  const jam = kvGetJson<number[]>("early_kirim_jam", []).filter((t) => nowMs - t < 3_600_000);
  const rapor = bacaRaporKol();
  const dilihat = new Set<string>();
  const top = daftarTopTier();
  for (const r of rows) {
    if (out.baru + out.ditolak + out.tua >= cfg.maksCekPerTick) break; // sisa baris diproses tick berikutnya
    if (r.id > 0) idSelesai = r.id; // baris badi (id negatif) punya kursor sendiri
    if (!cfg.chains.includes(r.chain) || nowMs - r.pada > 10 * 60_000) continue; // alpha basi (> 10 mnt) bukan "early"
    // PEMICU HARUS ALPHA BAGUS (pemilik 23 Sep, jam pertama: 24 kartu, hampir semua wallet degentape ⚡cepat jual di MC 4–15k):
    //  - pemicu berlabel rapor cepat jual / sampah diabaikan;
    //  - wallet degentape hanya bila termasuk Top Tier (trader inti, KOL terbukti, ⭐bagus).
    const lbl = rapor[r.caller.toLowerCase()]?.label;
    if (lbl && cfg.tolakLabel.includes(lbl)) continue;
    if (r.sumber === "degentape" && cfg.degentapeHanyaTopTier && !top.has(r.caller.toLowerCase())) continue;
    const kunci = `early_${r.chain}|${r.ca}`;
    if (dilihat.has(kunci) || kvGet(kunci)) continue;
    dilihat.add(kunci);
    kvSet(kunci, String(nowMs)); // satu token hanya diperiksa sekali
    if (jam.length >= cfg.maksKartuPerJam) continue;
    // ---- semua panggilan GMGN PARALEL ----
    const [sec, info, traders, holders] = await Promise.all([
      fetchSecurityOpen(r.chain as Chain, r.ca).catch(() => null),
      fetchTokenInfo(r.chain as Chain, r.ca, 0).catch(() => null),
      fetchTopTradersMentah(r.chain as Chain, r.ca, 100).catch(() => null),
      fetchTopHoldersMentah(r.chain as Chain, r.ca, 50).catch(() => null),
    ]);
    const raw = (info?.raw ?? {}) as Record<string, unknown>;
    const lahirS = num(raw.creation_timestamp) || num((raw.pool as Record<string, unknown> | undefined)?.creation_timestamp) || num(raw.open_timestamp);
    const umur = lahirS ? (nowMs - lahirS * 1000) / 60_000 : null;
    const batasUmur = r.sumber === "memebadi" ? (cfg.umurMaksMenitBadi > 0 ? cfg.umurMaksMenitBadi : Infinity) : cfg.umurMaksMenit;
    if (umur === null || umur > batasUmur) { out.tua++; kvSetJson(`early_alasan_${kunci}`, { pada: nowMs, hasil: "tua", pemicu: `${r.caller} via ${r.sumber}`, alasan: [umur === null ? "umur tak terbaca" : `umur ${Math.round(umur)} mnt > ${batasUmur} mnt`] }); continue; }
    out.baru++;
    const s = nilaiSaringan({ sec, info: info ? { raw: info.raw, mcap: info.mcap, price: info.price } : null, traders, chain: r.chain, nowMs },
      { ...getConfig().conviction.saringan, botDegenTolak: true, feeTolak: true, newPairJam: getConfig().bukuCall.wallet.newPairJam } /* early tetap ketat: audit 26 Sep hanya conviction */);
    const holder = holders ? nilaiHolderNewPair(holders as HolderMentah[], r.chain, getConfig().bukuCall.wallet) : null;
    const saldo = (holders ?? []).filter((h) => (num(h.addr_type) ?? 0) === 0 && !String(h.exchange ?? "").trim()).slice(0, 10)
      .map((h) => num(h.native_balance)).filter((x): x is number => x !== null).map((x) => x / (r.chain === "solana" ? 1e9 : 1e18)).sort((a, b) => a - b);
    const medianSaldo = saldo.length ? saldo[Math.floor(saldo.length / 2)]! : null;
    const bendera = benderaPonyin({ freshRate: num((raw.stat as Record<string, unknown> | undefined)?.fresh_wallet_rate), medianSaldoTop: medianSaldo, holder, mcSekarang: s.mcap, mcSinyal: r.mc_teks, chain: r.chain }, cfg.bendera);
    const hrg = (raw.price ?? {}) as Record<string, unknown>;
    const churn = churnBot({ swaps1h: num(hrg.swaps_1h), holder: num(raw.holder_count), volume1h: num(hrg.volume_1h), mcap: s.mcap }, cfg.bendera);
    if (churn.teks) bendera.teks.push(churn.teks);
    const lnk = (raw.link ?? {}) as Record<string, unknown>;
    const akun = cfg.bendera.xAktif ? nilaiAkunX(await cekAkunX(typeof lnk.twitter_username === "string" ? lnk.twitter_username : null, r.ca), nowMs, cfg.bendera.xFollowerMin) : null;
    if (akun?.bendera) bendera.teks.push(`⑥ ${akun.teks.replace(/<\/?b>/g, "")}`);
    const nBendera = [bendera.fresh, bendera.saldoKecil, bendera.holderCuriga, bendera.sudahPump, churn.bendera, !!akun?.bendera].filter(Boolean).length;
    if (s.lolos && churn.wash) { s.lolos = false; s.alasan.push(`wash vol/MC ${churn.volMc!.toFixed(0)}× (>${cfg.bendera.volMcTolak})`); }
    if (!s.lolos || nBendera >= 2) {
      out.ditolak++;
      kvSetJson(`early_alasan_${kunci}`, { pada: nowMs, hasil: "tolak", pemicu: `${r.caller} via ${r.sumber}`, alasan: s.lolos ? [] : s.alasan, bendera: bendera.teks, nBendera });
      const k = `early_tolak_${new Date(nowMs + 7 * 3_600_000).toISOString().slice(0, 10)}`;
      const j = kvGetJson<Record<string, number>>(k, {});
      for (const a of s.lolos ? ["≥2 bendera"] : s.alasan.map((x) => x.replace(/\s*[\d.]+%.*$/, "").replace(/\s*[\d.]+ SOL.*$/, "").replace(/\(.*$/, "").trim())) j[a] = (j[a] ?? 0) + 1;
      kvSetJson(k, j);
      continue;
    }
    const usdBeli = ukuranBeliUsd(db, r.sumber, r.msg_id, r.teks);
    const sym = (r.teks ?? "").match(/\$([A-Za-z0-9_.\-]{1,20})/)?.[1] ?? (raw.symbol as string) ?? "?";
    const posisi = ambilPosisi(db, r.chain, r.ca, nowMs - 86_400_000);
    const kol = [...posisi.values()].filter((p) => p.nBeli > 0 || p.resmi).sort((a, b) => b.usdBeli - a.usdBeli).slice(0, 6);
    const baris = [
      `⚡ <b>EARLY · $${esc(sym)}</b> · ${r.chain.toUpperCase()} · MC ${k$(s.mcap ?? r.mc_teks)} · umur ${Math.round(umur)} mnt`,
      `🟢 pemicu: <b>${esc(r.caller)}</b>${labelPendek(rapor[r.caller.toLowerCase()])} ${r.aksi === "buy" ? "beli" : "call"}${usdBeli !== null ? ` <b>${Math.round(usdBeli).toLocaleString("en-US")}</b>` : ""}${r.mc_teks ? ` di MC ${k$(r.mc_teks)}` : ""} · via ${r.sumber}`,
      `✅ lolos saringan${s.label.length ? ` · ${s.label.join(" · ")}` : ""}`,
      holder ? `🧬 holder: <b>${holder.label ?? "?"}</b> · supply maks ${holder.maksSupplyPct?.toFixed(1) ?? "?"}% · ${holder.nCoinbase} dana Coinbase · ${holder.nCexLain} CEX lain${medianSaldo !== null && r.chain === "solana" ? ` · saldo top holder median ${medianSaldo.toFixed(2)} SOL` : ""}` : "🧬 holder: ❔",
      ...(akun ? [akun.teks] : []),
      nBendera ? `⚠ bendera (1 dari 6): ${bendera.teks.join(" · ")}` : `🟩 0 dari 6 bendera${churn.volMc !== null ? ` · vol/MC ${churn.volMc.toFixed(1)}×` : ""}${churn.swapPerHolderJam !== null ? ` · swap/holder ${churn.swapPerHolderJam.toFixed(1)}/jam` : ""}`,
    ];
    // EMPAT CEK ENTRY (26 Sep 2026, pemilik) — cek 1–3 dari data yang sudah ada + 1 DexScreener (copycat); cek 4 lewat daftar pantau.
    const e = cfg.entry;
    if (e.aktif) {
      const feeSol = await feeSolSetara(r.chain, raw).catch(() => null);
      const lahirMs = lahirS ? lahirS * 1000 : null;
      const copycat = await cekCopycat({ ca: r.ca, sym, nama: typeof raw.name === "string" ? raw.name : null, mc: s.mcap, lahirMs });
      const t3 = cekTigaPertama({ feeSol, mc: s.mcap, likuiditas: info?.liquidity ?? null, umurMenit: umur, copycat, holder }, { feeBagiMc: e.feeBagiMc, likuiditasMin: e.likuiditasMinUsd, umurMinMenit: e.umurMinMenit });
      const acuanMc = r.mc_teks ?? s.mcap;
      const anchor = anchorPantau(acuanMc, info?.price ?? null, s.mcap);
      baris.push("<b>4 CEK ENTRY</b> (satu gagal = jangan entry):", t3.fee.teks, t3.likuiditasUmur.teks, t3.copycatDistribusi.teks,
        `④ hammer + volume ⏳ menunggu harga di zona ${Math.round((1 - ZONA_ATAS_X) * 100)}–${Math.round((1 - ZONA_BAWAH_X) * 100)} % di bawah MC ${k$(acuanMc)}`);
      if (t3.gagalTetap || !anchor) baris.push(`🚫 <b>JANGAN ENTRY</b>${anchor ? "" : " (harga tak terbaca)"}`);
      else {
        baris.push(`👀 dipantau ${e.jamPantau} jam — kartu ⚡ ENTRY menyusul HANYA bila keempat cek lolos bersamaan`);
        tambahPantau({ chain: r.chain, ca: r.ca, sym, mulai: nowMs, anchorHarga: anchor, acuanMc, pemicu: `${r.caller} via ${r.sumber}`, feeSol, mc: s.mcap, likuiditas: info?.liquidity ?? null,
          lahirMs, holder, copycat: copycat ?? null, copycatDicek: copycat !== undefined, infoPada: nowMs, lilinTs: 0 });
      }
    }
    if (kol.length) { baris.push("<b>KOL di dalam:</b>"); for (const p of kol) baris.push(`• ${esc(p.handle)}${labelPendek(rapor[p.handle.toLowerCase()])}: ${teksPosisi(p, s.mcap ?? r.mc_teks, nowMs)}`); }
    baris.push(`<code>${r.ca}</code>`);
    const teks = denganTautan(r.chain, r.ca, baris.join("\n"));
    notifyPipa("early", teks);
    jam.push(nowMs); out.kartu++;
    kvSetJson(`early_alasan_${kunci}`, { pada: nowMs, hasil: "kartu", pemicu: `${r.caller} via ${r.sumber}`, alasan: [], bendera: bendera.teks, nBendera });
    try {
      db.prepare(`INSERT OR IGNORE INTO buku_call (sumber, chat_id, msg_id, pengirim_mentah, caller, jenis_caller, aksi, chain, ca, pada, mc_teks, mc_jenis, pertama_di_chat, pertama_global, label_risiko, teks)
        VALUES ('early', NULL, ?, 'early', ?, 'bot', 'call', ?, ?, ?, ?, 'mcap', 1, 0, ?, ?)`)
        .run(r.id, `early-${nBendera}bendera`, r.chain, r.ca, nowMs, s.mcap ?? r.mc_teks, `pemicu ${r.caller}`, teks.slice(0, 2000));
    } catch (err) { logger.warn({ err: String(err) }, "early: catat buku_call gagal"); }
  }
  kvSet("early_kursor", String(idSelesai));
  kvSetJson("early_kirim_jam", jam);
  if (out.baru || out.kartu) logger.info(out, "early");
  return out;
}
