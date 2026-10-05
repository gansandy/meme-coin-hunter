// UJI LOG KARTU TELEGRAM (3 Okt 2026) — npx tsx src2/alat/uji-kartu-log.ts
//
// TANPA jaringan, TANPA DB produksi: SQLite in-memory + migrasi asli (termasuk 167_kartu_log). Yang dijaga:
//   • uraiKartu: jenis dari awalan kartu (conviction / update / top tier / early / call KOL / narasi), aksi (beli, tambah,
//     jual_sebagian, keluar, ambigu, info — "jual sebagian ≠ keluar"), CA dari tautan GMGN / <code> / pola (EVM huruf kecil), chain,
//     simbol, MC, pemicu, sumber_url, teks tanpa HTML ≤ 2000.
//   • events.notifyPipa / notifySinyal: kartu dikirim ke handler APA ADANYA lalu dicatat; handler yang melempar & tabel rusak tidak
//     menggagalkan kirim.
//   • pangkas > 14 hari; daftarKartu (filter jenis/chain/ca/jam/limit, indeks dipakai); GET /api/v2/kartu (bentuk & 400).
import Database from "better-sqlite3";
import { loadConfig, getConfig } from "../config.js";
import { _pakaiDbUntukUji, jalankanMigrasiKe } from "../db/database.js";
import { aksiDari, catatKartu, daftarKartu, jenisDari, mcDariTeks, uraiKartu, _resetKartuLogUntukUji, RETENSI_KARTU_MS, TEKS_MAKS } from "../belajar/kartuLog.js";
import { notifyPipa, notifySinyal, onNotifyPipa, onNotifySinyal } from "../events.js";

let gagal = 0, lulus = 0;
const ok = (nama: string, syarat: boolean, detail: unknown = ""): void => {
  if (syarat) { lulus++; console.log(`  ✓ ${nama}`); } else { gagal++; console.log(`  ✗ ${nama}${detail !== "" ? ` — ${typeof detail === "string" ? detail : JSON.stringify(detail)}` : ""}`); }
};

loadConfig();
const d = new Database(":memory:");
jalankanMigrasiKe(d);
_pakaiDbUntukUji(d);
_resetKartuLogUntukUji();

// relatif ke jam sungguhan: rute /api/v2/kartu memakai Date.now() untuk jendela jam (dulu tanggal tetap 3 Okt → uji gagal sesudah ±46 jam)
const NOW = Math.floor((Date.now() - 2 * 3_600_000) / 3_600_000) * 3_600_000;
const SOL = "7GCihgDB8fe6KNjn2MYtkzZcRjQy3t9GHdC8uHYmW2hr";
const EVM = "0xAbCdEf0123456789aBcDeF0123456789AbCdEf01";

console.log("\n1. URAI KARTU (murni)");
{
  const conv = [
    `💎 <b>CONVICTION · $KUCING</b> · 3 pembeli bagus/24 j · SOLANA · MC 76k · umur 42 mnt · skor 71`,
    `🟢 pemicu: <b>fibs</b> beli $2,400 @MC 60k`,
    `✅ lolos saringan · bot/degen 40%`,
    `<code>${SOL}</code>`,
    `GMGN: https://gmgn.ai/sol/token/${SOL}`,
  ].join("\n");
  const b = uraiKartu("conviction", conv, {}, NOW);
  ok("conviction: jenis conviction, aksi beli, chain solana dari tautan GMGN, CA, simbol, MC 76k, pemicu", b.jenis === "conviction" && b.aksi === "beli" && b.chain === "solana" && b.ca === SOL && b.simbol === "KUCING" && b.mc === 76_000 && b.pemicu === "fibs beli $2,400 @MC 60k", b);
  // 5 Okt 2026: tautan GMGN ber-referral boss (…/token/0xalpha_<CA>) tanpa baris <code> → chain & CA tetap terbaca
  const ref = uraiKartu("conviction", [`💎 <b>CONVICTION · $REF</b> · SOLANA`, `GMGN: https://gmgn.ai/sol/token/0xalpha_${SOL}`].join("\n"), {}, NOW);
  const refEvm = uraiKartu("topTier", [`🏆 <b>TOP TIER · $REFB</b> · BSC`, `https://gmgn.ai/bsc/token/0xalpha_${EVM}`].join("\n"), {}, NOW);
  ok("tautan GMGN referral 0xalpha_: CA tanpa awalan, chain dari slug (Solana & EVM)", ref.ca === SOL && ref.chain === "solana" && refEvm.chain === "bsc" && refEvm.ca?.toLowerCase() === EVM.toLowerCase(), { ref: [ref.chain, ref.ca], evm: [refEvm.chain, refEvm.ca] });
  ok("teks tanpa HTML; judul = baris pertama; ringkas = 3 baris berikut", !/<\/?(b|code)>/.test(b.teks) && b.judul!.startsWith("💎 CONVICTION · $KUCING") && /pemicu/.test(b.ringkas ?? ""), b);

  const upd = (baris: string[]) => uraiKartu("conviction", [`🔔 <b>UPDATE CONVICTION · $KUCING</b> · SOLANA · MC 120k`, ...baris, `<code>${SOL}</code>`].join("\n"), {}, NOW);
  ok("UPDATE: '➕ … tambah posisi (beli ke-2)' → conviction_update / tambah", (() => { const x = upd([`➕ <b>fibs</b> tambah posisi (beli ke-2) $1,000 · MC 110k`]); return x.jenis === "conviction_update" && x.aksi === "tambah"; })());
  ok("UPDATE: '➕ … BARU masuk' → beli", upd([`➕ <b>bob</b> BARU masuk $500 · MC 100k`]).aksi === "beli");
  ok("UPDATE: '🔴 … JUAL · jual 40% bag · sisa ±60%' → jual_sebagian (bukan keluar)", upd([`🔴 <b>fibs</b> JUAL $800 · jual 40% bag · sisa ±60% · di 2.1×`]).aksi === "jual_sebagian");
  ok("UPDATE: 'HABIS (jual semua)' → keluar", upd([`🔴 <b>fibs</b> JUAL $2,000 · <b>HABIS (jual semua)</b> · MC 150k`]).aksi === "keluar");
  ok("UPDATE: JUAL 'porsi bag tidak diketahui' → ambigu", upd([`🔴 <b>fibs</b> JUAL $800 · porsi bag tidak diketahui`]).aksi === "ambigu");
  ok("UPDATE: beli & jual dalam satu kartu → ambigu", upd([`➕ <b>bob</b> BARU masuk $500`, `🔴 <b>fibs</b> JUAL $800 · <b>HABIS (jual semua)</b>`]).aksi === "ambigu");
  ok("UPDATE TRADER → top_tier_update", upd([]).jenis === "conviction_update" && uraiKartu("topTier", `🔔 <b>UPDATE TRADER · $X</b> · BSC\n➕ a tambah posisi`, {}, NOW).jenis === "top_tier_update");

  const tt = uraiKartu("topTier", `🏆 <b>TOP TIER · $ANJING</b> · BSC · MC 1.20M\n🟢 <b>wallet A</b> beli\n<code>${EVM}</code>`, {}, NOW);
  ok("top tier: jenis top_tier, aksi beli, chain bsc dari judul, CA EVM huruf kecil, MC 1,2 jt", tt.jenis === "top_tier" && tt.aksi === "beli" && tt.chain === "bsc" && tt.ca === EVM.toLowerCase() && tt.mc === 1_200_000, tt);
  const tr = uraiKartu("topTier", `🏆 <b>TRADER · $ANJING</b> · 1 trader bagus · ROBINHOOD · MC 40k\n${EVM}`, {}, NOW);
  ok("kartu '🏆 TRADER ·' (topik topTier) → top_tier, chain robinhood, CA dari pola EVM", tr.jenis === "top_tier" && tr.chain === "robinhood" && tr.ca === EVM.toLowerCase(), tr);
  const ea = uraiKartu("early", `⚡ <b>EARLY · $BEBEK</b> · SOLANA · MC 30k\n🟢 pemicu: <b>3 KOL</b>\n${SOL}`, {}, NOW);
  ok("early: jenis early, aksi beli, CA Solana dari pola, pemicu", ea.jenis === "early" && ea.aksi === "beli" && ea.ca === SOL && ea.pemicu === "3 KOL", ea);
  const tp = uraiKartu("conviction", `🔴 <b>TP/KELUAR @kolA</b> · $BEBEK (solana) · MC kini $45K\n"TP 50% di 3x"`, {}, NOW);
  ok("kartu KOL 'TP/KELUAR' tanpa porsi pasti → call_kol / ambigu (jual sebagian ≠ keluar)", tp.jenis === "call_kol" && tp.aksi === "ambigu" && tp.mc === 45_000, tp);
  const cm = uraiKartu("conviction", `🟢 <b>CALL MASUK @kolA</b> · CALL $BEBEK`, {}, NOW);
  ok("kartu KOL 'CALL MASUK' → call_kol / beli", cm.jenis === "call_kol" && cm.aksi === "beli", cm);
  const nm = uraiKartu("conviction", `🌋 <b>NARASI MELEDAK</b>: $SUPER\n⚡ pemicu: @elonmusk · x.com/elonmusk/status/1888888888888888888 · klaster 9 token baru/jam`, {}, NOW);
  ok("narasi meledak: jenis narasi, aksi info, sumber_url https://x.com/…/status/…, pemicu", nm.jenis === "narasi" && nm.aksi === "info" && nm.sumber_url === "https://x.com/elonmusk/status/1888888888888888888" && /elonmusk/.test(nm.pemicu ?? ""), nm);
  const xm = uraiKartu("conviction", `💸 <b>X MONEY · $FEE</b> · SOLANA · MC $12K`, {}, NOW);
  ok("X MONEY → x_money / info", xm.jenis === "x_money" && xm.aksi === "info" && xm.mc === 12_000, xm);
  const fr = uraiKartu("forensik", `Laporan riset np: token baru`, {}, NOW);
  ok("tanpa awalan dikenal → jenis dari topik (forensik), aksi info, tanpa CA", fr.jenis === "forensik" && fr.aksi === "info" && fr.ca === null, fr);
  const meta = uraiKartu("early", `teks bebas tanpa apa pun`, { jenis: "uji", aksi: "keluar", ca: EVM, chain: "base", simbol: "M", mc: 5, pemicu: "p", sumberUrl: "https://contoh" }, NOW);
  ok("meta pemanggil mengalahkan urai (CA tetap dinormalkan)", meta.jenis === "uji" && meta.aksi === "keluar" && meta.ca === EVM.toLowerCase() && meta.chain === "base" && meta.mc === 5 && meta.sumber_url === "https://contoh");
  const panjang = uraiKartu("early", "x".repeat(5000), {}, NOW);
  ok(`teks dipotong ≤ ${TEKS_MAKS}`, panjang.teks.length === TEKS_MAKS);
  const tx = uraiKartu("early", `⚡ EARLY · $Q\ntx 5VfYj8bLqh1wFQ2s9yZJ3kPpN7cRtD4mXa6eHu1oBvGzWnKqLs8TfR2dYc9AjE3MwPxUiN7hSgV5bCkZtQ1r9Ex`, {}, NOW);
  ok("hash tx Solana (88 huruf) bukan CA", tx.ca === null, tx.ca);
  ok("mcDariTeks: 76k, $1.20M, $1,2 jt, $45K, $1.5 rb, $250,000, tanpa MC → null", mcDariTeks("MC 76k") === 76_000 && mcDariTeks("MC $1.20M") === 1_200_000 && mcDariTeks("MC kini $1,2 jt") === 1_200_000 && mcDariTeks("MC $45K") === 45_000 && mcDariTeks("MC $1.5 rb") === 1_500 && mcDariTeks("MC $250,000") === 250_000 && mcDariTeks("tanpa angka") === null);
  ok("aksiDari: kartu info tanpa kata aksi → info; kartu early tanpa kata aksi → beli", aksiDari("forensik", "isi") === "info" && aksiDari("early", "isi") === "beli");
  // 3 Okt 2026 (temuan peninjau): 🧬 / 📒 di topik conviction BUKAN kartu beli; MENJUAL = jual (porsi tak diketahui → ambigu)
  const sj = uraiKartu("conviction", `🧬 <b>SUSULAN $TOKP</b> · solana · kartu 30 mnt lalu\n<i>PAPER / pantauan, bukan saran</i>\n• <b>ALPHA</b> <code>W1…x</code> MENJUAL $150 @MC $2,50 jt\n<code>${SOL}</code>`, {}, NOW);
  ok("🧬 SUSULAN berisi MENJUAL → jenis dompet_susulan, aksi ambigu (bukan conviction/beli)", sj.jenis === "dompet_susulan" && sj.aksi === "ambigu", [sj.jenis, sj.aksi]);
  const st = uraiKartu("conviction", `🧬 <b>SUSULAN $TOKP</b> · solana · kartu 30 mnt lalu\n• <b>ALPHA</b> <code>W1…x</code> MENAMBAH $150\n<code>${SOL}</code>`, {}, NOW);
  ok("🧬 SUSULAN berisi MENAMBAH → aksi tambah", st.jenis === "dompet_susulan" && st.aksi === "tambah", [st.jenis, st.aksi]);
  const da = uraiKartu("conviction", `🧬 <b>DOMPET ALPHA $KUCING</b> · solana\n<i>PAPER / pantauan, bukan saran</i>\n2 wallet bagus tak terkait membeli dalam 60 mnt:\n<code>${SOL}</code>`, {}, NOW);
  ok("🧬 DOMPET ALPHA → jenis dompet_alpha, aksi info", da.jenis === "dompet_alpha" && da.aksi === "info", [da.jenis, da.aksi]);
  const rh = uraiKartu("conviction", `📒 <b>RINGKAS HARIAN DOMPET INSIDER/ALPHA</b> · 2026-10-03 (24 jam)\nisi`, {}, NOW);
  ok("📒 RINGKAS HARIAN → jenis ringkas_harian, aksi info", rh.jenis === "ringkas_harian" && rh.aksi === "info", [rh.jenis, rh.aksi]);
  const lain = uraiKartu("conviction", `🪜 <b>RENCANA TJ $X</b>\nzona support`, {}, NOW);
  ok("judul tak dikenal di topik conviction → conviction_lain, aksi info (bukan beli)", lain.jenis === "conviction_lain" && lain.aksi === "info", [lain.jenis, lain.aksi]);
}

console.log("\n2. TITIK KIRIM (events.notifyPipa / notifySinyal)");
{
  const diterima: Array<[string, string]> = [];
  onNotifyPipa((t, p) => { diterima.push([t, p]); });
  onNotifyPipa(async () => { throw new Error("handler rusak"); }); // handler yang gagal (async, seperti bot) tidak boleh menggagalkan kirim / log
  const kartu = `🏆 <b>TOP TIER · $ANJING</b> · BSC · MC 50k\n<code>${EVM}</code>`;
  let lempar = false;
  try { notifyPipa("topTier", kartu); } catch { lempar = true; }
  ok("notifyPipa: handler menerima topik & teks APA ADANYA (HTML utuh), tidak melempar", !lempar && diterima.length === 1 && diterima[0]![0] === "topTier" && diterima[0]![1] === kartu);
  const r = d.prepare("SELECT * FROM kartu_log ORDER BY id DESC LIMIT 1").get() as Record<string, unknown> | undefined;
  ok("notifyPipa: satu baris kartu_log (jenis top_tier, aksi beli, ca huruf kecil, chain bsc, topik topTier)", !!r && r.jenis === "top_tier" && r.aksi === "beli" && r.ca === EVM.toLowerCase() && r.chain === "bsc" && r.topik === "topTier", r);
  notifyPipa("conviction", `🔔 <b>UPDATE CONVICTION · $ANJING</b> · BSC\n🔴 <b>a</b> JUAL $10 · jual 30% bag · sisa ±70%\n<code>${EVM}</code>`, { aksi: "jual_sebagian" });
  const sinyal: string[] = [];
  onNotifySinyal((p) => { sinyal.push(p); });
  notifySinyal(`📨 Cek CA dari dashboard\n\n🔎 $ANJING (bsc) 0xabcdef…`, { jenis: "cek", aksi: "info", ca: EVM, chain: "bsc" });
  ok("notifySinyal: dikirim & dicatat (jenis cek dari meta)", sinyal.length === 1 && (d.prepare("SELECT COUNT(*) n FROM kartu_log WHERE jenis = 'cek' AND topik = 'sinyal'").get() as { n: number }).n === 1);
  // tabel rusak (kolom hilang) → kirim tetap jalan, catatKartu mengembalikan null tanpa melempar
  const rusak = new Database(":memory:");
  rusak.prepare("CREATE TABLE kartu_log (id INTEGER PRIMARY KEY, pada INTEGER)").run();
  _pakaiDbUntukUji(rusak); _resetKartuLogUntukUji();
  let lempar2 = false;
  const nSebelum = diterima.length;
  try { notifyPipa("early", "⚡ EARLY · $Z"); } catch { lempar2 = true; }
  ok("gagal tulis log (kolom hilang) TIDAK menggagalkan kirim", !lempar2 && diterima.length === nSebelum + 1 && catatKartu("early", "x", {}, rusak) === null);
  const tanpaTabel = new Database(":memory:");
  ok("DB tanpa tabel kartu_log → catatKartu null, tidak melempar", catatKartu("early", "x", {}, tanpaTabel) === null);
  _pakaiDbUntukUji(d); _resetKartuLogUntukUji();
}

console.log("\n3. PANGKAS & DAFTAR");
{
  const ins = d.prepare("INSERT INTO kartu_log (pada, jenis, topik, chain, ca, aksi, teks) VALUES (?, ?, ?, ?, ?, ?, '')");
  ins.run(NOW - RETENSI_KARTU_MS - 60_000, "early", "early", "solana", SOL, "beli");          // > 14 hari → dipangkas
  ins.run(NOW - 2 * 3_600_000, "conviction", "conviction", "solana", SOL, "beli");
  ins.run(NOW - 30 * 3_600_000, "conviction", "conviction", "solana", SOL, "tambah");          // di luar 24 j
  _resetKartuLogUntukUji();
  catatKartu("early", `⚡ EARLY · $BEBEK · SOLANA\n${SOL}`, {}, d, NOW);                       // pangkas pertama jalan di sini
  ok("pangkas: baris > 14 hari terhapus, yang lain tetap", (d.prepare("SELECT COUNT(*) n FROM kartu_log WHERE pada < ?").get(NOW - RETENSI_KARTU_MS) as { n: number }).n === 0 && (d.prepare("SELECT COUNT(*) n FROM kartu_log WHERE ca = ?").get(SOL) as { n: number }).n === 3);
  const semua = daftarKartu({ ca: SOL }, d, NOW);
  ok("daftarKartu ca + jam 24 (default): 2 baris (early baru + conviction 2 j), urut terbaru", semua.kartu.length === 2 && semua.kartu[0]!.jenis === "early" && semua.perJenis.conviction === 1 && semua.perAksi.beli === 2, semua);
  ok("daftarKartu jam 48 → 3 baris; jenis=conviction → 2", daftarKartu({ ca: SOL, jam: 48 }, d, NOW).kartu.length === 3 && daftarKartu({ ca: SOL, jam: 48, jenis: "conviction" }, d, NOW).kartu.length === 2);
  // 3 Okt 2026: "terekam sejak" = baris tertua SELURUH log (tidak ikut saring ca/jam), untuk teks "nol kartu ≠ tidak ada sinyal sebelum log"
  const tertua = (d.prepare("SELECT MIN(pada) p FROM kartu_log").get() as { p: number }).p;
  ok("terekamSejak = baris tertua seluruh log (bukan tertua hasil saring)", semua.terekamSejak === tertua && tertua <= NOW - 30 * 3_600_000 && daftarKartu({ jenis: "tidak_ada" }, d, NOW).terekamSejak === tertua, { terekamSejak: semua.terekamSejak, tertua });
  const kosongDb = new Database(":memory:"); jalankanMigrasiKe(kosongDb);
  ok("log kosong → terekamSejak null", daftarKartu({}, kosongDb, NOW).terekamSejak === null);
  kosongDb.close();
  ok("daftarKartu CA EVM huruf besar dinormalkan → ketemu baris huruf kecil", daftarKartu({ ca: EVM.toUpperCase().replace("0X", "0x"), jam: 24 * 14 }, d, Date.now()).kartu.length >= 1);
  ok("daftarKartu chain=bsc & limit=1", daftarKartu({ chain: "bsc", jam: 24 * 14, limit: 1 }, d, Date.now()).kartu.length === 1);
  // 3 Okt 2026: saring server (panel Sinyal terbaru) — tidak bergantung pada 150 baris terakhir
  const insS = d.prepare("INSERT INTO kartu_log (pada, jenis, topik, chain, ca, aksi, teks) VALUES (?, ?, ?, ?, ?, ?, '')");
  insS.run(NOW - 3_600_000, "top_tier_update", "topTier", "bsc", EVM.toLowerCase(), "jual_sebagian");
  insS.run(NOW - 3_500_000, "cek", "sinyal", "bsc", EVM.toLowerCase(), "keluar");
  insS.run(NOW - 3_400_000, "topXtier", "x", "bsc", EVM.toLowerCase(), "beli");
  const sTop = daftarKartu({ saring: "top", jam: 24 }, d, NOW).kartu, sKel = daftarKartu({ saring: "keluar", jam: 24 }, d, NOW).kartu, sEarly = daftarKartu({ saring: "early", jam: 24 }, d, NOW).kartu;
  ok("saring=top → hanya jenis top_tier* (garis bawah literal, 'topXtier' tidak ikut)", sTop.length >= 1 && sTop.every((k) => k.jenis.startsWith("top_tier")), sTop.map((k) => k.jenis));
  ok("saring=keluar → aksi keluar/jual_sebagian/ambigu, tanpa kartu cek", sKel.length >= 1 && sKel.every((k) => ["keluar", "jual_sebagian", "ambigu"].includes(k.aksi) && k.jenis !== "cek"), sKel.map((k) => k.jenis + ":" + k.aksi));
  ok("saring=early → hanya early", sEarly.length >= 1 && sEarly.every((k) => k.jenis === "early"), sEarly.map((k) => k.jenis));
  // 5 Okt 2026: tab Conviction & Konfluensi; KONFLUENSI / PEMIMPIN NARASI BANGKIT dapat jenis sendiri, baris lama "sinyal" tetap tersaring
  ok("jenisDari: 🧲 KONFLUENSI → konfluensi, 🔁 PEMIMPIN NARASI BANGKIT → pemimpin_bangkit (bukan conviction_lain)",
    jenisDari("sinyal", "🧲 KONFLUENSI $AI (robinhood): 2 trader terpantau beli dalam 115 mnt") === "konfluensi" && jenisDari("conviction", "🔁 PEMIMPIN NARASI BANGKIT · $SOCKET · SOLANA") === "pemimpin_bangkit"
    && jenisDari("conviction", "💎 CONVICTION · $SIGF · 2 pembeli bagus/24 j · SOLANA") === "conviction"
    && jenisDari("topTier", "🧭 FUNDAMENTAL $dontcopy · SOLANA · MC $3,4 rb · dianalisis 05/10 04:21 WIB") === "fundamental");
  const CA_KONF = "KonfUji111111111111111111111111111111111111";
  const insJ = d.prepare("INSERT INTO kartu_log (pada, jenis, topik, chain, ca, aksi, judul, teks) VALUES (?, ?, ?, 'solana', ?, ?, ?, '')");
  insJ.run(NOW - 3_300_000, "sinyal", "sinyal", CA_KONF, "info", "🧲 KONFLUENSI $LAMA (solana): 2 trader terpantau beli");
  insJ.run(NOW - 3_200_000, "konfluensi", "sinyal", CA_KONF, "info", "🧲 KONFLUENSI ALPHA $BARU");
  insJ.run(NOW - 3_100_000, "sinyal", "sinyal", CA_KONF, "info", "👑 ELIT GLOBAL beli — @x");
  insJ.run(NOW - 3_000_000, "conviction_lain", "conviction", CA_KONF, "info", "🔁 PEMIMPIN NARASI BANGKIT · $SOCKET");
  insJ.run(NOW - 2_900_000, "conviction_update", "conviction", CA_KONF, "jual_sebagian", "🔔 UPDATE CONVICTION · $HAMSTER");
  insJ.run(NOW - 2_800_000, "fundamental", "topTier", CA_KONF, "info", "🧭 FUNDAMENTAL $BARU · SOLANA · MC $3,4 rb");
  insJ.run(NOW - 2_700_000, "top_tier_lain", "topTier", CA_KONF, "info", "🧭 FUNDAMENTAL $LAMA · SOLANA · MC $9 rb");
  const sFund = daftarKartu({ saring: "fundamental", jam: 24 }, d, NOW).kartu;
  ok("saring=fundamental → jenis fundamental + baris lama top_tier_lain berjudul FUNDAMENTAL", sFund.length === 2 && sFund.every((k) => /FUNDAMENTAL/.test(String(k.judul))), sFund.map((k) => k.judul));
  const sKonf = daftarKartu({ saring: "konfluensi", jam: 24 }, d, NOW).kartu, sConv = daftarKartu({ saring: "conviction", jam: 24 }, d, NOW).kartu;
  ok("saring=konfluensi → jenis konfluensi + baris lama 'sinyal' berjudul KONFLUENSI, tanpa ELIT GLOBAL", sKonf.length === 2 && sKonf.every((k) => /KONFLUENSI/.test(String(k.judul))), sKonf.map((k) => k.judul));
  ok("saring=conviction → conviction & conviction_update saja (pemimpin bangkit tidak ikut)", sConv.length >= 1 && sConv.every((k) => ["conviction", "conviction_update"].includes(k.jenis)), sConv.map((k) => k.jenis));
  const rencana = (sql: string, ...a: unknown[]) => (d.prepare(`EXPLAIN QUERY PLAN ${sql}`).all(...a) as Array<{ detail: string }>).map((x) => x.detail).join(" | ");
  const pCa = rencana("SELECT * FROM kartu_log WHERE pada >= ? AND ca = ? ORDER BY pada DESC LIMIT 100", 0, SOL);
  const pJenis = rencana("SELECT * FROM kartu_log WHERE pada >= ? AND jenis = ? ORDER BY pada DESC LIMIT 100", 0, "early");
  const pPada = rencana("DELETE FROM kartu_log WHERE pada < ?", 0);
  ok("indeks dipakai: (ca,pada) / (jenis,pada) / (pada) — tanpa SCAN tabel", /idx_kartu_log_ca_pada/.test(pCa) && /idx_kartu_log_jenis_pada/.test(pJenis) && /idx_kartu_log_pada/.test(pPada), { pCa, pJenis, pPada });
}

console.log("\n4. GET /api/v2/kartu");
{
  const { buatApp } = await import("../dashboard/server.js");
  const app = await buatApp();
  const dash = getConfig().dashboard;
  const auth: Record<string, string> = dash.kataSandi ? { authorization: "Basic " + Buffer.from(`${dash.pengguna ?? ""}:${dash.kataSandi}`).toString("base64") } : {};
  const r = await app.inject({ method: "GET", url: `/api/v2/kartu?ca=${SOL}&jam=48`, headers: auth });
  const j = JSON.parse(r.body) as { ok?: boolean; kartu?: Array<{ jenis: string }>; perJenis?: Record<string, number>; jam?: number; terekamSejak?: number | null };
  ok("200 dengan filter ca & jam=48 → 3 kartu, perJenis", r.statusCode === 200 && j.ok === true && j.kartu?.length === 3 && j.jam === 48 && j.perJenis?.conviction === 2, j);
  ok("respons membawa terekamSejak (angka)", typeof j.terekamSejak === "number", j.terekamSejak);
  const r2 = await app.inject({ method: "GET", url: "/api/v2/kartu?jenis=top_tier&chain=bsc", headers: auth });
  const j2 = JSON.parse(r2.body) as { kartu?: Array<{ jenis: string; chain: string }> };
  ok("jenis=top_tier&chain=bsc → hanya top tier bsc", r2.statusCode === 200 && (j2.kartu ?? []).length >= 1 && (j2.kartu ?? []).every((k) => k.jenis === "top_tier" && k.chain === "bsc"), j2);
  const s400 = await Promise.all(["chain=eth", "ca=bukan!", "aksi=terbang", "jenis=DROP%20TABLE"].map((q) => app.inject({ method: "GET", url: `/api/v2/kartu?${q}`, headers: auth })));
  ok("chain/ca/aksi/jenis tidak sah → 400", s400.every((x) => x.statusCode === 400), s400.map((x) => x.statusCode));
  const rS = await app.inject({ method: "GET", url: "/api/v2/kartu?saring=keluar&jam=48", headers: auth });
  const jS = JSON.parse(rS.body) as { kartu?: Array<{ aksi: string; jenis: string }> };
  ok("saring=keluar lewat API → 200, hanya aksi keluar", rS.statusCode === 200 && (jS.kartu ?? []).every((k) => ["keluar", "jual_sebagian", "ambigu"].includes(k.aksi) && k.jenis !== "cek"), jS);
  ok("saring tidak sah → 400", (await app.inject({ method: "GET", url: "/api/v2/kartu?saring=semuanya", headers: auth })).statusCode === 400);
  await app.close();
}

_pakaiDbUntukUji(null);
console.log(`\n${lulus} lulus, ${gagal} gagal`);
process.exit(gagal ? 1 : 0);
