// TOPIK ⚡ EARLY — cara Ponyin untuk NEW PAIR (23 Sep 2026, pemilik: "harus beberapa detik bisa dicek semua").
// Pemicu: alpha PERTAMA (beli KOL copyfomo/leaderboard/degentape atau call grup) pada token berumur ≤ early.umurMaksMenit.
// Cek (GMGN paralel, ±0,5 dtk): tolak keras = saringan pertama Conviction (rug keras, bot, bundler, top-10, perputaran bot,
// scam transfer-in, global fee Solana < 0,8 SOL/$10k MC) + 4 BENDERA Ponyin (instant scalping: ≥ 2 = skip, 1 = kirim ⚠):
//   ① wallet fresh banyak  ② saldo SOL top holder kecil (farming)  ③ holder curiga (>2 %/wallet, saldo seragam, funder sama)
//   ④ sudah pump jauh sejak sinyal.
// Kartu → topik early; dicatat ke buku_call (sumber 'early') supaya hasilnya dinilai otomatis.
// GERBANG WALLET BAGUS (3 Okt 2026, boss: "setelah dapat token alpha maka dicek ... kalau ada wallet2 tertentu bagus yang ada di dalamnya
// baru masuk ke early degen ... kecuali dari badi. tetap masuk tapi harus dikasi keterangan"): sesudah cek umur, token wajib memuat
// ≥ early.dompet.minWallet wallet BAGUS (penilaiWalletTelegram.rosterBagus: vonis UNTUNG NILAI-POSISI-1 di chain token itu, atau pilihan
// boss) di top trader/holder GMGN (100) atau beli terekam bot; pilihan Badi tetap lolos dengan keterangan ⚪ "tidak ada wallet bagus di sini".
// Kartu memuat blok ⭐ WALLET BAGUS DI DALAM (MC masuk, modal, floating, status, vonis per chain) + identitas KOL;
// semua kartu early (termasuk Badi tanpa wallet bagus) diantre riset X → kartu 𝕏 KOL DI X menyusul (xRiset.kirimSusulanXEarly); baris early
// diambil pembaca X sesudah narasi/conviction; bila tidak bisa dicek, kartu menulis alasannya.
import { getDb, kvDel, kvGet, kvSet, kvGetJson, kvSetJson } from "../db/database.js";
import { getConfig } from "../config.js";
import type { Chain } from "../collectors/types.js";
import { fetchSecurityOpenRinci, fetchTokenInfoRinci, fetchTopHoldersMentahRinci, fetchTopTradersMentahRinci } from "../collectors/gmgnOpen.js";
import { nilaiSaringan, labelPendek, amanRinci, statusJualToken, teksStatusSaringan } from "./conviction.js";
import { nilaiHolderNewPair, type HolderMentah, type NilaiHolder } from "./bukuCallWallet.js";
import { bacaRaporKol } from "./kolRapor.js";
import { ambilPosisi, teksPosisi, ukuranBeliUsd, type PosisiKol } from "./posisiKol.js";
import { notifyPipa } from "../events.js";
import { denganTautan } from "../pipa/kartu.js";
import { logger } from "../util/logger.js";
import { getJson } from "../util/http.js";
import { daftarTopTier } from "./topTier.js";
import { cekAkunX, nilaiAkunX } from "./akunX.js";
import { bacaPilihanJempol, uraiPesanBdy, type PesanBdy, ZONA_ATAS_X, ZONA_BAWAH_X } from "../dagang/bdy.js";
import { cekTigaPertama, cekCopycat, feeSolSetara, tambahPantau, anchorPantau } from "./earlyEntry.js";
import {
  handleKeRoster, labelSumberRoster, labelVonis, muatKonteks, normDompet, posisiWalletBagus, profilHandle, putusanGerbangEarly, ringkasDompet, ringkasSatuBaris, rosterBagus, suplaiDari,
  tambahDariBot, teksIdentitas, teksPosisiWallet, urutPosisi, vonisHandle, floatingPct, mcTeks, pctTeks, usdId,
  type AnggotaBagus, type PosisiWallet, type ProfilHandle, type PutusanGerbang,
} from "./penilaiWalletTelegram.js";
import { antreXRiset, catatTungguXEarly, kirimSusulanXEarly, statusAntreXRiset } from "./xRiset.js";
import { peringatanBahayaKartu } from "./dompetBahaya.js";

/** Waktu lahir token dari DexScreener: pairCreatedAt PALING AWAL di semua pair (pump.fun: kurva awal, bukan pool migrasi). null = tak ada. */
async function lahirDariDexScreener(chain: string, ca: string): Promise<number | null> {
  try {
    const j = await getJson<Array<{ pairCreatedAt?: number }>>(`https://api.dexscreener.com/tokens/v1/${chain}/${ca}`, { cacheTtlMs: 60_000, retries: 0, timeoutMs: 8_000 });
    const t = (j ?? []).map((p) => p.pairCreatedAt).filter((x): x is number => typeof x === "number" && x > 0);
    return t.length ? Math.min(...t) : null;
  } catch { return null; }
}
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
  if (!rows.length) { susulanX(nowMs); return out; }
  let idSelesai = kursor; // kursor maju hanya sampai baris yang benar-benar diproses (batas per tick)
  const jam = kvGetJson<number[]>("early_kirim_jam", []).filter((t) => nowMs - t < 3_600_000);
  const rapor = bacaRaporKol();
  const dilihat = new Set<string>();
  const top = daftarTopTier();
  const dc = cfg.dompet;
  const tgl = new Date(nowMs + 7 * 3_600_000).toISOString().slice(0, 10);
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
    const kunciUlang = `early_ulang_${kunci}`;
    if (dilihat.has(kunci)) continue;
    // satu token hanya diperiksa sekali — KECUALI ditolak "tanpa wallet bagus" (3 Okt 2026): dicek ulang maks dompet.ulangMaks kali bila
    // ada alpha BARU ≥ ulangJedaMenit sesudah penolakan (wallet bagus bisa masuk belakangan)
    if (kvGet(kunci)) {
      const u = kvGetJson<{ n: number; pada: number } | null>(kunciUlang, null);
      if (!u || u.n >= dc.ulangMaks || r.pada < u.pada + dc.ulangJedaMenit * 60_000) continue;
    }
    dilihat.add(kunci);
    if (jam.length >= cfg.maksKartuPerJam) continue; // kuota penuh: token TIDAK ditandai, alpha berikutnya boleh memeriksanya
    kvSet(kunci, String(nowMs));
    // ---- semua panggilan GMGN PARALEL (holder 100 untuk cari wallet bagus; saringan holder lama tetap memakai 50 teratas) ----
    // 3 Okt 2026: varian *Rinci — GMGN gagal terbawa sebagai galat ("belum diketahui"), bukan daftar kosong ("tidak ada wallet bagus")
    const [secR, infoR, tradersR, holdersR] = await Promise.all([
      amanRinci(fetchSecurityOpenRinci(r.chain as Chain, r.ca)),
      amanRinci(fetchTokenInfoRinci(r.chain as Chain, r.ca, 0)),
      amanRinci(fetchTopTradersMentahRinci(r.chain as Chain, r.ca, 100)),
      amanRinci(fetchTopHoldersMentahRinci(r.chain as Chain, r.ca, dc.holderLimit)),
    ]);
    const sec = secR.data, info = infoR.data, traders = tradersR.data, holders100 = holdersR.data;
    const gmgnGagal = [tradersR.galat ? `top trader GMGN gagal: ${tradersR.galat.slice(0, 80)}` : null, holdersR.galat ? `top holder GMGN gagal: ${holdersR.galat.slice(0, 80)}` : null].filter(Boolean).join("; ") || null;
    const holders = holders100 ? holders100.slice(0, 50) : null;
    const raw = (info?.raw ?? {}) as Record<string, unknown>;
    const lahirS = num(raw.creation_timestamp) || num((raw.pool as Record<string, unknown> | undefined)?.creation_timestamp) || num(raw.open_timestamp);
    let umur = lahirS ? (nowMs - lahirS * 1000) / 60_000 : null;
    // 6 Okt 2026: GMGN info gagal/di-ban → umur null dulu dianggap "tua" (921 dari 938 calon 6 Okt terbuang, termasuk beli trader inti ★).
    // Cadangan DexScreener (pair PERTAMA dibuat, tanpa GMGN); tetap tak terbaca → TUNDA & dicek ulang, bukan dibuang.
    if (umur === null) { const lahirDs = await lahirDariDexScreener(r.chain, r.ca); if (lahirDs) umur = (nowMs - lahirDs) / 60_000; }
    const batasUmur = r.sumber === "memebadi" ? (cfg.umurMaksMenitBadi > 0 ? cfg.umurMaksMenitBadi : Infinity) : cfg.umurMaksMenit;
    if (umur === null) {
      out.ditolak++;
      kvSetJson(`early_alasan_${kunci}`, { pada: nowMs, hasil: "tunda", pemicu: `${r.caller} via ${r.sumber}`, alasan: [`umur tak terbaca (GMGN: ${infoR.galat?.slice(0, 80) ?? "tanpa creation_timestamp"}; DexScreener: tanpa pair) — dicek ulang`] });
      const u = kvGetJson<{ n: number; pada: number } | null>(kunciUlang, null); kvSetJson(kunciUlang, { n: u ? u.n + 1 : 0, pada: nowMs });
      continue;
    }
    if (umur > batasUmur) { out.tua++; kvDel(kunciUlang); kvSetJson(`early_alasan_${kunci}`, { pada: nowMs, hasil: "tua", pemicu: `${r.caller} via ${r.sumber}`, alasan: [umur === null ? "umur tak terbaca" : `umur ${Math.round(umur)} mnt > ${batasUmur} mnt`] }); continue; }
    // ---- GERBANG WALLET BAGUS (3 Okt 2026, boss) — SEBELUM saringan/akun X/fee/copycat: token tanpa wallet bagus tidak memanggil
    //      fxtwitter/DexScreener/harga native. Pilihan Badi tetap lolos dengan keterangan ⚪. ----
    const posisi = ambilPosisi(db, r.chain, r.ca, nowMs - 86_400_000);
    const konteks = muatKonteks(db, nowMs);
    const hRoster = handleKeRoster(db, r.chain);
    let gerbang: PutusanGerbang | null = null;
    let posDompet: PosisiWallet[] = [];
    let handleRoster: PosisiKol[] = [];
    let pemicuDompet: PemicuDompet | null = null;
    if (dc.gerbang) {
      const roster = rosterBagus(r.chain);
      const suplai = suplaiDari(info?.mcap ?? null, info?.price ?? null, raw);
      posDompet = tambahDariBot(db, r.chain, r.ca, roster, posisiWalletBagus(r.chain, roster, [...(traders ?? []), ...(holders100 ?? [])], suplai, info?.price ?? null));
      const diPos = new Set(posDompet.map((p) => normDompet(r.chain, p.wallet)));
      // handle ber-wallet-bagus yang beli 24 j (alert/tape) tetapi wallet-nya tidak terlihat di top 100 GMGN. 3 Okt 2026 (temuan peninjau:
      // jual sebagian ≠ keluar): dulu handle yang pernah jual APA PUN dibuang; kini hanya yang TERBUKTI keluar penuh (conviction.statusJualToken).
      const stJual = statusJualToken(db, r.chain, r.ca, nowMs - 86_400_000, posisi, nowMs);
      handleRoster = [...posisi.values()].filter((p) => {
        const ros = hRoster.get(p.handle.toLowerCase());
        return p.nBeli > 0 && !stJual.keluar.has(p.handle.toLowerCase()) && !!ros?.length && !ros.some((ag) => diPos.has(normDompet(r.chain, ag.wallet)));
      });
      // pemicu degentape: wallet_chain baris itu sendiri bisa anggota roster (dompet_beli_alpha baru terisi job dompet-sinyal 60 dtk).
      // Anggota roster-nya DISIMPAN (temuan peninjau 3 Okt): kartu wajib menyebut wallet bagus mana yang meloloskan token + MC beli & floating.
      if (r.sumber === "degentape" && r.msg_id !== null) {
        try {
          const t = db.prepare("SELECT wallet_chain w, usd u, mcap m FROM dt_tape WHERE id = ?").get(r.msg_id) as { w: string | null; u: number | null; m: number | null } | undefined;
          const ag = t?.w ? roster.get(normDompet(r.chain, t.w)) : undefined;
          if (t && ag) pemicuDompet = { ag, usd: t.u, mc: t.m ?? r.mc_teks, hitung: !diPos.has(normDompet(r.chain, ag.wallet)) && !handleRoster.some((p) => p.handle.toLowerCase() === r.caller.toLowerCase()) };
        } catch { /* tabel opsional */ }
      }
      const traderUtama = [...posisi.values()].filter((p) => p.nBeli > 0 && !hRoster.has(p.handle.toLowerCase()) && vonisHandle(p.handle, r.chain, konteks, hRoster).vonis === "BAGUS").length;
      // 6 Okt 2026 (boss): trader inti ★ yang memicu / membeli (24 j, belum keluar penuh) → gerbang meloloskan dengan ⚠
      const inti = new Set(kvGetJson<string[]>("trader_inti", []).map((h) => h.toLowerCase()));
      const traderInti = [...new Set([r.caller, ...[...posisi.values()].filter((p) => p.nBeli > 0 && !stJual.keluar.has(p.handle.toLowerCase())).map((p) => p.handle)])]
        .filter((h) => inti.has(String(h).replace(/^@/, "").toLowerCase()));
      gerbang = putusanGerbangEarly({ sumber: r.sumber, chain: r.chain, pos: posDompet, nRoster: roster.size, nHandleRoster: handleRoster.length + (pemicuDompet?.hitung ? 1 : 0), traderUtama, gmgnGagal, traderInti }, dc);
      if (!gerbang.lolos && gerbang.tunda) {
        // GMGN gagal → BELUM DIKETAHUI: bukan penolakan "tanpa wallet bagus"; token boleh dicek ulang (alpha baru ≥ ulangJedaMenit)
        out.ditolak++;
        kvSetJson(`early_alasan_${kunci}`, { pada: nowMs, hasil: "tunda", pemicu: `${r.caller} via ${r.sumber}`, alasan: [gerbang.alasan ?? "GMGN gagal — dicek ulang"], nBendera: 0 });
        const kT = `early_tolak_${tgl}`, j = kvGetJson<Record<string, number>>(kT, {});
        j["GMGN gagal (dicek ulang)"] = (j["GMGN gagal (dicek ulang)"] ?? 0) + 1;
        kvSetJson(kT, j);
        const u = kvGetJson<{ n: number; pada: number } | null>(kunciUlang, null); kvSetJson(kunciUlang, { n: u ? u.n + 1 : 0, pada: nowMs });
        continue;
      }
      if (!gerbang.lolos) {
        out.ditolak++;
        // format sama dengan penolakan lain → /kenapa <CA> menampilkannya tanpa mengubah bot.ts
        kvSetJson(`early_alasan_${kunci}`, { pada: nowMs, hasil: "tolak", pemicu: `${r.caller} via ${r.sumber}`, alasan: [gerbang.alasan ?? "tanpa wallet bagus"], nBendera: 0 });
        const kT = `early_tolak_${tgl}`, j = kvGetJson<Record<string, number>>(kT, {});
        const kunciAlasan = roster.size ? "tanpa wallet bagus" : `belum ada wallet bagus ${r.chain}`;
        j[kunciAlasan] = (j[kunciAlasan] ?? 0) + 1;
        kvSetJson(kT, j);
        if (roster.size) { const u = kvGetJson<{ n: number; pada: number } | null>(kunciUlang, null); kvSetJson(kunciUlang, { n: u ? u.n + 1 : 0, pada: nowMs }); }
        continue;
      }
    }
    out.baru++;
    const s = nilaiSaringan({ sec, info: info ? { raw: info.raw, mcap: info.mcap, price: info.price } : null, traders, chain: r.chain, nowMs, galat: { sec: secR.galat, info: infoR.galat, traders: tradersR.galat } },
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
      kvDel(kunciUlang);
      kvSetJson(`early_alasan_${kunci}`, { pada: nowMs, hasil: "tolak", pemicu: `${r.caller} via ${r.sumber}`, alasan: s.lolos ? [] : s.alasan, bendera: bendera.teks, nBendera });
      const k = `early_tolak_${tgl}`;
      const j = kvGetJson<Record<string, number>>(k, {});
      for (const a of s.lolos ? ["≥2 bendera"] : s.alasan.map((x) => x.replace(/\s*[\d.]+%.*$/, "").replace(/\s*[\d.]+ SOL.*$/, "").replace(/\(.*$/, "").trim())) j[a] = (j[a] ?? 0) + 1;
      kvSetJson(k, j);
      continue;
    }
    const usdBeli = ukuranBeliUsd(db, r.sumber, r.msg_id, r.teks);
    const sym = (r.teks ?? "").match(/\$([A-Za-z0-9_.\-]{1,20})/)?.[1] ?? (raw.symbol as string) ?? "?";
    const kol = [...posisi.values()].filter((p) => p.nBeli > 0 || p.resmi).sort((a, b) => b.usdBeli - a.usdBeli);
    const mcKini = s.mcap ?? r.mc_teks;
    // identitas pemicu (3 Okt 2026, boss: "kol darimana itu") — pilihan Badi bukan handle KOL, pakai label rapor lama. Pemicu degentape yang
    // wallet-nya anggota roster dilabeli dengan wallet roster itu (bukan vonis handle "❓ tak dikenal").
    const hPemicu = pemicuDompet ? new Map([...hRoster, [r.caller.toLowerCase(), [...(hRoster.get(r.caller.toLowerCase()) ?? []), pemicuDompet.ag]]]) : hRoster;
    const vPemicu = r.sumber === "memebadi" ? null : vonisHandle(r.caller, r.chain, konteks, hPemicu);
    const baris = [
      `⚡ <b>EARLY · $${esc(sym)}</b> · ${r.chain.toUpperCase()} · MC ${k$(mcKini)} · umur ${Math.round(umur)} mnt`,
      `🟢 pemicu: <b>${esc(r.caller)}</b>${vPemicu ? ` ${labelVonis(vPemicu)}` : labelPendek(rapor[r.caller.toLowerCase()])} ${r.aksi === "buy" ? "beli" : "call"}${usdBeli !== null ? ` <b>${Math.round(usdBeli).toLocaleString("en-US")}</b>` : ""}${r.mc_teks ? ` di MC ${k$(r.mc_teks)}` : ""} · via ${r.sumber}`,
    ];
    // ⛔ WALLET RUGGER (3 Okt 2026, kv dompet_bahaya): top trader/holder GMGN yang SUDAH diambil + jejak DB — baris tepat sesudah judul, bukan penolakan
    const bahaya = peringatanBahayaKartu(db, r.chain, r.ca, { top: traders ?? [], holders: holders100 ?? [] });
    if (bahaya) baris.splice(1, 0, bahaya);
    // ⭐ WALLET BAGUS DI DALAM (roster di top trader/holder GMGN + beli terekam bot + handle roster dari alert)
    if (gerbang) {
      const nTape = pemicuDompet?.hitung ? 1 : 0;
      if (posDompet.length || handleRoster.length || nTape) {
        const c = ringkasDompet(posDompet);
        // alert/tape tanpa jual teramati = status on-chain tak terbaca (bukan "pegang"; tidak menambah conviction)
        const nTak = c.nTakTahu + handleRoster.length + nTape;
        baris.push(`⭐ <b>WALLET BAGUS DI DALAM: ${posDompet.length + handleRoster.length + nTape}</b> · conviction ${c.tingkat} · pegang ${c.nPegang}${c.nSebagian ? ` (sebagian dijual ${c.nSebagian})` : ""} · keluar ${c.nKeluar}${nTak ? ` · status tak terbaca ${nTak}` : ""}`);
        if (pemicuDompet?.hitung) baris.push(`   ${teksPemicuDompet(pemicuDompet, r.caller, mcKini)}`);
        for (const p of urutPosisi(posDompet).slice(0, 6)) baris.push(`   ${teksPosisiWallet(p)}`);
        for (const p of handleRoster.slice(0, Math.max(0, 6 - posDompet.length))) {
          const ag = hRoster.get(p.handle.toLowerCase())?.[0];
          baris.push(`   ⭐ ${esc(p.handle)} (wallet bagus, ${gmgnGagal ? "top trader/holder GMGN gagal" : "tak di top 100 GMGN"}): ${teksPosisi(p, mcKini, nowMs)}${p.nJual ? " · 🟠 pernah jual (sebagian, bukan keluar)" : ""}${ag?.penilaian ? ` · ${esc(ag.penilaian.label)}` : ""}`);
        }
      }
      if (gerbang.keterangan) baris.push(gerbang.keterangan);
    }
    baris.push(
      teksStatusSaringan({ lolos: true, label: s.label, takTerbaca: s.takTerbaca }),
      holder ? `🧬 holder: <b>${holder.label ?? "?"}</b> · supply maks ${holder.maksSupplyPct?.toFixed(1) ?? "?"}% · ${holder.nCoinbase} dana Coinbase · ${holder.nCexLain} CEX lain${medianSaldo !== null && r.chain === "solana" ? ` · saldo top holder median ${medianSaldo.toFixed(2)} SOL` : ""}` : "🧬 holder: ❔",
      ...(akun ? [akun.teks] : []),
      nBendera ? `⚠ bendera (1 dari 6): ${bendera.teks.join(" · ")}` : `🟩 0 dari 6 bendera${churn.volMc !== null ? ` · vol/MC ${churn.volMc.toFixed(1)}×` : ""}${churn.swapPerHolderJam !== null ? ` · swap/holder ${churn.swapPerHolderJam.toFixed(1)}/jam` : ""}`,
    );
    const ringkasPantau = gerbang ? ringkasSatuBaris(posDompet, gerbang.keterangan) : undefined;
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
          lahirMs, holder, copycat: copycat ?? null, copycatDicek: copycat !== undefined, infoPada: nowMs, lilinTs: 0, dompet: ringkasPantau });
      }
    }
    // KOL di dalam (3 Okt 2026): BAGUS/B dengan identitas lengkap; sisanya satu baris ❓
    if (kol.length) {
      const vonisKol = kol.map((p) => ({ p, v: vonisHandle(p.handle, r.chain, konteks, hRoster) }));
      const dikenal = vonisKol.filter((x) => x.v.vonis === "BAGUS" || x.v.vonis === "B").slice(0, 6);
      const lain = vonisKol.filter((x) => x.v.vonis !== "BAGUS" && x.v.vonis !== "B");
      const profil = dikenal.length ? profilHandle(db, dikenal.map((x) => x.p.handle)) : new Map<string, ProfilHandle>();
      baris.push("<b>KOL di dalam:</b>");
      for (const { p, v } of dikenal) baris.push(`• ${teksIdentitas(p.handle, v, profil.get(p.handle.toLowerCase()))}: ${teksPosisi(p, mcKini, nowMs)}`);
      if (lain.length) baris.push(`❓ ${lain.length} KOL lain tidak dihitung: ${lain.slice(0, 6).map((x) => `${esc(x.p.handle)} (${labelVonis(x.v)})`).join(", ")}${lain.length > 6 ? `, +${lain.length - 6}` : ""}`);
    }
    // 𝕏 SUSULAN (boss: "kecuali dari badi ... tidak ada wallet bagus di sini. di twitter bagaimana dicek banyak kol bagus ga yang ikut tweet.
    // ini dilapor kemudian kalau belum bisa langsung"): SEMUA kartu early diantre riset X — termasuk pilihan Badi tanpa wallet bagus, yang
    // paling butuh bukti dari X. Kapasitas pembaca X (±8–10 token/jam) dijaga ambilAntreanXRiset: baris early diambil PALING AKHIR, sesudah
    // narasi/conviction; yang tak sempat dilaporkan "belum sempat diriset". Bila tidak bisa diantre, kartu MENULIS alasannya.
    if (dc.xRiset) {
      antreXRiset({ chain: r.chain, ca: r.ca, ticker: sym, nama: typeof raw.name === "string" ? raw.name : null, sumber: "early", mcKartu: mcKini, pada: nowMs });
      baris.push(barisXEarly(catatTungguXEarly({ chain: r.chain, ca: r.ca, sym, pada: nowMs, mcKartu: mcKini }), statusAntreXRiset(r.chain, r.ca), gerbang?.lewat ?? null));
    } else baris.push("𝕏 cek KOL di X: tidak aktif (early.dompet.xRiset)");
    baris.push(`<code>${r.ca}</code>`);
    const teks = denganTautan(r.chain, r.ca, baris.join("\n"));
    notifyPipa("early", teks);
    jam.push(nowMs); out.kartu++;
    kvDel(kunciUlang);
    kvSetJson(`early_alasan_${kunci}`, { pada: nowMs, hasil: "kartu", pemicu: `${r.caller} via ${r.sumber}`, alasan: [], bendera: bendera.teks, nBendera });
    try {
      db.prepare(`INSERT OR IGNORE INTO buku_call (sumber, chat_id, msg_id, pengirim_mentah, caller, jenis_caller, aksi, chain, ca, pada, mc_teks, mc_jenis, pertama_di_chat, pertama_global, label_risiko, teks)
        VALUES ('early', NULL, ?, 'early', ?, 'bot', 'call', ?, ?, ?, ?, 'mcap', 1, 0, ?, ?)`)
        .run(r.id, `early-${nBendera}bendera`, r.chain, r.ca, nowMs, s.mcap ?? r.mc_teks, `pemicu ${r.caller}`, teks.slice(0, 2000));
    } catch (err) { logger.warn({ err: String(err) }, "early: catat buku_call gagal"); }
  }
  kvSet("early_kursor", String(idSelesai));
  kvSetJson("early_kirim_jam", jam);
  susulanX(nowMs);
  if (out.baru || out.kartu || out.ditolak) logger.info(out, "early");
  return out;
}

/** Wallet roster yang menjadi pemicu degentape (dt_tape.wallet_chain). `hitung` = belum terlihat di top 100 GMGN / handle roster. */
export interface PemicuDompet { ag: AnggotaBagus; usd: number | null; mc: number | null; hitung: boolean }

/** FUNGSI MURNI: "⭐ 🔁 frank (leaderboard Fomo, pemicu degentape frankdegods): beli $1,2rb di MC 45k · floating +80% · ❔ tak di top 100 GMGN
 *  · ✅ untung beli sendiri di solana …" (vonis per chain bila anggota membawa penilaian). */
export function teksPemicuDompet(p: Pick<PemicuDompet, "ag" | "usd" | "mc">, caller: string, mcKini: number | null): string {
  const fl = floatingPct(p.mc, mcKini);
  return `⭐ ${p.ag.kategori ? `${p.ag.kategori} ` : ""}${esc(p.ag.nama)} (${labelSumberRoster(p.ag.sumber)}, pemicu degentape ${esc(caller)}): beli ${usdId(p.usd)}${p.mc ? ` di MC ${mcTeks(p.mc)}` : ""}`
    + `${fl !== null ? ` · floating ${pctTeks(fl)}` : ""} · ❔ tak di top 100 GMGN${p.ag.penilaian ? ` · ${esc(p.ag.penilaian.label)}` : ""}`;
}

/** FUNGSI MURNI: baris 𝕏 kartu early — menyusul (antre) / tidak bisa dicek (kedaluwarsa) / gagal antre. */
export function barisXEarly(menunggu: boolean, status: string | null, lewat: string | null): string {
  if (menunggu) return `𝕏 cek KOL bagus di X menyusul (antre riset${lewat === "badi" ? " — pilihan Badi tanpa wallet bagus" : ""}; bila pembaca X tidak sempat, dilapor "belum sempat diriset")`;
  return status === "kedaluwarsa" ? "𝕏 tidak bisa dicek: riset X token ini sudah kedaluwarsa (pernah diantre, pembaca X tidak sempat)" : "𝕏 belum bisa dicek: antrean riset X gagal";
}

/** Susulan 𝕏 KOL DI X untuk kartu early (≤ 1×/60 dtk, kv early_x_cek_pada). Tidak pernah melempar. */
function susulanX(nowMs: number): void {
  const dc = getConfig().early.dompet;
  if (!dc.xRiset || nowMs - Number(kvGet("early_x_cek_pada") ?? 0) < 60_000) return;
  kvSet("early_x_cek_pada", String(nowMs));
  try { kirimSusulanXEarly(nowMs, undefined, getDb(), dc.xSusulanJam); } catch (err) { logger.warn({ err: String(err) }, "early: susulan X gagal"); }
}
