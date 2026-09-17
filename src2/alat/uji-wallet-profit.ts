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
import {
  ASET_QUOTE, deteksiBot, deteksiSniper, kontrolSepadan, median, pnlFifo, ringkasWallet, rngSeed, skorWp, spearman,
  susunPapan, SARING_BAKU, type RingkasWallet, type TradeWp,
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
  harap(dekat(p.biayaTerbuka, 100) && dekat(p.perToken[0]!.unitTerbuka ?? -1, 50), `persediaan terbuka 50 unit / cost basis $100 (dapat ${p.perToken[0]!.unitTerbuka}/${p.biayaTerbuka.toFixed(2)})`);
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

console.log(`\n${gagal === 0 ? "SEMUA UJI LULUS" : `${gagal} UJI GAGAL`}`);
process.exit(gagal === 0 ? 0 : 1);
