// UJI NARASI MELEDAK + 𝕏 BUZZ + RISET X AGEN + THESIS (26 Sep 2026) — npx tsx src2/alat/uji-narasi-xbuzz.ts
//
// TANPA jaringan: DB SQLite in-memory + migrasi asli (`_pakaiDbUntukUji`, data/hunter.db tidak disentuh); GMGN info & lilin, penyedia
// pencarian X, dan pengirim kartu DI-MOCK. Config hanya diubah DI MEMORI (saveConfig tidak pernah dipanggil).
//
// Yang dijaga: pemimpin LAMA lintas chain dipilih di atas tiruan baru (tiruan dihitung, token basi tak terkait diabaikan, pool anomali
// kalah); satu kartu per narasi per 6 jam (update hanya bila pemimpin berganti / KOL baru); kartu narasi ke TOPIK CONVICTION, tidak ke
// chat utama; nilaiBuzz mengelompokkan BOT/PROMO/BAGUS/KECIL dengan tweet tiruan + hangat 10 mnt; tanpa akses → "𝕏 ❔" (bukan "sepi");
// adapter twitterapi/socialdata memetakan JSON dokumentasi & tidak membocorkan kunci; batas harian & cache 5 mnt; antrean riset X satu
// kali per token, kedaluwarsa 2 jam, validasi hasil ketat (item cacat ditolak), tweet mentah → nilaiBuzz, kartu susulan sekali, thesis
// terekam masuk kartu & JSON antre (tanpa thesis → tanpa baris); paper $10 (50 % di 2×, moonbag SL impas) dari lilin.
import Database from "better-sqlite3";
import { getConfig } from "../config.js";
import { _pakaiDbUntukUji, jalankanMigrasiKe, kvSetJson } from "../db/database.js";
import { onNotify, onNotifyPipa } from "../events.js";
import {
  narasiMeledakTick, nilaiPaperNarasi, pilihPemimpinNarasi, putuskanKartu, narasiDariKlaster, maksDalamJendela, BARIS_X_MENYUSUL, DEPS_NARASI_ASLI, episodeNarasi,
  type DepsNarasi, type KandidatNarasi, type InfoSegar,
} from "../belajar/narasiMeledak.js";
import {
  nilaiBuzz, teksPromo, barisBuzzToken, aksesApiX, cariX, penyediaTwitterApi, penyediaSocialData, uraiWaktuX, queryToken, _pakaiPenyediaUntukUji,
  type TweetX, type PenyediaCariX,
} from "../belajar/xBuzz.js";
import { antreXRiset, ambilAntreanXRiset, kedaluwarsakanXRiset, terimaHasilXRiset, validasiHasilRiset, kirimKartuXRisetTertunda } from "../belajar/xRiset.js";
import { barisThesis, thesisToken } from "../belajar/thesisToken.js";
import type { Candle } from "../collectors/types.js";

let gagal = 0, lulus = 0;
const ok = (nama: string, syarat: boolean, detail: unknown = ""): void => {
  if (syarat) { lulus++; console.log(`  ✓ ${nama}`); } else { gagal++; console.log(`  ✗ ${nama}${detail !== "" ? ` — ${typeof detail === "string" ? detail : JSON.stringify(detail)}` : ""}`); }
};

const d = new Database(":memory:");
jalankanMigrasiKe(d);
_pakaiDbUntukUji(d);
const cfg = getConfig();
const xCariAwal = JSON.parse(JSON.stringify(cfg.xCari)) as typeof cfg.xCari;
const narasiAwal = JSON.parse(JSON.stringify(cfg.narasiMeledak)) as typeof cfg.narasiMeledak;
cfg.xCari.penyedia = "tidak"; cfg.xCari.kunci = "";
cfg.narasiMeledak.aktif = true;

// ── pengintai kanal kirim ──
const utama: string[] = [];
const pipa: Array<{ topik: string; pesan: string }> = [];
onNotify((p) => { utama.push(p); });
onNotifyPipa((topik, pesan) => { pipa.push({ topik, pesan }); });

const M = 60_000, H = 3_600_000, D = 86_400_000;
const NOW = Date.UTC(2026, 8, 26, 5, 0, 0);
const ca = (s: string): string => (s + "pump").padStart(44, "2");
const SOL_LAMA = ca("DEWsi");                       // SI Solana lama (stonkfun) — pemimpin sejati
const RH_SI = "0xd36b68e9" + "a".repeat(32);        // Super Inu Robinhood
const BASI = ca("Basi");                             // token lama simbol SI tanpa pembaruan 30 hari (tak terkait)
const ANOM = ca("Anom");                             // pool anomali: MC besar, holder 5
const tiruan = Array.from({ length: 6 }, (_, i) => ca(`Tr${String.fromCharCode(97 + i)}`));

// ── 1. FUNGSI MURNI PEMIMPIN ──
console.log("\n1. PEMILIHAN PEMIMPIN (murni)");
{
  const k = (o: Partial<KandidatNarasi> & { ca: string }): KandidatNarasi => ({ chain: "solana", simbol: "SI", nama: null, mc: null, holder: null, likuiditas: null, lahir: null, kol: [], dariKlaster: false, ...o });
  const ks = [
    ...tiruan.map((c, i) => k({ ca: c, mc: 8_000 + i * 1000, holder: 30, likuiditas: 6_000, lahir: NOW - 20 * M, dariKlaster: true })),
    k({ ca: SOL_LAMA, mc: 5.9e6, holder: 12_000, likuiditas: 300_000, lahir: NOW - 20 * D }),
    k({ ca: RH_SI, chain: "robinhood", mc: 4.4e6, holder: 3_000, likuiditas: 150_000, lahir: NOW - 3 * D, kol: [{ handle: "Iknowwhyy", mc: 880_000, pada: NOW - 3 * H }] }),
    k({ ca: ANOM, mc: 50e6, holder: 5, likuiditas: 900, lahir: NOW - 2 * D }),
  ];
  const p = pilihPemimpinNarasi(ks, NOW);
  ok("pemimpin = SI Solana lama (MC $5,9M, holder 12K) — bukan tiruan baru, bukan pool anomali $50M", p.pemimpin?.ca === SOL_LAMA, p.pemimpin);
  ok("pesaing ke-1 = Super Inu Robinhood; pool anomali holder 5 tidak jadi kandidat (holder < 10)", p.pesaing[0]?.ca === RH_SI && !p.urut.some((x) => x.ca === ANOM) && p.nHolderKecil === 1, p.urut.map((x) => x.ca.slice(0, 8)));
  // kasus PAIDBOT 27 Sep 04:53: pesaing holder 3 & 2 berlikuiditas tercatat mengalahkan token asli holder 267 (likuiditas tak diketahui)
  const paid = pilihPemimpinNarasi([
    k({ ca: tiruan[1]!, mc: 9_290, holder: 3, likuiditas: 7_273, lahir: NOW - 16 * M, dariKlaster: true, kol: [{ handle: "a", mc: null, pada: NOW }] }),
    k({ ca: tiruan[2]!, mc: 3_920, holder: 2, likuiditas: 7_286, lahir: NOW - 15 * M, dariKlaster: true, kol: [{ handle: "b", mc: null, pada: NOW }] }),
    k({ ca: tiruan[3]!, mc: 15_600, holder: 564, likuiditas: 7_271, lahir: NOW - 17 * M, dariKlaster: true, kol: [{ handle: "c", mc: null, pada: NOW }] }),
  ], NOW);
  // 28 Sep (boss): global fee terbesar di atas; Solana fee < 0,4 SOL (indikasi bot) paling bawah
  const fee = pilihPemimpinNarasi([
    k({ ca: tiruan[1]!, mc: 900_000, holder: 1_500, likuiditas: 60_000, lahir: NOW - 40 * M, dariKlaster: true, kol: [{ handle: "a", mc: null, pada: NOW }], feeNative: 0.13 }),
    k({ ca: tiruan[2]!, mc: 300_000, holder: 900, likuiditas: 40_000, lahir: NOW - 40 * M, dariKlaster: true, kol: [{ handle: "b", mc: null, pada: NOW }], feeNative: 12 }),
    k({ ca: tiruan[3]!, mc: 500_000, holder: 1_000, likuiditas: 50_000, lahir: NOW - 40 * M, dariKlaster: true, kol: [{ handle: "c", mc: null, pada: NOW }], feeNative: 30 }),
  ], NOW);
  ok("pemimpin = fee terbesar (30 SOL); fee 0,13 SOL (bot) paling bawah", fee.pemimpin?.ca === tiruan[3] && fee.urut[fee.urut.length - 1]?.ca === tiruan[1], fee.urut.map((x) => x.feeNative));
  ok("holder 3 & 2 bukan pemimpin/pesaing (kasus PAIDBOT)", paid.pemimpin?.ca === tiruan[3] && paid.pesaing.length === 0 && paid.nHolderKecil === 2, paid.urut.map((x) => x.holder));
  ok("6 tiruan baru dikecualikan & dihitung", p.nTiruan === 6);
  const tiruanBerKol = pilihPemimpinNarasi([k({ ca: tiruan[0]!, mc: 9_000, holder: 30, likuiditas: 6_000, lahir: NOW - 10 * M, dariKlaster: true, kol: [{ handle: "x", mc: 9000, pada: NOW }] })], NOW);
  ok("token baru yang DIBELI KOL bukan tiruan (tetap kandidat)", tiruanBerKol.pemimpin?.ca === tiruan[0]);
  ok("semua tiruan → pemimpin null (tanpa kartu)", pilihPemimpinNarasi(ks.slice(0, 6), NOW).pemimpin === null);
  ok("maksDalamJendela: 5 lahir dalam 50 mnt dari 7 → 5", maksDalamJendela([0, 10, 20, 30, 50, 200, 400].map((x) => NOW + x * M), 60 * M) === 5);
  const kl = narasiDariKlaster([
    { id: 1, kunci: "sym:SI", chain: "solana", tokoh: null, diperbarui_pada: NOW, token_json: JSON.stringify(tiruan.slice(0, 4).map((c, i) => ({ ca: c, symbol: "SI", mc: 1, volume: 1, holder: 1, lahir: NOW - i * M, launchpad: null }))) },
    { id: 2, kunci: "x:realdonaldtrump/123", chain: "bsc", tokoh: "realdonaldtrump", diperbarui_pada: NOW, token_json: JSON.stringify([{ ca: "0x" + "b".repeat(40), symbol: "SI", mc: 1, volume: 1, holder: 1, lahir: NOW, launchpad: null }]) },
  ], { minToken: 5, jendelaMenit: 60 });
  ok("pemicu: sym:SI 4 token (< 5) sendiri tidak lolos, tapi klaster URL tokoh ber-simbol SI lolos → satu narasi SI lintas chain", kl.length === 1 && kl[0]!.narasi === "SI" && kl[0]!.tokoh === "realdonaldtrump" && kl[0]!.chains.join() === "bsc", kl);
}

// ── 2. KEPUTUSAN KARTU (murni) ──
console.log("\n2. SATU KARTU PER NARASI PER 6 JAM (murni)");
{
  const o = { jedaKartuJam: 6, jedaUpdateMenit: 15 };
  ok("tanpa riwayat → 'baru' posisi 1", JSON.stringify(putuskanKartu([], "A", [], NOW, o)) === JSON.stringify({ kirim: true, jenis: "baru", posisi: 1, kolBaru: [] }));
  const r0 = [{ pada: NOW - 2 * H, jenis: "baru", ca: "A", posisi: 1, kolSemua: ["k1"] }];
  ok("2 jam kemudian tanpa perubahan → tidak kirim", !putuskanKartu(r0, "A", ["k1"], NOW, o).kirim);
  const u = putuskanKartu(r0, "A", ["k1", "k2"], NOW, o);
  ok("KOL baru masuk → 'update_kol' posisi 0, kolBaru [k2]", u.kirim && u.jenis === "update_kol" && u.posisi === 0 && u.kolBaru.join() === "k2", u);
  const g = putuskanKartu(r0, "B", ["k1"], NOW, o);
  ok("pemimpin berganti → 'update_pemimpin' posisi 1", g.kirim && g.jenis === "update_pemimpin" && g.posisi === 1, g);
  ok("update < 15 mnt dari kartu terakhir → tidak kirim", !putuskanKartu([{ ...r0[0]!, pada: NOW - 5 * M }], "B", ["k9"], NOW, o).kirim);
  ok("≥ 6 jam sejak 'baru' → 'baru' lagi", putuskanKartu([{ ...r0[0]!, pada: NOW - 6 * H - M }], "A", ["k1"], NOW, o).jenis === "baru");
  const bolak = putuskanKartu([{ pada: NOW - H, jenis: "update_pemimpin", ca: "B", posisi: 1, kolSemua: [] }, ...r0], "A", [], NOW, o);
  ok("pemimpin kembali ke A (sudah posisi di jendela ini) → update tanpa posisi paper baru", bolak.jenis === "update_pemimpin" && bolak.posisi === 0, bolak);
  // NARASI 24 JAM (3 Okt 2026, boss: "narasi hanya butuh 24 jam saja")
  const kartu = (jamDariNow: number, jenis = "baru") => ({ pada: NOW + jamDariNow * H, jenis, ca: "A", posisi: 0, kolSemua: [] });
  const rantai = [kartu(20, "update_kol"), kartu(6), kartu(0)]; // terbaru dulu
  const e1 = episodeNarasi(rantai, NOW + 24 * H + M);
  ok("episode: rantai kartu 0 j / 6 j / 20 j, now = 24 j + 1 mnt → mulai = kartu 0 j, KEDALUWARSA", e1.mulai === NOW && e1.kedaluwarsa, e1);
  ok("episode: now = 23 j 59 mnt → belum kedaluwarsa", !episodeNarasi(rantai, NOW + 24 * H - M).kedaluwarsa);
  const e2 = episodeNarasi([kartu(0)], NOW + 25 * H);
  ok("episode: kartu terakhir 25 j lalu (diam ≥ 24 j) → episode baru boleh (mulai null)", e2.mulai === null && !e2.kedaluwarsa, e2);
  const e3 = episodeNarasi([kartu(30), kartu(0)], NOW + 32 * H);
  ok("episode: jeda ≥ 24 j memutus rantai → episode baru mulai di kartu 30 j (2 j lalu), belum kedaluwarsa", e3.mulai === NOW + 30 * H && !e3.kedaluwarsa, e3);
  ok("episode: tanpa riwayat → mulai null", episodeNarasi([], NOW).mulai === null);
}

// ── 3. TICK NARASI (DB + mock GMGN) ──
console.log("\n3. TICK NARASI: pemimpin lama, topik conviction, bukan chat utama, thesis");
const infoMock: Record<string, InfoSegar> = {
  [SOL_LAMA]: { mc: 5.9e6, holder: 12_000, likuiditas: 300_000, lahir: NOW - 20 * D },
  [RH_SI]: { mc: 4.4e6, holder: 3_000, likuiditas: 150_000, lahir: NOW - 3 * D },
};
const lilinMock = new Map<string, Candle[]>();
const nLilin = { n: 0 };
const kirimNarasi: string[] = [];
const deps: DepsNarasi = {
  info: async (_c, a) => infoMock[a] ?? null,
  lilin: async (_c, a, _r, dari, sampai) => { nLilin.n++; return (lilinMock.get(a) ?? []).filter((c) => c.ts * 1000 >= dari && c.ts * 1000 <= sampai); },
  buzz: DEPS_NARASI_ASLI.buzz,
  kirim: (t) => { kirimNarasi.push(t); DEPS_NARASI_ASLI.kirim(t); },
};
{
  // klaster SI: 6 tiruan lahir dalam 40 mnt
  const tokJson = JSON.stringify(tiruan.map((c, i) => ({ ca: c, symbol: "SI", mc: 6_000 + i * 1500, volume: 2_000, holder: 25, lahir: NOW - 45 * M + i * 7 * M, launchpad: "pump" })));
  d.prepare("INSERT INTO katalis_klaster (kunci, chain, pertama_pada, terdeteksi_pada, diperbarui_pada, n_token, token_json) VALUES ('sym:SI', 'solana', ?, ?, ?, 6, ?)").run(NOW - 45 * M, NOW - 30 * M, NOW - 2 * M, tokJson);
  const tok = d.prepare("INSERT INTO tokens (chain, address, symbol, name, first_seen_at, last_updated_at, pair_created_at, mcap_usd, liquidity_usd, holder_count) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)");
  tok.run("solana", SOL_LAMA, "SI", "Super Intelligence", NOW - 20 * D, NOW - 10 * M, NOW - 20 * D, 5.5e6, 280_000, 9_600);
  tok.run("robinhood", RH_SI, "SI", "Super Inu", NOW - 3 * D, NOW - 5 * M, NOW - 3 * D, 4.2e6, 140_000, null);
  tok.run("solana", BASI, "$SI", "Old SI", NOW - 200 * D, NOW - 30 * D, NOW - 200 * D, 50e6, 1e6, 40_000);
  const kol = d.prepare("INSERT INTO kol_alert (pada, handle, arah, symbol, nama, chain, ca, mcap_usd) VALUES (?, ?, ?, ?, ?, ?, ?, ?)");
  kol.run(NOW - 3 * H, "Iknowwhyy", "beli", "SI", "Super Inu", "robinhood", RH_SI, 880_000);
  kol.run(NOW - 2 * H, "NachSOL", "beli", "SI", "Super Inu", "robinhood", RH_SI, 4.4e6);
  kol.run(NOW - H, "RugDalio", "beli", "SI", "Super Intelligence", "solana", SOL_LAMA, 5.2e6);
  // thesis terekam untuk pemimpin (thesis_kol) + buku_call fomoleaderboardfeed
  d.prepare("INSERT INTO thesis_kol (pada, sumber, handle, ca, symbol, chain, teks) VALUES (?, 'copyfomo', 'RugDalio', ?, 'SI', 'solana', ?)").run(NOW - 50 * M, SOL_LAMA, "Trump post = super intelligence <b>narrative</b>; OG SI with real holders " + "x".repeat(200));
  kvSetJson("kol_rapor", { rugdalio: { label: "bagus", nDinilai: 12 } });

  const r = await narasiMeledakTick(NOW, deps);
  ok("tick: 1 narasi, 1 kartu", r.narasi === 1 && r.kartu === 1, r);
  const row = d.prepare("SELECT * FROM narasi_kartu").get() as Record<string, unknown>;
  ok("narasi_kartu: pemimpin = SI Solana LAMA, MC dari GMGN segar $5,9M, posisi 1, 6 tiruan, token basi $50M tidak jadi kandidat",
    row.ca === SOL_LAMA && row.mc_kartu === 5.9e6 && row.posisi === 1 && row.n_tiruan === 6 && row.jenis === "baru" && !String(row.pesaing_json).includes(BASI), row);
  ok("pesaing = Super Inu Robinhood dengan 2 KOL", JSON.parse(String(row.pesaing_json))[0]?.ca === RH_SI && JSON.parse(String(row.pesaing_json))[0]?.nKol === 2);
  const kartu = kirimNarasi[0] ?? "";
  ok("kartu HTML: judul NARASI MELEDAK, PEMIMPIN [SOLANA], CA <code>, tautan gmgn, KOL RugDalio @ MC beli, tiruan 6",
    kartu.includes("NARASI MELEDAK") && kartu.includes("PEMIMPIN</b> [SOLANA]") && kartu.includes(`<code>${SOL_LAMA}</code>`) && kartu.includes(`gmgn.ai/sol/token/0xalpha_${SOL_LAMA}`) && kartu.includes("RugDalio @ $5.20M") && kartu.includes("tiruan baru: 6 dari"), kartu);
  // 5 Okt 2026 (boss): kembaran ikut dikirim — tiruan baru tampil dengan CA & tautan, pemimpin ditandai sementara
  ok("kartu: kembaran (termasuk tiruan) tampil dengan CA + tautan GMGN; pemimpin 'sementara'", kartu.includes("kembaran (") && kartu.includes("🐑 tiruan baru · [SOLANA]")
    && tiruan.slice(0, 4).every((c) => kartu.includes(`<code>${c}</code>`)) && kartu.includes("sementara — belum tentu menang"), kartu);
  ok("kartu: baris 𝕏 = riset agen menyusul (tanpa API), bukan 'sepi'", kartu.includes(BARIS_X_MENYUSUL) && !kartu.includes("sepi"));
  ok("kartu: thesis terekam masuk (handle + label rapor + waktu relatif, ≤160 huruf, HTML di-escape)",
    kartu.includes("📝 <b>thesis</b>") && kartu.includes("RugDalio ⭐bagus(n12) · 50 mnt lalu") && kartu.includes("&lt;b&gt;narrative&lt;/b&gt;") && !kartu.includes("x".repeat(170)), kartu);
  ok("kartu narasi → TOPIK CONVICTION (notifyPipa 'conviction')", pipa.length === 1 && pipa[0]!.topik === "conviction" && pipa[0]!.pesan === kartu, pipa.map((p) => p.topik));
  ok("kartu narasi TIDAK ke chat utama (notify)", utama.length === 0, utama);
  const antre = d.prepare("SELECT * FROM x_riset_antre").all() as Array<Record<string, unknown>>;
  ok("pemimpin narasi masuk antrean riset X (sumber narasi)", antre.length === 1 && antre[0]!.ca === SOL_LAMA && antre[0]!.sumber === "narasi" && antre[0]!.status === "antre", antre);

  const r2 = await narasiMeledakTick(NOW + 20 * M, deps);
  ok("20 mnt kemudian tanpa perubahan → tanpa kartu", r2.kartu === 0, r2);
  kol.run(NOW + 25 * M, "NewKol", "beli", "SI", "Super Intelligence", "solana", SOL_LAMA, 6e6);
  d.prepare("UPDATE katalis_klaster SET diperbarui_pada = ?").run(NOW + 29 * M);
  const r3 = await narasiMeledakTick(NOW + 30 * M, deps);
  const up = d.prepare("SELECT jenis, posisi FROM narasi_kartu ORDER BY id DESC LIMIT 1").get() as { jenis: string; posisi: number };
  ok("KOL baru masuk pemimpin → kartu 'update_kol' (tanpa posisi paper baru), tanda 🆕", r3.kartu === 1 && up.jenis === "update_kol" && up.posisi === 0 && (kirimNarasi[1] ?? "").includes("NewKol 🆕"), { r3, up });
  d.prepare("UPDATE katalis_klaster SET diperbarui_pada = ?").run(NOW + 50 * M);
  ok("tanpa perubahan lagi (< 6 j) → tanpa kartu", (await narasiMeledakTick(NOW + 55 * M, deps)).kartu === 0);
  d.prepare("UPDATE katalis_klaster SET diperbarui_pada = ?").run(NOW + 6 * H + 5 * M);
  const r6 = await narasiMeledakTick(NOW + 6 * H + 6 * M, deps);
  ok("≥ 6 jam sejak kartu 'baru' (klaster masih aktif) → kartu 'baru' lagi", r6.kartu === 1 && (d.prepare("SELECT jenis FROM narasi_kartu ORDER BY id DESC LIMIT 1").get() as { jenis: string }).jenis === "baru", r6);
  ok("antrean riset X tetap satu baris per token (tidak diantrekan ulang)", (d.prepare("SELECT count(*) n FROM x_riset_antre").get() as { n: number }).n === 1);
  ok("semua kartu narasi tetap tidak ke chat utama", utama.length === 0);
  cfg.narasiMeledak.aktif = false;
  ok("saklar narasiMeledak.aktif=false → tanpa kartu narasi", (await narasiMeledakTick(NOW + 13 * H, deps)).kartu === 0);
  cfg.narasiMeledak.aktif = true;
  // NARASI 24 JAM: klaster masih aktif 24 j 10 mnt sesudah kartu pertama (kartu NOW, NOW+30M, NOW+6H) → diam, tanpa panggilan GMGN
  d.prepare("UPDATE katalis_klaster SET diperbarui_pada = ?").run(NOW + 24 * H + 5 * M);
  const nKartuSebelum = (d.prepare("SELECT count(*) n FROM narasi_kartu").get() as { n: number }).n;
  const nilaiAwal = cfg.narasiMeledak.maksNilaiPerTick;
  cfg.narasiMeledak.maksNilaiPerTick = 0; // penilaian paper 24 j diuji di bagian 7 (lilin mock dipasang di sana)
  const r24 = await narasiMeledakTick(NOW + 24 * H + 10 * M, deps);
  cfg.narasiMeledak.maksNilaiPerTick = nilaiAwal;
  ok("≥ 24 j sejak kartu pertama episode → kartu 0, kedaluwarsa 1 (narasi diam)", r24.kartu === 0 && r24.kedaluwarsa === 1 && r24.narasi === 1 && (d.prepare("SELECT count(*) n FROM narasi_kartu").get() as { n: number }).n === nKartuSebelum, r24);
}

// ── 4. nilaiBuzz ──
console.log("\n4. nilaiBuzz (murni)");
{
  let id = 0;
  const tw = (menitLalu: number, username: string, teks: string, p: Partial<{ followers: number; following: number; tweets: number; umurHari: number }> = {}): TweetX => ({
    id: String(++id), teks, waktu: NOW - menitLalu * M,
    penulis: { username, id: `u_${username}`, followers: p.followers ?? 800, following: p.following ?? 400, tweets: p.tweets ?? 2000, dibuat: NOW - (p.umurHari ?? 800) * D },
  });
  const CAX = SOL_LAMA;
  const tweets: TweetX[] = [
    tw(3, "analisOG", `Trump just posted about super intelligence and $SI holders are growing fast, watching this closely ${CAX}`, { followers: 25_000, following: 900, umurHari: 1500 }),
    tw(4, "Iknowwhyy", "$SI still early imo, the OG ticker with real holders and a proper narrative behind it", { followers: 900, following: 1200 }),
    tw(5, "shillmaster", "$SI 🚀🚀 send it LFG 100x", { followers: 300 }),
    tw(6, "botbaru", "Great project $SI with strong community and devs behind the scenes", { followers: 900, tweets: 6000, umurHari: 10 }),
    tw(7, "raid1", "Super Inu is the next big thing on solana get in $SI now friends"),
    tw(8, "raid2", "Super Inu is the next big thing on solana get in $SI now friends"),
    tw(9, "raid3", "Super Inu is the next big thing on solana get in $SI now friends"),
    tw(20, "kecil5", "I think $SI could do well because trump posted about it today honestly", { followers: 5 }),
    tw(30, "penyebar", `$SI ${ca("Aa1")} ${ca("Bb1")} ${ca("Cc1")} all good plays today for everyone watching charts`),
    tw(90, "lama", "$SI old tweet outside the one hour window should not count at all"),
    tw(2, "lainnya", "totally unrelated tweet about $SIX and other things happening today"),
  ];
  const h = nilaiBuzz(tweets, CAX, "SI", NOW, new Set(["iknowwhyy"]));
  const kelasDari = (u: string) => h.akun.find((a) => a.username === u)?.kelas;
  ok("BAGUS: follower 25K, umur 4 th, rasio wajar", kelasDari("analisOG") === "BAGUS");
  ok("BAGUS: KOL di daftar kita walau follower < 5K", kelasDari("Iknowwhyy") === "BAGUS");
  ok("PROMO: teks hanya $ticker + 'send it LFG 100x' 🚀", kelasDari("shillmaster") === "PROMO" && teksPromo("$SI 🚀🚀 send it LFG 100x") && !teksPromo("Trump just posted about super intelligence and holders are growing"));
  ok("BOT: akun 10 hari dengan 600 tweet/hari", kelasDari("botbaru") === "BOT");
  ok("BOT: teks salin-tempel identik dari 3 akun (raid)", ["raid1", "raid2", "raid3"].every((u) => kelasDari(u) === "BOT"));
  ok("KECIL: follower 5 (pemilik: sampah)", kelasDari("kecil5") === "KECIL");
  ok("PROMO: akun menyebut ≥ 3 CA berbeda", kelasDari("penyebar") === "PROMO");
  ok("tweet > 60 mnt & $SIX (ticker lain) tidak dihitung", !kelasDari("lama") && !kelasDari("lainnya"));
  ok("hitungan: 9 akun, 9 tweet 60 mnt, 7 tweet 10 mnt → hangat 🔥", h.nAkun === 9 && h.nTweet === 9 && h.n10 === 7 && h.hangat, { nAkun: h.nAkun, nTweet: h.nTweet, n10: h.n10 });
  ok("teks satu baris: '𝕏 buzz: 9 akun · 10 mnt 7 tweet 🔥 … · 2 bagus · 6 promo/bot · 1 akun kecil'",
    h.teks.startsWith("𝕏 buzz: 9 akun · 10 mnt 7 tweet 🔥") && h.teks.includes("2 bagus") && h.teks.includes("6 promo/bot") && h.teks.includes("1 akun kecil"), h.teks);
  ok("narasi: CA paling banyak disebut akun BAGUS = pemimpin", h.caTeratasBagus[0]?.ca === CAX, h.caTeratasBagus);
  const dingin = nilaiBuzz([tw(40, "analisOG", "$SI quiet but holding", { followers: 25_000, following: 900, umurHari: 1500 }), tw(50, "x2", "$SI chart looks healthy and volume is steady today")], CAX, "SI", NOW, new Set());
  ok("tweet hanya 40–50 mnt lalu → tidak hangat", !dingin.hangat && dingin.n10 === 0);
  ok("ada akses tapi 0 tweet → 'sepi' (jujur)", nilaiBuzz([], CAX, "SI", NOW, new Set()).teks.includes("sepi"));
}

// ── 5. TANPA AKSES, ADAPTER, BATAS, CACHE ──
console.log("\n5. PENYEDIA X: tanpa akses, adapter, batas harian, cache, kunci tidak bocor");
{
  _pakaiPenyediaUntukUji(undefined);
  ok("config xCari 'tidak' → aksesApiX false", !aksesApiX());
  const b = await barisBuzzToken(SOL_LAMA, "SI", NOW);
  ok("tanpa akses → '𝕏 ❔ belum ada akses pencarian X' (BUKAN 'sepi')", b === "𝕏 ❔ belum ada akses pencarian X" && !b.includes("sepi"), b);
  cfg.xCari.penyedia = "twitterapi"; cfg.xCari.kunci = "";
  ok("penyedia dipilih tapi kunci kosong → tetap tanpa akses", !aksesApiX() && (await cariX("q", NOW - H, NOW)).status === "tanpa_akses");
  cfg.xCari.penyedia = "tidak";

  const panggil: Array<{ url: string; headers: Record<string, string> }> = [];
  const twJson = { tweets: [{ id: "1", text: "$SI gm", createdAt: "Sat Sep 26 04:55:00 +0000 2026", author: { userName: "abc", id: "9", followers: 1234, following: 10, statusesCount: 50, createdAt: "Thu Dec 13 08:41:26 +0000 2007", isBlueVerified: true } }], has_next_page: true, next_cursor: "C2" };
  const tApi = penyediaTwitterApi("KUNCI-RAHASIA-1", 2, async (url, headers) => { panggil.push({ url, headers }); return { status: 200, json: twJson }; });
  const hasilT = await tApi.cari(queryToken(SOL_LAMA, "SI"), NOW - H);
  ok("twitterapi: GET advanced_search, header X-API-Key, queryType=Latest, since_time, halaman ke-2 memakai cursor",
    panggil[0]!.url.startsWith("https://api.twitterapi.io/twitter/tweet/advanced_search?query=") && panggil[0]!.headers["X-API-Key"] === "KUNCI-RAHASIA-1"
    && panggil[0]!.url.includes("queryType=Latest") && decodeURIComponent(panggil[0]!.url).includes(`since_time:${Math.floor((NOW - H) / 1000)}`) && panggil[1]!.url.includes("cursor=C2") && tApi.panggilanTerakhir!() === 2, panggil.map((p) => p.url));
  ok("twitterapi: peta TweetX (waktu format klasik X, follower, umur akun, verified)",
    hasilT[0]!.waktu === Date.UTC(2026, 8, 26, 4, 55) && hasilT[0]!.penulis.followers === 1234 && hasilT[0]!.penulis.dibuat === Date.UTC(2007, 11, 13, 8, 41, 26) && hasilT[0]!.penulis.verified === true, hasilT[0]);
  const sdPanggil: Array<{ url: string; headers: Record<string, string> }> = [];
  const sd = penyediaSocialData("KUNCI-SD", 1, async (url, headers) => { sdPanggil.push({ url, headers }); return { status: 200, json: { next_cursor: null, tweets: [{ id_str: "7", full_text: "$SI up", tweet_created_at: "2026-09-26T04:58:00.000000Z", user: { screen_name: "zz", id_str: "3", followers_count: 5, friends_count: 900, statuses_count: 10, created_at: "2026-09-20T00:00:00.000000Z", verified: false } }] } }; });
  const hasilS = await sd.cari("$SI", NOW - H);
  ok("socialdata: GET /twitter/search?type=Latest, Bearer; peta id_str/full_text/tweet_created_at/user.*",
    sdPanggil[0]!.url.startsWith("https://api.socialdata.tools/twitter/search?query=") && sdPanggil[0]!.url.includes("type=Latest") && sdPanggil[0]!.headers.Authorization === "Bearer KUNCI-SD"
    && hasilS[0]!.id === "7" && hasilS[0]!.waktu === Date.UTC(2026, 8, 26, 4, 58) && hasilS[0]!.penulis.following === 900, hasilS);
  ok("uraiWaktuX: ISO / klasik / detik epoch", uraiWaktuX("2026-09-26T04:58:00Z") === Date.UTC(2026, 8, 26, 4, 58) && uraiWaktuX(1_790_000_000) === 1_790_000_000_000 && uraiWaktuX("x") === null);

  // galat HTTP tidak membawa kunci
  _pakaiPenyediaUntukUji(penyediaTwitterApi("KUNCI-RAHASIA-2", 1, async () => ({ status: 401, json: { msg: "bad key KUNCI-RAHASIA-2" } })));
  const g = await cariX("$ZZ", NOW - H, NOW);
  ok("HTTP 401 → status galat, pesan hanya kode HTTP (kunci tidak ikut)", g.status === "galat" && g.galat === "twitterapi HTTP 401" && !JSON.stringify(g).includes("RAHASIA"), g);
  ok("baris kartu galat → '𝕏 ❔ pencarian X gagal …' tanpa kunci", !(await barisBuzzToken(null, "ZZ", NOW + 1)).includes("RAHASIA"));

  // cache 5 mnt & batas harian
  let n = 0;
  const mock: PenyediaCariX = { nama: "mock", cari: async (_q, sejak) => { n++; return [{ id: "a", teks: "$SI analysis thread with real content from someone", waktu: sejak + 58 * M, penulis: { username: "u1", id: "1", followers: 10_000, following: 100, tweets: 3000, dibuat: NOW - 900 * D } }]; } };
  _pakaiPenyediaUntukUji(mock);
  cfg.xCari.maksPanggilanHari = 1_000;
  const l1 = await barisBuzzToken(SOL_LAMA, "SI", NOW + 2 * D);
  const l2 = await barisBuzzToken(SOL_LAMA, "SI", NOW + 2 * D + 4 * M);
  ok("ada akses: baris '𝕏 buzz: 1 akun …' & cache 5 mnt (satu panggilan untuk dua kartu)", l1.startsWith("𝕏 buzz: 1 akun") && l1 === l2 && n === 1, { l1, n });
  await barisBuzzToken(SOL_LAMA, "SI", NOW + 2 * D + 6 * M);
  ok("sesudah 5 mnt → panggil ulang", n === 2);
  cfg.xCari.maksPanggilanHari = 3;
  const b3 = await barisBuzzToken(RH_SI, "SI", NOW + 2 * D + 7 * M);
  const b4 = await barisBuzzToken(BASI, "SI", NOW + 2 * D + 8 * M);
  ok("batas panggilan/hari → '𝕏 ❔ batas … habis' tanpa memanggil penyedia", b3.startsWith("𝕏 buzz") && b4 === "𝕏 ❔ batas panggilan pencarian X hari ini habis" && n === 3, { b3, b4, n });
  _pakaiPenyediaUntukUji(undefined);
}

// ── 6. ANTREAN RISET X AGEN + THESIS ──
console.log("\n6. RISET X AGEN: antrean unik, kedaluwarsa, validasi ketat, kartu susulan, thesis");
{
  const CV = ca("Conv1"), CV2 = ca("Conv2"), EVM = "0xABCDEF" + "1".repeat(34);
  ok("conviction pertama → diantrekan; kartu conviction kedua token sama → tidak diantrekan ulang",
    antreXRiset({ chain: "solana", ca: CV, ticker: "PEPA", nama: null, sumber: "conviction", mcKartu: 120_000, pada: NOW + 7 * H }) === true
    && antreXRiset({ chain: "solana", ca: CV, ticker: "PEPA", nama: null, sumber: "conviction", mcKartu: 150_000, pada: NOW + 7 * H + 30 * M }) === false);
  ok("EVM: CA beda huruf besar/kecil = token yang sama", antreXRiset({ chain: "robinhood", ca: EVM, ticker: "RHX", nama: null, sumber: "conviction", mcKartu: 1, pada: NOW + 7 * H })
    && !antreXRiset({ chain: "robinhood", ca: EVM.toLowerCase(), ticker: "RHX", nama: null, sumber: "conviction", mcKartu: 1, pada: NOW + 7 * H }));
  antreXRiset({ chain: "solana", ca: CV2, ticker: "BASI", nama: null, sumber: "conviction", mcKartu: 1, pada: NOW + 4 * H });
  d.prepare("INSERT INTO buku_call (sumber, caller, jenis_caller, aksi, chain, ca, pada, teks, pertama_di_chat, pertama_global) VALUES ('fomoleaderboardfeed', 'bluntz_capital', 'kol', 'thesis', 'solana', ?, ?, ?, 1, 0)")
    .run(CV, NOW + 6 * H + 50 * M, "$PEPA thesis bluntz_capital (@bluntz)\nfrog meta rotation, dev active & buyback live\n这是翻译\nPosition: $2k");
  const T = NOW + 7 * H + 10 * M;
  const j = ambilAntreanXRiset(10, T);
  ok("antre: token > 2 jam dibuang (kedaluwarsa), yang tersisa ditandai 'diambil', terbaru dulu",
    !j.some((x) => x.ca === CV2) && (d.prepare("SELECT status FROM x_riset_antre WHERE ca = ?").get(CV2) as { status: string }).status === "kedaluwarsa"
    && (d.prepare("SELECT status FROM x_riset_antre WHERE ca = ?").get(CV) as { status: string }).status === "diambil", j.map((x) => [x.ca, x.umurAntreMenit]));
  const jCv = j.find((x) => x.ca === CV) as { thesis: Array<{ handle: string; teks: string }>; dicariSaran: string[]; mcKartu: number };
  ok("JSON antre memuat thesis[] (buku_call thesis → baris thesis, terjemahan dibuang), dicariSaran [CA, $TICKER], MC kartu",
    jCv.thesis.length === 1 && jCv.thesis[0]!.handle === "bluntz_capital" && jCv.thesis[0]!.teks === "frog meta rotation, dev active & buyback live" && jCv.dicariSaran.join() === `${CV},$PEPA` && jCv.mcKartu === 120_000, jCv);
  ok("thesis: tanpa thesis → tanpa baris (bukan 'tidak ada')", barisThesis(thesisToken("solana", ca("Kosong"), T, 3, d), T).length === 0);

  const baik = {
    ca: CV, dicari: [CV, "$PEPA"], sumber: ["https://x.com/search?q=%24PEPA&f=live"],
    akun: [
      { username: "analisOG", followers: 25_000, umurHari: 1500, kelas: "bagus", tweet10m: 1, tweet60m: 2, catatan: "thread <script>alert(1)</script> soal dev" },
      { username: "bagus2", followers: 8_000, umurHari: 700, kelas: "bagus", tweet10m: 0, tweet60m: 1 },
      { username: "shill1", followers: 100, umurHari: 20, kelas: "promo", tweet10m: 3, tweet60m: 5, catatan: "" },
    ],
    ringkas: { nAkun: 14, tweet10m: 6, tweet60m: 18, nBagus: 2, nPromo: 7, nBot: 3, hangat: true, vonis: "KUAT", alasan: "2 akun bagus menulis thesis sendiri, hangat" },
  };
  const cacat: unknown[] = [
    { ...baik, ringkas: { ...baik.ringkas, tweet10m: 30 } },
    { ...baik, akun: [{ ...baik.akun[0], kelas: "hebat" }] },
    { ...baik, sumber: [] },
    { ...baik, ringkas: { ...baik.ringkas, nBagus: 1 } },
    { ...baik, akun: [{ ...baik.akun[0], username: "bukan username sah!" }] },
    { ...baik, ringkas: { ...baik.ringkas, vonis: "MANTAP" } },
    { ...baik, ca: "bukanCA" },
    "teks",
  ];
  const alasan = cacat.map((c) => { const v = validasiHasilRiset(c, T); return v.ok ? "LOLOS" : v.alasan; });
  ok("validasi ketat: 8 item cacat ditolak (tweet10m>60m, kelas asing, tanpa sumber, jumlah kelas > ringkas, username, vonis, CA, bukan objek)", alasan.every((a) => a !== "LOLOS"), alasan);
  const res = terimaHasilXRiset([cacat[0], baik, { ...baik, ca: ca("TakAda") }], T + 5 * M);
  ok("terima hasil: item baik disimpan, item cacat & CA tak diantrekan ditolak satu per satu",
    res.diterima.join() === CV && res.ditolak.length === 2 && res.ditolak.some((x) => x.alasan.includes("tidak ada di antrean")), res);
  ok("hasil kedua untuk CA yang sudah selesai → ditolak", terimaHasilXRiset([baik], T + 6 * M).ditolak[0]?.alasan.startsWith("status selesai") === true);

  // bentuk B: tweet mentah → nilaiBuzz
  const mentah = { ca: EVM.toLowerCase(), dicari: ["$RHX"], sumber: ["https://x.com/search?q=%24RHX"], tweets: [
    { id: "t1", teks: "$RHX 🚀 send it", waktu: new Date(T + 4 * M).toISOString(), penulis: { username: "shillA", followers: 200, umurHari: 400 } },
    { id: "t2", teks: "$RHX has a real robinhood angle, team doxxed and liquidity locked for months", waktu: new Date(T + 2 * M).toISOString(), penulis: { username: "bigacct", followers: 40_000, following: 300, umurHari: 2000 } },
  ] };
  const vm = validasiHasilRiset(mentah, T + 5 * M, new Set(), "RHX");
  ok("bentuk B (tweet mentah) → ringkas dihitung nilaiBuzz: 2 akun, 1 bagus, 1 promo, vonis SEDANG", vm.ok && vm.hasil.dihitung && vm.hasil.ringkas.nAkun === 2 && vm.hasil.ringkas.nBagus === 1 && vm.hasil.ringkas.nPromo === 1 && vm.hasil.ringkas.vonis === "SEDANG", vm);
  ok("bentuk B diterima via CLI (CA EVM huruf kecil cocok antrean)", terimaHasilXRiset([mentah], T + 5 * M).diterima.length === 1);
  ok("tweet mentah cacat (tanpa waktu) → ditolak", !validasiHasilRiset({ ...mentah, tweets: [{ teks: "x", penulis: { username: "a" } }] }, T).ok);

  const kartuX: string[] = [];
  const nKirim = kirimKartuXRisetTertunda(T + 6 * M, (t) => kartuX.push(t));
  const kx = kartuX.find((k) => k.includes("$PEPA")) ?? "";
  ok("kartu susulan terkirim untuk 2 hasil", nKirim === 2 && kartuX.length === 2, nKirim);
  ok("kartu 𝕏 RISET X: judul, susulan conviction +selisih mnt, vonis KUAT hangat, hitungan, 2 akun bagus teratas, CA <code>",
    kx.includes("𝕏 <b>RISET X · $PEPA</b>") && kx.includes("susulan kartu 💎 conviction (+15 mnt") && kx.includes("vonis <b>KUAT</b> · 🔥 hangat")
    && kx.includes("14 akun · 10 mnt 6 tweet · 60 mnt 18 tweet · 2 bagus · 7 promo · 3 bot") && kx.includes("@analisOG (25.0K follower, 4.1 th") && kx.includes("@bagus2") && kx.includes(`<code>${CV}</code>`), kx);
  ok("kartu 𝕏: teks agen di-escape (<script> tidak mentah)", kx.includes("&lt;script&gt;") && !kx.includes("<script>"));
  ok("kartu 𝕏: thesis terekam ikut (bluntz_capital)", kx.includes("📝 <b>thesis</b>") && kx.includes("bluntz_capital") && kx.includes("frog meta rotation"), kx);
  ok("kartu tanpa thesis → tanpa baris thesis", !(kartuX.find((k) => k.includes("$RHX")) ?? "").includes("thesis"));
  ok("kartu susulan tidak terkirim dua kali", kirimKartuXRisetTertunda(T + 7 * M, (t) => kartuX.push(t)) === 0 && kartuX.length === 2);
  // kanal bawaan: topik conviction lewat notifyPipa
  const CV3 = ca("Conv3");
  antreXRiset({ chain: "solana", ca: CV3, ticker: "ABC", nama: null, sumber: "conviction", mcKartu: 1, pada: T });
  terimaHasilXRiset([{ ...baik, ca: CV3, dicari: ["$ABC"] }], T + M);
  const sebelum = pipa.length;
  kirimKartuXRisetTertunda(T + 2 * M);
  ok("kanal bawaan kartu 𝕏 = topik conviction, bukan chat utama", pipa.length === sebelum + 1 && pipa[pipa.length - 1]!.topik === "conviction" && pipa[pipa.length - 1]!.pesan.includes("RISET X · $ABC") && utama.length === 0);
  ok("kedaluwarsakan: 'diambil' > 2 j sejak antre & > 30 mnt sejak diambil → kedaluwarsa", (() => {
    const C4 = ca("Conv4");
    antreXRiset({ chain: "solana", ca: C4, ticker: "Q", nama: null, sumber: "conviction", mcKartu: 1, pada: T });
    ambilAntreanXRiset(5, T + 100 * M);
    kedaluwarsakanXRiset(T + 125 * M);
    const s1 = (d.prepare("SELECT status FROM x_riset_antre WHERE ca = ?").get(C4) as { status: string }).status;
    kedaluwarsakanXRiset(T + 131 * M);
    const s2 = (d.prepare("SELECT status FROM x_riset_antre WHERE ca = ?").get(C4) as { status: string }).status;
    return s1 === "diambil" && s2 === "kedaluwarsa";
  })());
}

// ── 7. PAPER ──
console.log("\n7. PAPER $10: 50 % di 2×, moonbag SL impas");
{
  const K = NOW;
  const c = (menit: number, o: number, h: number, l: number, cl: number): Candle => ({ ts: Math.floor((K + menit * M) / 1000), open: o, high: h, low: l, close: cl, volume: 1 });
  const naikTurun = [c(-1, 0.9, 0.95, 0.9, 0.95), c(0, 1, 1.1, 1, 1.05), c(30, 1.5, 2.2, 1.4, 2.1), c(60, 2, 2.1, 1.6, 1.8), c(360, 1.2, 1.3, 0.9, 1.0), c(1440, 3, 3, 3, 3)];
  const h1 = nilaiPaperNarasi(naikTurun, K, K + 30 * H);
  ok("TP 2× lalu jatuh ke harga masuk → SL impas: $10 → $15, status tutup; lilin sebelum kartu diabaikan", h1.hargaMasuk === 1 && h1.status === "tutup" && Math.abs((h1.paperUsd ?? 0) - 15) < 1e-9 && Math.abs((h1.puncakX ?? 0) - 3) < 1e-9, h1);
  ok("x_1j = close 1 j (1,8×), x_6j = 1,0×, x_24j = 3×", h1.x1j === 1.8 && h1.x6j === 1.0 && h1.x24j === 3, h1);
  const turun = nilaiPaperNarasi([c(0, 1, 1.2, 0.3, 0.4), c(120, 0.4, 0.5, 0.2, 0.5)], K, K + 3 * H);
  ok("tanpa TP → tanpa SL (pegang), ditandai close terakhir: $10 → $5; x_24j belum ada", turun.status === "pegang" && Math.abs((turun.paperUsd ?? 0) - 5) < 1e-9 && turun.x24j === null, turun);
  const satuLilin = nilaiPaperNarasi([c(0, 1, 2.5, 0.5, 1.2)], K, K + H);
  ok("TP & low ≤ masuk di lilin yang sama → SL impas BARU berlaku lilin berikutnya", satuLilin.status === "tp" && Math.abs((satuLilin.paperUsd ?? 0) - (10 + 5 * 1.2)) < 1e-9, satuLilin);
  // penilaian lewat tick (kartu pertama narasi pada NOW): lilin mock untuk pemimpin
  lilinMock.set(SOL_LAMA, naikTurun);
  const sebelum = nLilin.n;
  await narasiMeledakTick(NOW + 25 * H, deps);
  const r = d.prepare("SELECT paper_usd, paper_status, final, x_24j, dinilai_jam FROM narasi_kartu WHERE posisi = 1 ORDER BY id LIMIT 1").get() as Record<string, number | string>;
  ok("tick: kartu ber-posisi ≥ 24 j dinilai final dari lilin 1 m + 15 m (2 panggilan)", r.final === 1 && r.paper_status === "tutup" && r.paper_usd === 15 && r.dinilai_jam === 24 && nLilin.n - sebelum >= 2, r);
  // narasi diam ≥ 24 j sejak kartu terakhir (NOW+6H) → episode BARU boleh: kartu 'baru' lagi
  d.prepare("UPDATE katalis_klaster SET diperbarui_pada = ?").run(NOW + 30 * H + 30 * M);
  const rBaru = await narasiMeledakTick(NOW + 30 * H + 35 * M, deps);
  ok("sesudah diam ≥ 24 j → episode baru: kartu 'baru' (kedaluwarsa 0)", rBaru.kartu === 1 && rBaru.kedaluwarsa === 0 && (d.prepare("SELECT jenis FROM narasi_kartu ORDER BY id DESC LIMIT 1").get() as { jenis: string }).jenis === "baru", rBaru);
}

cfg.xCari = xCariAwal;
cfg.narasiMeledak = narasiAwal;
_pakaiDbUntukUji(null);
console.log(`\n${lulus} lulus, ${gagal} gagal`);
process.exit(gagal ? 1 : 0);
