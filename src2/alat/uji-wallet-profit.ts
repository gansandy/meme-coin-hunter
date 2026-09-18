// Uji WALLET PROFIT (varian WP, 17 Sep 2026) — TANPA jaringan, TANPA menyentuh DB.
//   npx tsx src2/alat/uji-wallet-profit.ts
//
// Semua yang diuji di sini adalah fungsi MURNI dari src2/belajar/walletProfit.ts, jadi uji ini menangkap
// kesalahan aritmetika sebelum papan pertama terbit — bukan sesudah kohort sudah dipakai sehari penuh.
//
// Yang diuji:
//   1.  FIFO unit: urutan beli (murah dulu) menentukan PnL, bukan rata-rata;
//   2.  jual sebagian: sisa antrean tidak ikut dihitung (unrealized tidak pernah jadi untung);
//   3.  jual TANPA beli teramati (transfer/airdrop) dibuang, bukan dihitung untung 100 %;
//   4.  tanpa-terbaik: token paling untung dibuang — wallet "satu trade beruntung" jatuh ke ≤ 0;
//   5.  mode perkiraan (tape tanpa jumlah token): posisi belum rata TIDAK dihitung;
//   6.  saringan bot: > 25 tx / 5 menit, dan beli→jual < 10 detik;
//   7.  saringan sniper: beli pada blok lahir pool;
//   8.  saringan ukuran median, trade tutup, token untung, hari aktif, menang %;
//   9.  peringkat: tanpa-terbaik per dolar × konsistensi, bukan PnL absolut;
//  10.  kohort beku + kontrol sepadan: kontrol tidak beririsan dengan kohort dan dipadankan ukurannya;
//  11.  spearman: papan identik → 1, papan terbalik → −1;
//  12.  determinisme RNG kontrol (seed sama → hasil sama).
//  13.  PAPAN ROI (lengan pembanding WR, PY-WALLET-ROI-2): wallet menang 20 % tetapi ROI tinggi LOLOS papan
//       ROI dan TIDAK lolos papan menang; bot/infra/sniper tetap dibuang; lead-time; dua papan tidak saling
//       menimpa (satu wallet punya peringkat sendiri di masing-masing papan).
import {
  ASET_QUOTE, alasanTolakRoi, deteksiBot, deteksiSniper, kontrolSepadan, leadTimeMedian, median, nilaiRoi, pnlFifo,
  ringkasWallet, rngSeed, saringRoi, skorRoi, skorWp, spearman, susunPapan, susunPapanRoi, SARING_BAKU,
  type RingkasWallet, type TradeWp,
} from "../belajar/walletProfit.js";

let gagal = 0;
function harap(kondisi: boolean, pesan: string): void {
  console.log(`  ${kondisi ? "OK  " : "GAGAL"} ${pesan}`);
  if (!kondisi) gagal++;
}
const dekat = (a: number, b: number, eps = 1e-6): boolean => Math.abs(a - b) < eps;

const T = Date.UTC(2026, 8, 17, 6, 0, 0);
const m = (menit: number): number => T + menit * 60e3;
const hari = (h: number): number => T + h * 864e5;

function t(token: string, sisi: "beli" | "jual", ts: number, qty: number | null, usd: number, extra: Partial<TradeWp> = {}): TradeWp {
  return { token, sisi, ts, qty, usd, ...extra };
}

console.log("\n── 1 & 2. FIFO unit ──");
{
  // beli 100 @ $1, beli 100 @ $2, jual 150 @ $3 → FIFO ambil 100@1 + 50@2 = untung 100×2 + 50×1 = 250
  const p = pnlFifo([
    t("A", "beli", m(0), 100, 100),
    t("A", "beli", m(1), 100, 200),
    t("A", "jual", m(2), 150, 450),
  ]);
  harap(dekat(p.pnl, 250), `FIFO ambil lot termurah dulu: pnl 250 (dapat ${p.pnl.toFixed(2)})`);
  harap(dekat(p.modal, 200), `modal = biaya lot yang TERPAKAI saja: 200 (dapat ${p.modal.toFixed(2)})`);
  // 18 Sep 2026 (kritik Astra §5): satu jual termatch = satu REALISASI (partial fill), BUKAN posisi tertutup.
  // Sisa 50 unit masih terbuka, jadi nTutup = 0 dan nilai persediaan terbuka harus terlihat.
  harap(p.nRealisasi === 1 && p.nToken === 1, `satu jual termatch = satu realisasi (dapat ${p.nRealisasi})`);
  harap(p.nTutup === 0, `posisi masih terbuka 50 unit → nTutup 0, bukan 1 (dapat ${p.nTutup})`);
  harap(p.nTutupVerifikasi === 0 && p.nTutupPerkiraan === 0, "mode unit tanpa posisi rata → verifikasi 0 DAN perkiraan 0");
  harap(dekat(p.biayaTerbuka ?? -1, 100) && dekat(p.perToken[0]!.unitTerbuka ?? -1, 50), `persediaan terbuka 50 unit / cost basis $100 (dapat ${p.perToken[0]!.unitTerbuka}/${p.biayaTerbuka?.toFixed(2)})`);
  harap(p.cakupanBiaya !== null && dekat(p.cakupanBiaya, 200 / 300), `cakupan cost basis 200/300 (dapat ${p.cakupanBiaya?.toFixed(3)})`);
  // sisa 50 @ $2 masih terbuka → tidak boleh muncul sebagai untung/rugi
  harap(!p.perToken[0]!.jualTanpaBeli, "sisa posisi terbuka BUKAN 'jual tanpa beli'");
}

console.log("\n── 3. jual tanpa beli teramati (transfer / airdrop) ──");
{
  const p = pnlFifo([t("A", "jual", m(0), 100, 500)]);
  harap(p.nToken === 0 && dekat(p.pnl, 0), "jual murni tanpa beli → token dibuang, pnl 0 (bukan untung $500)");
  harap(p.perToken[0]!.jualTanpaBeli, "ditandai jualTanpaBeli supaya terlihat di papan");
  const q = pnlFifo([t("A", "beli", m(0), 10, 10), t("A", "jual", m(1), 100, 200)]);
  harap(dekat(q.pnl, 10) && q.perToken[0]!.jualTanpaBeli, `jual 100 padahal beli 10 → hanya 10 yang dihitung (pnl ${q.pnl.toFixed(2)}), sisanya ditandai transfer`);
}

console.log("\n── 4. tanpa-terbaik membunuh 'satu trade beruntung' ──");
{
  const trades: TradeWp[] = [
    t("HOKI", "beli", m(0), 100, 100), t("HOKI", "jual", m(10), 100, 1100),      // +1000
    t("B", "beli", m(0), 100, 100), t("B", "jual", m(10), 100, 80),              // −20
    t("C", "beli", m(0), 100, 100), t("C", "jual", m(10), 100, 70),              // −30
  ];
  const p = pnlFifo(trades);
  harap(dekat(p.pnl, 950), `pnl total 950 (dapat ${p.pnl.toFixed(2)})`);
  harap(dekat(p.tanpaTerbaik, -50), `tanpa token terbaik = −50 (dapat ${p.tanpaTerbaik.toFixed(2)}) → wallet ini HARUS ditolak`);
  // Saringan dilonggarkan supaya yang MENGIKAT benar-benar tanpa-terbaik, bukan syarat n/hari.
  const longgar = { ...SARING_BAKU, minTradeTutup: 3, minTokenUntung: 1, minHariAktif: 1, minMenangPct: 0, ukuranMinUsd: 0 };
  const r = ringkasWallet("robinhood", "0xhoki", trades, { saring: longgar });
  harap(r.alasanTolak !== null && /tanpa-terbaik/.test(r.alasanTolak), `ditolak dengan alasan tanpa-terbaik (dapat: ${r.alasanTolak})`);
  // Pembanding: wallet dengan untung TERSEBAR lolos saringan longgar yang sama.
  const tersebar = ringkasWallet("robinhood", "0xtersebar", [
    t("A", "beli", m(0), 100, 100), t("A", "jual", m(10), 100, 160),
    t("B", "beli", m(0), 100, 100), t("B", "jual", m(10), 100, 150),
    t("C", "beli", m(0), 100, 100), t("C", "jual", m(10), 100, 140),
  ], { saring: longgar });
  harap(tersebar.alasanTolak === null, `untung tersebar 3 token lolos saringan yang sama (alasan: ${tersebar.alasanTolak})`);
}

console.log("\n── 5. mode perkiraan (tape tanpa jumlah token) ──");
{
  const belum = pnlFifo([t("A", "beli", m(0), null, 100), t("A", "beli", m(1), null, 100), t("A", "jual", m(5), null, 150)]);
  harap(belum.nToken === 0, "2 beli tetapi baru 1 jual → posisi belum rata, TIDAK dihitung");
  const rata = pnlFifo([t("A", "beli", m(0), null, 100), t("A", "jual", m(5), null, 150)]);
  harap(dekat(rata.pnl, 50) && rata.nToken === 1, `beli $100 jual $150 → pnl 50 (dapat ${rata.pnl.toFixed(2)})`);
  const belakangan = pnlFifo([t("A", "jual", m(0), null, 900), t("A", "beli", m(5), null, 100), t("A", "jual", m(9), null, 130)]);
  harap(dekat(belakangan.pnl, 30), `jual sebelum beli pertama tidak dihitung sebagai untung (dapat ${belakangan.pnl.toFixed(2)})`);
  const r = ringkasWallet("solana", "Sol1", [t("A", "beli", m(0), null, 100), t("A", "jual", m(5), null, 150)]);
  harap(r.perkiraan, "wallet dengan qty null ditandai perkiraan=true");
}

console.log("\n── 5b. aset quote & guard perkiraan (cacat yang tertangkap papan percobaan 17 Sep) ──");
{
  const usdc = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
  const p = pnlFifo([t(usdc, "beli", m(0), null, 500), t(usdc, "jual", m(5), null, 3700)]);
  harap(p.nToken === 0 && dekat(p.pnl, 0), "USDC dibuang dari semesta token — tukar stablecoin bukan trade untung");
  harap(ASET_QUOTE.has("so11111111111111111111111111111111111111112"), "wSOL ada di daftar aset quote");
  // jual LEBIH BANYAK daripada beli, nilai 15× → tidak bisa dibedakan dari menjual kantong tak teramati
  const meragukan = pnlFifo([t("A", "beli", m(0), null, 100), t("A", "jual", m(5), null, 700), t("A", "jual", m(9), null, 800)]);
  harap(meragukan.nToken === 0, "jual 15× lewat jual yang lebih banyak dari belinya → dibuang sebagai tidak terverifikasi");
  // 3× dengan pola yang sama TETAP dihitung — guard hanya menyasar yang mustahil dipisahkan
  const wajar = pnlFifo([t("A", "beli", m(0), null, 100), t("A", "jual", m(5), null, 150), t("A", "jual", m(9), null, 150)]);
  harap(dekat(wajar.pnl, 200) && wajar.nToken === 1, `kemenangan 3× tetap dihitung (dapat ${wajar.pnl.toFixed(0)})`);
  // mode unit TIDAK terkena guard: di sana jumlah token diketahui, jadi 15× memang 15×
  const unit = pnlFifo([t("A", "beli", m(0), 100, 100), t("A", "jual", m(5), 50, 750), t("A", "jual", m(9), 50, 750)]);
  harap(dekat(unit.pnl, 1400), `mode unit: 15× nyata tetap dihitung penuh (dapat ${unit.pnl.toFixed(0)})`);
}

console.log("\n── 6. saringan bot ──");
{
  const cepat: TradeWp[] = [];
  for (let i = 0; i < 30; i++) cepat.push(t(`T${i}`, "beli", T + i * 1000, 1, 100));
  harap(deteksiBot(cepat), "30 tx dalam 30 detik → bot");
  const pelan: TradeWp[] = [];
  for (let i = 0; i < 30; i++) pelan.push(t(`T${i}`, "beli", T + i * 10 * 60e3, 1, 100));
  harap(!deteksiBot(pelan), "30 tx tersebar 10 menit sekali → bukan bot");
  harap(deteksiBot([t("A", "beli", T, 1, 100), t("A", "jual", T + 5000, 1, 110)]), "beli→jual token sama dalam 5 dtk → bot");
  harap(!deteksiBot([t("A", "beli", T, 1, 100), t("A", "jual", T + 60e3, 1, 110)]), "beli→jual 60 dtk → bukan bot");
  harap(deteksiBot(cepat, { ...SARING_BAKU, botMaksTxPer5m: 100 }) === false, "ambang bot bisa dilonggarkan lewat parameter (bukan angka mati di kode)");
}

console.log("\n── 7. saringan sniper ──");
{
  harap(deteksiSniper([t("A", "beli", T, 1, 100, { blok: 500, lahirBlok: 500 })]), "beli PADA blok lahir pool → sniper");
  harap(!deteksiSniper([t("A", "beli", T, 1, 100, { blok: 520, lahirBlok: 500 })]), "beli 20 blok sesudah lahir → bukan sniper");
  harap(deteksiSniper([t("A", "beli", T, 1, 100, { lahirTs: T })]), "chain tanpa blok: beli pada ms lahir pool → sniper");
  harap(!deteksiSniper([t("A", "jual", T, 1, 100, { blok: 500, lahirBlok: 500 })]), "JUAL di blok lahir bukan sniper (yang dilarang adalah membeli)");
}

console.log("\n── 8. saringan sisanya ──");
{
  // wallet sehat: 4 token untung, 1 rugi, 5 hari, ukuran $200
  const sehat: TradeWp[] = [];
  for (let i = 0; i < 5; i++) {
    const untung = i < 4;
    sehat.push(t(`T${i}`, "beli", hari(i), 100, 200));
    sehat.push(t(`T${i}`, "jual", hari(i) + 60e3, 100, untung ? 260 : 150));
  }
  const r = ringkasWallet("robinhood", "0xsehat", sehat);
  harap(r.alasanTolak === null, `wallet sehat lolos (alasan: ${r.alasanTolak})`);
  harap(r.nTutup === 5 && r.nTokenUntung === 4, `n=5 tutup, 4 token untung (dapat ${r.nTutup}/${r.nTokenUntung})`);
  // 18 Sep 2026 (Astra): tape dengan qty → seluruh posisi rata TERVERIFIKASI, dan ambang memakai angka INI.
  harap(r.nTutupVerifikasi === 5 && r.nTutupPerkiraan === 0, `5 posisi tertutup TERVERIFIKASI (dapat ${r.nTutupVerifikasi} verifikasi / ${r.nTutupPerkiraan} perkiraan)`);

  // Tape TANPA jumlah token (wb_tape Solana): posisi rata hanya PROKSI → tidak boleh melewati minTradeTutup.
  const tanpaQty = sehat.map((x) => ({ ...x, qty: null }));
  const perkiraan = ringkasWallet("solana", "SoLperkiraan", tanpaQty);
  harap(perkiraan.nTutupVerifikasi === 0 && perkiraan.nTutupPerkiraan === 5,
    `qty null → 0 verifikasi / 5 perkiraan (dapat ${perkiraan.nTutupVerifikasi}/${perkiraan.nTutupPerkiraan})`);
  harap(perkiraan.alasanTolak !== null && /TERVERIFIKASI/.test(perkiraan.alasanTolak),
    `wallet mode perkiraan DITOLAK papan menang meski nTutup 5 (dapat: ${perkiraan.alasanTolak})`);
  harap(alasanTolakRoi(perkiraan) !== null && /TERVERIFIKASI/.test(alasanTolakRoi(perkiraan)!),
    `wallet mode perkiraan DITOLAK papan ROI juga (dapat: ${alasanTolakRoi(perkiraan)})`);
  harap(perkiraan.biayaTerbuka === null, "mode perkiraan → biaya posisi terbuka null (TAK TERUKUR), bukan 0");
  harap(dekat(r.menangPct, 80), `menang 80 % (dapat ${r.menangPct.toFixed(0)})`);
  harap(r.nHariAktif === 5, `hari aktif 5 (dapat ${r.nHariAktif})`);
  harap(dekat(r.ukuranMedian ?? 0, 200), `ukuran median $200 (dapat ${r.ukuranMedian})`);

  const debu = ringkasWallet("robinhood", "0xdebu", sehat.map((x) => ({ ...x, usd: x.usd / 100 })));
  harap(debu.alasanTolak !== null && /ukuran median/.test(debu.alasanTolak), `ukuran median $2 ditolak (dapat: ${debu.alasanTolak})`);
  const paus = ringkasWallet("robinhood", "0xpaus", sehat.map((x) => ({ ...x, usd: x.usd * 100 })));
  harap(paus.alasanTolak !== null && /ukuran median/.test(paus.alasanTolak), `ukuran median $20.000 ditolak — di luar kapasitas rekening $40 (dapat: ${paus.alasanTolak})`);
  const sehari = ringkasWallet("robinhood", "0xsehari", sehat.map((x) => ({ ...x, ts: T + (x.ts % 60e3) })));
  harap(sehari.alasanTolak !== null, `seluruh trade dalam satu hari ditolak (dapat: ${sehari.alasanTolak})`);
  const infra = ringkasWallet("robinhood", "0xrouter", sehat, { infra: true });
  harap(infra.alasanTolak === "infrastruktur (router/pool/kontrak), bukan trader", "alamat infrastruktur ditolak lebih dulu dari saringan lain");
}

console.log("\n── 9. peringkat: per dolar × konsistensi, bukan PnL absolut ──");
{
  // besar: modal $100.000 untung $2.000 (2 %/$) atas 3 token; kecil: modal $1.000 untung $300 (30 %/$) atas 3 token
  const besar = skorWp(2_000, 100_000, 3);
  const kecil = skorWp(300, 1_000, 3);
  harap(kecil > besar, `wallet kecil efisien menang atas wallet besar (kecil ${kecil.toFixed(3)} > besar ${besar.toFixed(3)})`);
  harap(skorWp(300, 1_000, 6) > skorWp(300, 1_000, 3), "per dolar sama → yang lebih konsisten (lebih banyak token untung) di atas");
  harap(dekat(skorWp(300, 1_000, 20), skorWp(300, 1_000, 10)), "faktor konsistensi dibatasi di 10 token (bukan hitungan aktivitas)");
  harap(skorWp(100, 0, 5) === 0, "modal 0 → skor 0, bukan Infinity");
}

console.log("\n── 10. papan, kohort & kontrol sepadan ──");
{
  const buat = (nama: string, nTutup: number, ukuran: number, tanpaTerbaik: number, modal: number): RingkasWallet => ({
    chain: "robinhood", wallet: nama, perToken: [], pnl: tanpaTerbaik, modal, nTutup, nRealisasi: nTutup, nToken: nTutup,
    nTutupVerifikasi: nTutup, nTutupPerkiraan: 0,
    nTokenUntung: Math.max(1, nTutup - 1), nTokenRiwayatTidakLengkap: 0, biayaTerbuka: 0, cakupanBiaya: 1,
    tanpaTerbaik, nHariAktif: 4, menangPct: 70,
    perDolar: modal > 0 ? tanpaTerbaik / modal : 0, ukuranMedian: ukuran,
    skor: skorWp(tanpaTerbaik, modal, Math.max(1, nTutup - 1)), bot: false, kelas: "unknown", keyakinanKelas: 0,
    alasanKelas: "sintetis", infra: false, sniper: false, perkiraan: false, alasanTolak: null,
  });
  const semua: RingkasWallet[] = [];
  for (let i = 0; i < 40; i++) semua.push(buat(`w${i}`, 5 + (i % 7), 100 + i * 10, 500 - i * 10, 1000));
  semua.push({ ...buat("wbot", 9, 200, 900, 1000), alasanTolak: "bot (> 25 tx/5 mnt atau balik < 10 dtk)" });
  const { lolos, ditolak } = susunPapan(semua);
  harap(ditolak.length === 1 && ditolak[0]!.wallet === "wbot", "wallet ditolak tidak masuk papan tetapi TETAP dikembalikan (penyebut tidak hilang)");
  harap(lolos[0]!.skor >= lolos[1]!.skor, "papan urut skor menurun");

  const kohort = lolos.slice(0, 20);
  const kontrol = kontrolSepadan(lolos, kohort, "robinhood|2026-09-17");
  harap(kontrol.length === 20, `kontrol 20 wallet (dapat ${kontrol.length})`);
  harap(kontrol.every((k) => !kohort.some((x) => x.wallet === k.wallet)), "kontrol TIDAK beririsan dengan kohort");
  const jarak = kohort.map((k, i) => Math.abs((kontrol[i]!.ukuranMedian ?? 0) - (k.ukuranMedian ?? 0)));
  const jarakAcak = kohort.map((k) => Math.abs((lolos[lolos.length - 1]!.ukuranMedian ?? 0) - (k.ukuranMedian ?? 0)));
  harap((median(jarak) ?? 0) <= (median(jarakAcak) ?? 0), "kontrol dipadankan ukurannya, bukan sekadar wallet acak mana pun");
  const ulang = kontrolSepadan(lolos, kohort, "robinhood|2026-09-17");
  harap(ulang.map((k) => k.wallet).join(",") === kontrol.map((k) => k.wallet).join(","), "kontrol deterministik: seed sama → kontrol sama (bisa diulang)");
  // Catatan sengaja: kesepadanan MENDOMINASI seed — seed hanya memutus SERI. Jadi papan yang sama pada hari
  // berbeda boleh menghasilkan kontrol yang sama; yang dijamin adalah kontrol tidak dipilih untuk terlihat
  // buruk. Yang diuji di sini: kontrol tetap sepadan dan tetap di luar kohort walau seed berganti.
  const beda = kontrolSepadan(lolos, kohort, "robinhood|2026-09-18");
  harap(beda.length === 20 && beda.every((k) => !kohort.some((x) => x.wallet === k.wallet)), "seed lain tetap menghasilkan 20 kontrol di luar kohort (kesepadanan mendominasi seed)");
}

console.log("\n── 11. spearman (stabilitas papan D→D+1) ──");
{
  const a = new Map([["w1", 5], ["w2", 4], ["w3", 3], ["w4", 2], ["w5", 1]]);
  harap(dekat(spearman(a, a) ?? 0, 1, 1e-9), "papan identik → ρ = 1");
  const balik = new Map([["w1", 1], ["w2", 2], ["w3", 3], ["w4", 4], ["w5", 5]]);
  harap(dekat(spearman(a, balik) ?? 0, -1, 1e-9), "papan terbalik → ρ = −1");
  harap(spearman(a, new Map([["zz", 1]])) === null, "< 3 wallet beririsan → null, bukan angka palsu");
}

console.log("\n── 12. rng deterministik ──");
{
  const r1 = rngSeed("x"), r2 = rngSeed("x"), r3 = rngSeed("y");
  const a = [r1(), r1(), r1()], b = [r2(), r2(), r2()], c = [r3(), r3(), r3()];
  harap(a.join(",") === b.join(","), "seed sama → deret sama");
  harap(a.join(",") !== c.join(","), "seed beda → deret beda");
  harap(a.every((v) => v >= 0 && v < 1), "nilai di [0,1)");
}

// ═══════════════════════════════════════════════════════════════════════════════════════════════════════════
// 13. PAPAN ROI — lengan pembanding WR (PY-WALLET-ROI-2, docs/riset/RANCANGAN-WP-ROI.md)
//
// Inti eksperimen: wallet EKOR-GEMUK (menang 20 %, satu token membawa seluruh untung) harus LOLOS papan ROI
// dan TETAP DITOLAK papan menang. Kalau uji ini hijau di kedua sisi, kedua papan memilih wallet yang sama dan
// eksperimennya tidak menjawab apa pun.
// ═══════════════════════════════════════════════════════════════════════════════════════════════════════════

/** Wallet ekor-gemuk: 5 token, 1 menang besar, 4 kalah kecil, 4 hari aktif, ukuran median $100. */
function ekorGemuk(opsi: { cepat?: boolean; sniper?: boolean } = {}): TradeWp[] {
  const out: TradeWp[] = [];
  const tokens: Array<[string, number, number]> = [
    ["HOKI", 0, 1100], ["L1", 1, 60], ["L2", 2, 60], ["L3", 3, 60], ["L4", 3, 60],
  ];
  tokens.forEach(([tok, d, hasil], i) => {
    const beliTs = hari(d) + i * 3600e3;
    // `cepat`: jual 5 detik sesudah beli → balik < 10 dtk (deteksiBot + klasifikasiWallet "bot").
    const jualTs = opsi.cepat ? beliTs + 5_000 : beliTs + 3600e3;
    const extra = opsi.sniper && tok === "HOKI" ? { blok: 100, lahirBlok: 100 } : {};
    out.push(t(tok, "beli", beliTs, 100, 100, extra));
    out.push(t(tok, "jual", jualTs, 100, hasil));
  });
  return out;
}

console.log("\n── 13a. saringan ROI = SARING_BAKU dengan TEPAT dua pelonggaran ──");
{
  const s = saringRoi();
  harap(s.minMenangPct === 0 && s.minTokenUntung === 0, `lantai menang & token untung dinolkan (dapat ${s.minMenangPct}/${s.minTokenUntung})`);
  const beda = (Object.keys(s) as Array<keyof typeof s>).filter((k) => s[k] !== SARING_BAKU[k]);
  harap(beda.length === 2, `TIDAK ADA ambang lain yang ikut berubah (yang berbeda: ${beda.join(", ")})`);
}

console.log("\n── 13b. wallet menang 20 % tetapi ROI tinggi: LOLOS papan ROI, DITOLAK papan menang ──");
{
  const r = ringkasWallet("robinhood", "wEkor", ekorGemuk());
  const roi = nilaiRoi(r, saringRoi());
  harap(dekat(r.menangPct, 20), `menang 20 % (dapat ${r.menangPct.toFixed(0)} %)`);
  harap(dekat(r.pnl, 840) && dekat(r.modal, 500), `pnl 840 atas modal 500 (dapat ${r.pnl.toFixed(0)}/${r.modal.toFixed(0)})`);
  harap(r.nTutup === 5 && r.nHariAktif === 4, `5 posisi tertutup, 4 hari aktif (dapat ${r.nTutup}/${r.nHariAktif})`);
  harap(r.alasanTolak !== null, `papan MENANG menolak: ${r.alasanTolak}`);
  harap(roi.alasanTolakRoi === null, `papan ROI MENERIMA wallet ini (dapat: ${roi.alasanTolakRoi})`);
  harap(dekat(roi.roiPerDolar, 1.68), `ROI per dolar 1,68 (dapat ${roi.roiPerDolar.toFixed(3)})`);
  harap(dekat(roi.skorRoi, 1.68 * Math.sqrt(5)), `skor = ROI/$ × √token unik (dapat ${roi.skorRoi.toFixed(3)})`);
  // tanpa-terbaik NEGATIF justru wallet seperti inilah yang dibuang papan lama — itu yang sedang diuji.
  harap(roi.tanpaTerbaik < 0, `tanpa-terbaik ${roi.tanpaTerbaik.toFixed(0)} < 0: papan lama memang membuang wallet ekor-gemuk`);
}

console.log("\n── 13c. bot / infrastruktur / sniper TETAP dibuang di papan ROI ──");
{
  const bot = nilaiRoi(ringkasWallet("robinhood", "wBot", ekorGemuk({ cepat: true })), saringRoi());
  harap(bot.alasanTolakRoi !== null && bot.alasanTolakRoi.startsWith("bot"), `bot ditolak: ${bot.alasanTolakRoi}`);
  harap(bot.kelas === "bot" && bot.keyakinanKelas > 0, `kelas+keyakinan dipakai, bukan bendera biner (dapat ${bot.kelas}/${bot.keyakinanKelas})`);
  const infra = nilaiRoi(ringkasWallet("robinhood", "wInfra", ekorGemuk(), { infra: true }), saringRoi());
  harap(infra.alasanTolakRoi !== null && infra.alasanTolakRoi.startsWith("infrastruktur"), `infra ditolak: ${infra.alasanTolakRoi}`);
  const sniper = nilaiRoi(ringkasWallet("robinhood", "wSniper", ekorGemuk({ sniper: true })), saringRoi());
  harap(sniper.alasanTolakRoi !== null && sniper.alasanTolakRoi.includes("sniper"), `sniper blok-lahir ditolak: ${sniper.alasanTolakRoi}`);
  // Sedikit trade / hari aktif tetap ditolak — pelonggaran HANYA pada win rate.
  const tipis = nilaiRoi(ringkasWallet("robinhood", "wTipis", [
    t("A", "beli", m(0), 100, 100), t("A", "jual", m(60), 100, 900),
  ]), saringRoi());
  harap(tipis.alasanTolakRoi !== null && tipis.alasanTolakRoi.startsWith("posisi tertutup"), `1 posisi tutup tetap ditolak: ${tipis.alasanTolakRoi}`);
}

console.log("\n── 13d. lantai yang tersisa BUKAN win rate: ROI bersih ≤ 0 ditolak ──");
{
  const rugi: TradeWp[] = [];
  ["A", "B", "C", "D", "E"].forEach((tok, i) => {
    const ts = hari(i % 4) + i * 3600e3;
    rugi.push(t(tok, "beli", ts, 100, 100), t(tok, "jual", ts + 3600e3, 100, 70));
  });
  const r = nilaiRoi(ringkasWallet("robinhood", "wRugi", rugi), saringRoi());
  harap(r.alasanTolakRoi !== null && r.alasanTolakRoi.includes("ROI"), `wallet rugi bersih ditolak: ${r.alasanTolakRoi}`);
  harap(r.alasanTolakRoi !== null && r.alasanTolakRoi.includes("BUKAN lantai win rate"), "alasannya menyatakan eksplisit bahwa ini bukan lantai win rate");
  // Menang 0 % TIDAK PERNAH menjadi alasan tolak di papan ROI.
  harap(!(r.alasanTolakRoi ?? "").includes("menang"), "kata 'menang' tidak muncul sebagai alasan tolak papan ROI");
  harap(alasanTolakRoi({ ...r, pnl: 1, modal: 1 }) === null, "wallet yang sama dengan ROI positif langsung lolos (yang mengikat hanya ROI)");
}

console.log("\n── 13e. dua papan TIDAK saling menimpa ──");
{
  // Tiga wallet: ekor-gemuk (ROI saja), konsisten (kedua papan), rugi (tidak keduanya).
  const konsisten: TradeWp[] = [];
  ["K1", "K2", "K3", "K4", "K5"].forEach((tok, i) => {
    const ts = hari(i % 4) + i * 3600e3;
    konsisten.push(t(tok, "beli", ts, 100, 100), t(tok, "jual", ts + 3600e3, 100, 130));
  });
  const rugi: TradeWp[] = [];
  ["R1", "R2", "R3", "R4", "R5"].forEach((tok, i) => {
    const ts = hari(i % 4) + i * 3600e3;
    rugi.push(t(tok, "beli", ts, 100, 100), t(tok, "jual", ts + 3600e3, 100, 70));
  });
  const semua = [
    nilaiRoi(ringkasWallet("robinhood", "wEkor", ekorGemuk()), saringRoi()),
    nilaiRoi(ringkasWallet("robinhood", "wKonsisten", konsisten), saringRoi()),
    nilaiRoi(ringkasWallet("robinhood", "wRugi", rugi), saringRoi()),
  ];
  const papanMenang = susunPapan(semua);
  const papanRoi = susunPapanRoi(semua);
  harap(papanMenang.lolos.map((r) => r.wallet).join(",") === "wKonsisten", `papan menang hanya meloloskan wallet konsisten (dapat ${papanMenang.lolos.map((r) => r.wallet).join(",") || "-"})`);
  harap(papanRoi.lolos.length === 2 && papanRoi.lolos[0]!.wallet === "wEkor", `papan ROI meloloskan 2 wallet, ekor-gemuk di puncak (dapat ${papanRoi.lolos.map((r) => r.wallet).join(",")})`);
  // Metrik KEDUA papan hidup berdampingan pada objek yang sama — inilah yang disimpan satu baris di wallet_profit.
  const ekor = semua[0]!;
  harap(ekor.alasanTolak !== null && ekor.alasanTolakRoi === null, "satu wallet memuat vonis KEDUA papan sekaligus, tidak saling menimpa");
  harap(ekor.skor !== ekor.skorRoi, `skor papan menang (${ekor.skor.toFixed(3)}) ≠ skor papan ROI (${ekor.skorRoi.toFixed(3)})`);
  harap(dekat(skorWp(ekor.tanpaTerbaik, ekor.modal, ekor.nTokenUntung), ekor.skor), "skor papan menang wallet ekor-gemuk TIDAK berubah karena papan ROI ditambahkan");
  harap(dekat(skorRoi(0, 0, 5), 0), "modal 0 → skor ROI 0, bukan NaN/Infinity");
}

console.log("\n── 13f. lead-time (median menit beli → puncak 24 j) ──");
{
  const M = 60e3;
  const a = leadTimeMedian([
    { beliTs: 0, puncakTs: 10 * M },
    { beliTs: 0, puncakTs: 20 * M },
    { beliTs: 0, puncakTs: 60 * M },
  ]);
  harap(a.menit !== null && dekat(a.menit, 20) && a.n === 3, `median 20 mnt atas 3 token (dapat ${a.menit}/${a.n})`);
  const b = leadTimeMedian([
    { beliTs: 0, puncakTs: null },              // token tanpa data harga
    { beliTs: 100 * M, puncakTs: 50 * M },      // puncak SEBELUM beli → data tidak konsisten
    { beliTs: 0, puncakTs: 0 },                 // puncak tepat saat beli → bukan lead-time
    { beliTs: 0, puncakTs: 30 * M },
  ]);
  harap(b.menit !== null && dekat(b.menit, 30) && b.n === 1, `pasangan tak sahih DIBUANG, bukan dihitung nol (dapat ${b.menit}/${b.n})`);
  harap(leadTimeMedian([]).menit === null && leadTimeMedian([{ beliTs: 0, puncakTs: null }]).menit === null,
    "tanpa pasangan sahih → null (tak terukur), bukan 0 (mengejar pucuk)");
  // Arah tafsir dikunci di sini supaya tidak terbalik belakangan.
  const awal = leadTimeMedian([{ beliTs: 0, puncakTs: 120 * M }]);
  const telat = leadTimeMedian([{ beliTs: 0, puncakTs: 2 * M }]);
  harap((awal.menit ?? 0) > (telat.menit ?? 0), "lead-time BESAR = masuk awal, KECIL = mengejar pucuk");
}

console.log(`\n${gagal === 0 ? "SEMUA UJI LULUS" : `${gagal} UJI GAGAL`}`);
process.exit(gagal === 0 ? 0 : 1);
