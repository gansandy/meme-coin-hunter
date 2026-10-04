// UJI AGEN FUNDAMENTAL v2 (4 Okt 2026) — npx tsx src2/alat/uji-fundamental.ts
//
// TANPA jaringan nyata: fungsi murni belajar/fundamental.ts + antrean (SQLite in-memory) + analisaFundamental dengan fetch tiruan.
// Termasuk 11 probe adversarial Astra (astra/usulan/20261004-fundamental-offline-probes.cjs) dan fixture lintas jenis. Yang dijaga:
//   • userXDariUrl: host PERSIS x.com/twitter.com (evilx.com ditolak); komunitas/intent ditolak.
//   • urlAman/ipPrivat: loopback/privat/link-local/CGNAT/v4-mapped ditolak; http(s) saja; tanpa kredensial/port aneh.
//   • hitungHolder: digabung per pemilik (A 200+150 → 35 %); daftar kosong → null (UNKNOWN), bukan 0; incinerator & suplai berkurang terpisah.
//   • ringkasOhlcv: proksi puncak penutupan harian hari ber-volume ≥ $1k; jendela 7 hari hanya bila ≥ 14 hari.
//   • waktuDariTeks: ET lewat IANA (Okt UTC−4, 1 Mar & 20 Nov UTC−5), WIB, tanpa zona → null; waktuWib.
//   • kalimatWaktu: ≤ 45 hari, Inggris & Indonesia.
//   • bacaAi: {} ditolak; kutipan yang tidak ada di bahan dibuang; jam event dihitung kode dari teks asli; '@dev' dibuang.
//   • buatPrompt: tidak lagi memaksa "hadiah token lain → tidak"; meme tidak dipaksa punya utilitas.
//   • bagianSitus: halaman meme tanpa kata kunci tetap punya S0; tokenomics didahulukan; kode dibuang.
//   • antreFundamental: hasil kedaluwarsa boleh diantre ulang; dedup; chain di luar config ditolak.
//   • analisaFundamental (fetch tiruan): tweet gagal dilaporkan walau profil OK; situs 127.0.0.1 TIDAK pernah di-fetch.
import Database from "better-sqlite3";
import { loadConfig, getConfig } from "../config.js";
import { _pakaiDbUntukUji, jalankanMigrasiKe, kvGetJson, kvSetJson } from "../db/database.js";
import {
  analisaFundamental, antreFundamental, bacaAi, bagianSitus, buatPrompt, hitungHolder, ipPrivat, kalimatWaktu, kutipanAda, potongKataKunci, ringkasOhlcv,
  bahanLlama, catatLogFundamental, grupIpv6, terapkanKoreksi, kunciAlamatLlama, labelFundamental, raporFundamental, satuOrigin, susunBahan, susunKartuFundamental, tautanDokumen, urlAman, userXDariUrl, waktuDariTeks, waktuWib, type HasilFundamental,
} from "../belajar/fundamental.js";

let gagal = 0, lulus = 0;
const ok = (nama: string, syarat: boolean, detail: unknown = ""): void => {
  if (syarat) { lulus++; console.log(`  ✓ ${nama}`); } else { gagal++; console.log(`  ✗ ${nama}${detail !== "" ? ` — ${typeof detail === "string" ? detail : JSON.stringify(detail)}` : ""}`); }
};

loadConfig();
const d = new Database(":memory:");
jalankanMigrasiKe(d);
_pakaiDbUntukUji(d);
const NOW = Date.UTC(2026, 9, 4, 12, 0, 0);
const HARI = 86_400_000;

console.log("[1] identitas & URL");
ok("userXDariUrl: profil", userXDariUrl("https://x.com/pump_rpg") === "pump_rpg" && userXDariUrl("https://twitter.com/AzFlin?s=20") === "AzFlin");
ok("userXDariUrl: evilx.com / komunitas / intent / status ditolak", userXDariUrl("https://evilx.com/fake_project") === null && userXDariUrl("https://x.com/i/communities/123") === null
  && userXDariUrl("https://x.com/intent/follow") === null && userXDariUrl("https://x.com/a/status/1") === null && userXDariUrl(null) === null);
ok("ipPrivat: loopback/privat/link-local/CGNAT/v4-mapped/v6 lokal", ["127.0.0.1", "10.1.2.3", "172.20.0.1", "192.168.1.1", "169.254.1.1", "100.79.160.47", "0.0.0.0", "::1", "fd00::1", "fe80::1", "::ffff:127.0.0.1"].every(ipPrivat));
ok("ipPrivat: alamat publik lolos", !ipPrivat("8.8.8.8") && !ipPrivat("162.243.55.229") && !ipPrivat("2606:4700::1111"));
ok("urlAman: 127.0.0.1 / file: / kredensial / port aneh / localhost ditolak",
  !(await urlAman("http://127.0.0.1/x")) && !(await urlAman("file:///etc/passwd")) && !(await urlAman("https://user:pw@8.8.8.8/")) && !(await urlAman("http://8.8.8.8:8787/")) && !(await urlAman("http://localhost/")));
ok("urlAman: IP publik literal lolos", await urlAman("https://8.8.8.8/"));
ok("satuOrigin: host persis (www diabaikan); good.example.evil.test ditolak", satuOrigin("https://www.pumprpg.com/", "https://pumprpg.com/assets/a.js") && !satuOrigin("https://good.example/", "https://good.example.evil.test/a.js"));

console.log("[2] holder");
ok("hitungHolder: daftar kosong → top10 null (UNKNOWN, bukan 0)", hitungHolder(1000, [], null, null)?.top10Pct === null);
ok("hitungHolder: digabung per pemilik (A 200+150 → 35 %)", hitungHolder(1000, [{ owner: "A", jml: 200 }, { owner: "A", jml: 150 }, { owner: "B", jml: 100 }], null, null)?.terbesarPct === 35);
const POOL = "2izawyjfMKd9A5Xxgsa5XjD4dPdvJaNbHW666EquPAAZ";
const hh = hitungHolder(989_566_371, [{ owner: POOL, jml: 178_000_000 }, { owner: "HVKN", jml: 44_600_000 }, { owner: "1nc1nerator11111111111111111111111111111111", jml: 17_200_000 }], POOL, 1e9);
ok("hitungHolder: pool 18 %, suplai berkurang 1,04 % & incinerator 1,74 % TERPISAH", Math.abs((hh?.poolPct ?? 0) - 17.99) < 0.05 && Math.abs((hh?.suplaiBerkurangPct ?? 0) - 1.04) < 0.01 && Math.abs((hh?.incineratorPct ?? 0) - 1.74) < 0.01, hh);
ok("hitungHolder: tanpa pair → pool null; suplai kosong → null", hitungHolder(100, [{ owner: "A", jml: 1 }], null, null)?.poolPct === null && hitungHolder(null, [], null, null) === null);

console.log("[3] pasar");
const candle = (hari: number, c: number, v: number) => [hari * 86_400, c, c * 1.1, c * 0.9, c, v];
const ohl = [[86_400, 1, 5000, 1, 3, 50], ...Array.from({ length: 15 }, (_, i) => candle(i + 2, i === 2 ? 0.0011 : 0.0005, i < 7 ? 100_000 : 5_000))];
const r = ringkasOhlcv(ohl, 1e9, 0.00055);
ok("ringkasOhlcv: proksi puncak = penutupan 0,0011 (candle pembuka aneh diabaikan)", Math.abs((r.puncakMc ?? 0) - 1_100_000) < 1 && Math.abs((r.turunDariPuncakPct ?? 0) + 50) < 0.01, r);
ok("ringkasOhlcv: ≥ 14 hari → jendela 7 hari awal > akhir", (r.vol7Awal ?? 0) > (r.vol7Akhir ?? 0) && r.nHari === 16, r);
ok("ringkasOhlcv: < 14 hari → jendela null (tidak tumpang tindih)", ringkasOhlcv(ohl.slice(0, 8), 1e9, 0.0005).vol7Awal === null);

console.log("[4] waktu");
ok("waktuDariTeks: 'Ends Oct 7, 10PM ET' → 2026-10-08T02:00Z", waktuDariTeks("⏳ Ends Oct 7, 10PM ET.", NOW) === "2026-10-08T02:00:00.000Z", waktuDariTeks("Ends Oct 7, 10PM ET", NOW));
ok("waktuDariTeks: 20 Nov 10PM ET = UTC−5 (bukan −4)", waktuDariTeks("ends Nov 20, 10 PM ET", NOW) === "2026-11-21T03:00:00.000Z", waktuDariTeks("ends Nov 20, 10 PM ET", NOW));
ok("waktuDariTeks: 'berakhir 8 Oktober pukul 09:00 WIB' → 02:00Z", waktuDariTeks("Acara berakhir 8 Oktober pukul 09:00 WIB", NOW) === "2026-10-08T02:00:00.000Z", waktuDariTeks("Acara berakhir 8 Oktober pukul 09:00 WIB", NOW));
ok("waktuDariTeks: tanpa zona → null (ambigu)", waktuDariTeks("ends Oct 7 at 10pm", NOW) === null);
ok("waktuDariTeks: 'Jan 5, 3pm UTC' di Okt → tahun berikutnya", waktuDariTeks("Launch Jan 5, 3pm UTC", NOW) === "2027-01-05T15:00:00.000Z", waktuDariTeks("Launch Jan 5, 3pm UTC", NOW));
ok("waktuWib: Kamis 8 Okt 09:00 WIB (sisa 3 hari 14 jam)", waktuWib("2026-10-08T02:00:00Z", NOW) === "Kamis 8 Okt 09:00 WIB (sisa 3 hari 14 jam)", waktuWib("2026-10-08T02:00:00Z", NOW));
ok("kalimatWaktu: pengumuman 20 hari lalu tetap terbaca (≤ 45 hari)", kalimatWaktu([{ pada: NOW - 20 * HARI, teks: "Launch Oct 30 at 10 PM UTC", suka: null, lihat: null }], NOW).length === 1);
ok("kalimatWaktu: kalimat Indonesia terbaca", kalimatWaktu([{ pada: NOW, teks: "Acara berakhir 8 Oktober pukul 09:00 WIB", suka: null, lihat: null }], NOW).length === 1);
ok("kalimatWaktu: > 45 hari & tanpa waktu diabaikan", kalimatWaktu([{ pada: NOW - 50 * HARI, teks: "Ends Sep 1 UTC", suka: null, lihat: null }, { pada: NOW, teks: "gm frens", suka: null, lihat: null }], NOW).length === 0);

console.log("[5] situs");
const meme = "<html><body><h1>A community meme celebrating cats, art, belonging and shared internet culture. Independent fan project.</h1></body></html>";
ok("bagianSitus: halaman meme tanpa kata kunci tetap punya S0", bagianSitus(meme, "")[0]?.teks.includes("community meme celebrating cats") === true && potongKataKunci(meme).length > 0);
const situs = `<html><body><div>Welcome</div><script>var a={b:(c)=>{return d(e)};f=g;h=(i);}; event(x);</script>` +
  `<section>$TOKEN Tokenomics: 5% of every pool buys back and burns the token. Hero upgrades and runes are planned.</section><p>Roadmap: tournaments, seasons and tradeable heroes.</p></body></html>`;
const bs = bagianSitus(situs, "");
ok("bagianSitus: tokenomics & roadmap ada, kode dibuang", bs.some((x) => /Tokenomics: 5% of every pool/.test(x.teks)) && bs.some((x) => /Roadmap: tournaments/.test(x.teks)) && !bs.some((x) => /return d\(e\)/.test(x.teks)), bs);

console.log("[6] prompt & AI");
const pr = buatPrompt({ pasar: { sym: "TEST", nama: "Mixed", chain: "bsc" } as never, x: null, situs: null }, NOW);
ok("buatPrompt: tidak memaksa 'hadiah token lain → false'; stake + hadiah USDC = ya; meme tidak dipaksa utilitas",
  !pr.includes("hadiahnya token lain → false") && /hadiah USDC = "ya"/.test(pr) && /Meme\/komunitas TIDAK wajib punya utilitas/.test(pr), pr.slice(-900));
ok("bacaAi: {} ditolak", bacaAi("{}") === null && bacaAi("maaf") === null && bacaAi("{rusak") === null);
const bahan = { T1: "[2026-10-03T03:24Z] 🏆 The $ANSEM RAID COMPETITION is LIVE\n⏳ Ends Oct 7, 10PM ET. Prizes go to each winning hero's holder", S1: "Tokenomics: The 5% buyback cut from every betting pool buys back $PUMPRPG and burns it." };
ok("kutipanAda: cocok ternormalisasi; karangan tidak", kutipanAda("the 5% buyback cut from every betting pool", "S1", bahan) && !kutipanAda("staking gives 40% APY", "S1", bahan));
const jawab = JSON.stringify({
  jenis: ["game", "gamblefi", "bukan-jenis"], apaIni: "Arena RPG dari trader pump.fun.", narasi: null,
  klaim: [{ teks: "Kompetisi raid live", sumber: "T1", kutipan: "The $ANSEM RAID COMPETITION is LIVE", status: "teramati" }, { teks: "staking APY 40%", sumber: "S1", kutipan: "staking gives 40% APY" }],
  utilitasJalan: [{ teks: "buyback & burn dari rake", sumber: "S1", kutipan: "The 5% buyback cut from every betting pool" }], utilitasRencana: [],
  event: [{ nama: "$ANSEM raid", status: "berjalan", berakhirTeksAsli: "Ends Oct 7, 10PM ET", berakhirUtc: "2026-10-08T03:24:00Z", sumber: "T1", syaratPeserta: "pemegang Genesis NFT", asetHadiah: "$ANSEM", transaksiTokenWajib: "tidak" },
    { nama: "karangan", status: "diumumkan", berakhirTeksAsli: "Ends Dec 1, 5PM UTC", sumber: null }],
  keDepan: ["runes"], pembatalTesis: [], buktiDicari: [], risiko: [], pertanyaanDev: "@dev when runes?",
});
const ai = bacaAi("```json\n" + jawab + "\n```", bahan, NOW);
ok("bacaAi: jenis disaring ke daftar tetap", JSON.stringify(ai?.jenis) === JSON.stringify(["game", "gamblefi"]), ai?.jenis);
ok("bacaAi: klaim berkutipan dipertahankan, karangan dibuang (dibuang ≥ 2)", ai?.klaim.length === 1 && ai.utilitasJalan.length === 1 && (ai?.dibuang ?? 0) >= 2, ai);
ok("bacaAi: jam event DIHITUNG kode dari teks asli (02:00Z, bukan 03:24Z dari AI)", ai?.event[0]?.berakhirUtc === "2026-10-08T02:00:00.000Z" && ai.event[0].berakhirDihitung === true, ai?.event);
ok("bacaAi: event tanpa sumber & kutipan tak ada di bahan dibuang; '@dev' dibuang", ai?.event.length === 1 && !/@dev/.test(ai?.pertanyaanDev ?? ""), ai?.event);

console.log("[7] kartu");
const h: HasilFundamental = {
  versi: 2, pada: NOW - 30 * 60_000, chain: "solana", ca: "CA1", situs: null, holder: hitungHolder(1000, [], POOL, 1e9 / 1e6 * 1000) ?? null, ai: ai!, galat: [],
  sumber: { pasar: { status: "ok", pada: NOW }, x_profil: { status: "ok", pada: NOW }, x_tweet: { status: "gagal", pada: NOW }, situs: { status: "ditolak", pada: NOW }, holder: { status: "kosong", pada: NOW } },
  pasar: { chain: "solana", ca: "CA1", sym: "RPG", nama: "R", pair: POOL, dex: "pumpswap", harga: 0.0001, mc: 95_000, labelMc: "FDV", liq: 32_000, vol24: 6_400, beli24: 111, jual24: 62, ch24: -13,
    umurPool: NOW - 47 * HARI, website: null, xUser: "r", telegram: null, puncakMc: 246_000, turunDariPuncakPct: -61, vol7Awal: 300_000, vol7Akhir: 5_800, nHari: 48 },
  x: { user: "pump_rpg", nama: "P", pengikut: 1275, bio: "", tweet: [], dev: [{ user: "AzFlin", pengikut: 32_421, bio: "" }] },
};
const kartu = susunKartuFundamental(h, NOW);
ok("kartu: FDV dilabel, umur analisis, jenis, proksi puncak, holder UNKNOWN = 'belum terukur'", /FDV \$95,0 rb/.test(kartu) && /dianalisis .* \(30 mnt lalu\)/.test(kartu) && /🏷 game, gamblefi/.test(kartu)
  && /proksi puncak \(penutupan harian, 48 hari, 1 pool\)/.test(kartu) && /10 pemilik terbesar belum terukur/.test(kartu), kartu);
ok("kartu: event dihitung dari teks asli, wajib transaksi ❌, sumber per kutipan", /Kamis 8 Okt 09:00 WIB/.test(kartu) && /dihitung dari "Ends Oct 7, 10PM ET"/.test(kartu) && /wajib transaksi \$RPG: ❌ tidak/.test(kartu) && /Kompetisi raid live \[T1\]/.test(kartu) && !/teramati/.test(kartu), kartu);
ok("kartu: status sumber (tweet gagal, situs ditolak) & klaim dibuang & bukan saran", /tweet ✗ gagal/.test(kartu) && /situs ⛔ URL ditolak/.test(kartu) && /klaim AI dibuang/.test(kartu) && /bukan saran beli/.test(kartu) && /tweet terakhir tidak terbaca/.test(kartu), kartu);
ok("kartu: HTML aman & < 4000 huruf", !/<script/.test(susunKartuFundamental({ ...h, ai: { ...ai!, apaIni: "<script>x</script>" } }, NOW)) && kartu.length < 4000, kartu.length);

console.log("[8] antrean");
getConfig().fundamental.chains = ["solana", "robinhood"];
getConfig().fundamental.cacheJam = 6;
kvSetJson("fundamental2_solana_CAX", { versi: 2, pada: NOW - 7 * 3_600_000 });
antreFundamental("solana", "CAX", NOW);
ok("antreFundamental: hasil 7 jam (kedaluwarsa) boleh diantre ulang", kvGetJson<Array<{ ca: string }>>("fundamental_antre", []).some((x) => x.ca === "CAX"));
kvSetJson("fundamental2_solana_CAY", { versi: 2, pada: NOW - 3_600_000 });
antreFundamental("solana", "CAY", NOW); antreFundamental("solana", "CAX", NOW); antreFundamental("bsc", "0xabc", NOW);
const antre = kvGetJson<Array<{ ca: string }>>("fundamental_antre", []);
ok("antreFundamental: hasil segar tidak diantre, dedup, chain di luar config ditolak", antre.length === 1 && antre[0]?.ca === "CAX", antre);

console.log("[9] orkestrasi dengan fetch tiruan (tanpa jaringan)");
const asli = globalThis.fetch;
const panggilan: string[] = [];
globalThis.fetch = (async (input: string | URL | Request) => {
  const url = String(input instanceof Request ? input.url : input);
  panggilan.push(url);
  const data = url.includes("api.dexscreener.com") ? [{ chainId: "bsc", pairAddress: "PAIR", dexId: "dex", baseToken: { address: "0x" + "a".repeat(40), symbol: "TEST", name: "Fixture" }, priceUsd: "1", marketCap: 1000,
    info: { websites: [{ url: "http://127.0.0.1/private-fixture" }], socials: [{ type: "twitter", url: "https://x.com/test_fixture" }] } }]
    : url.includes("statuses") ? null : url.includes("api.fxtwitter.com") ? { user: { name: "Fixture", followers: 1, description: "Community" } } : { data: { attributes: { ohlcv_list: [] } } };
  return { ok: data !== null, status: data !== null ? 200 : 404, json: async () => data, text: async () => "<p>Utility: fixture</p>", headers: new Headers(), body: null } as unknown as Response;
}) as typeof fetch;
const apiKey = getConfig().dewanAi.nvidiaApiKey;
getConfig().dewanAi.nvidiaApiKey = null;
try {
  const hf = await analisaFundamental("0x" + "a".repeat(40), "bsc", { paksa: true, nowMs: NOW });
  ok("orkestrasi: tweet gagal dilaporkan walau profil OK", hf.sumber.x_profil?.status === "ok" && hf.sumber.x_tweet?.status === "gagal" && hf.galat.some((x) => /tweet/.test(x)), hf.sumber);
  ok("orkestrasi: situs 127.0.0.1 TIDAK pernah di-fetch (status ditolak)", !panggilan.some((x) => x.startsWith("http://127.0.0.1")) && hf.sumber.situs?.status === "ditolak", { panggilan, s: hf.sumber.situs });
  ok("orkestrasi: holder bsc = belum didukung (bukan nol)", hf.sumber.holder?.status === "tidak_didukung" && hf.holder === null);
} finally { globalThis.fetch = asli; getConfig().dewanAi.nvidiaApiKey = apiKey; }

console.log("[10] probe v2 Astra (20261004-fundamental-v2-probes.cjs) & pengaman lanjutan");
ok("kutipanAda: sumber tak dikenal ditolak (tanpa fallback)", !kutipanAda("Minting is live today.", "FAKE", { S0: "Minting is live today." }));
const awal = "The project has announced its next development milestone for all community members. ";
ok("kutipanAda: akhiran kutipan karangan ditolak (kutipan utuh)", !kutipanAda(awal + "Guaranteed 100x gains.", "S0", { S0: awal + "No guarantees." }));
ok("kutipanAda: kutipan > 300 huruf ditolak, bukan dipotong", !kutipanAda("a".repeat(301), "S0", { S0: "a".repeat(400) }));
const palsu = bacaAi(JSON.stringify({ jenis: ["meme"], apaIni: "Meme.", event: [{ nama: "Imaginary airdrop", sumber: "DOES_NOT_EXIST", status: "berjalan", asetHadiah: "1 million USDC", transaksiTokenWajib: "ya" }] }), { S0: "A cat meme." }, NOW);
ok("bacaAi: event bersumber palsu tanpa kutipan dibuang", palsu?.event.length === 0, palsu?.event);
const balik = bacaAi(JSON.stringify({ jenis: ["game"], apaIni: "Game.", utilitasJalan: [{ teks: "Upgrades are live.", sumber: "S0", kutipan: "Upgrades are planned, not live.", status: "teramati" }] }), { S0: "Upgrades are planned, not live." }, NOW);
ok("bacaAi: kutipan 'planned, not live' TIDAK jadi utilitas jalan (pindah ke rencana, status diklaim)", balik?.utilitasJalan.length === 0 && balik?.utilitasRencana.length === 1 && balik.utilitasRencana[0]!.status === "diklaim", balik);
const angka = bacaAi(JSON.stringify({ jenis: ["game"], apaIni: "Game.", klaim: [{ teks: "10000 pengguna aktif", sumber: "T1", kutipan: "we have many users" }, { teks: "600 hero sudah di-mint", sumber: "T1", kutipan: "600 heroes minted" }] }), { T1: "[2026-10-02T03:22Z] we have many users. 600 heroes minted!" }, NOW);
ok("bacaAi: angka klaim yang tidak ada di kutipan dibuang; '600' dari kutipan dipertahankan; tweet dev = diklaim", angka?.klaim.length === 1 && angka.klaim[0]!.teks.startsWith("600") && angka.klaim[0]!.status === "diklaim", angka?.klaim);
const m0 = bacaAi(JSON.stringify({ jenis: ["meme"], apaIni: "Meme.", klaim: [{ teks: "likuiditas $32000", sumber: "M0", kutipan: "likuiditas $32000" }] }), { M0: "MC $95000, likuiditas $32000" }, NOW);
ok("bacaAi: status teramati HANYA dari M0 (data kode)", m0?.klaim[0]?.status === "teramati", m0?.klaim);
const bebas = bacaAi(JSON.stringify({ jenis: ["defi"], apaIni: "DeFi.", manfaatEkonomi: "100% fee ke holder", keDepan: ["listing Binance besok"] }), { S0: "A DEX." }, NOW);
ok("bacaAi: manfaatEkonomi (skema lama, teks bebas) & keDepan tanpa sumber dibuang", bebas?.aliranEkonomi.length === 0 && bebas?.keDepan.length === 0 && (bebas?.dibuang ?? 0) >= 2, bebas);
{
  // tinjauan Astra 2201 P1: F02 run 2 menulis "aliran ke pemegang" dengan kutipan "holder distributions USD 0"; F05 treasury jadi manfaat holder
  const B2 = {
    S0: "(jenis sumber: project_docs) FLOW is a governance token. The protocol's retained trading fees go to its treasury. Token holders have no automatic right to fee distributions. Proposal P9 would enable a holder fee switch, but voting has not started.",
    O1: "(jenis sumber: verified_adapter_snapshot) Audited fixture calculation: total daily fees USD 10000; LP receipts USD 8000; treasury revenue USD 2000; holder distributions USD 0.",
  };
  const al = bacaAi(JSON.stringify({ jenis: ["defi"], apaIni: "DeFi.", aliranEkonomi: [
    { penerima: "holder", aset: "fee", jumlah: null, periode: null, status: "aktif", sumber: "S0", kutipan: "Token holders have no automatic right to fee distributions" },
    { penerima: "holder", aset: "fee", jumlah: "USD 0", periode: "1 hari", status: "aktif", sumber: "O1", kutipan: "holder distributions USD 0" },
    { penerima: "treasury", aset: "fee", jumlah: "USD 2000", periode: "1 hari", status: "aktif", sumber: "O1", kutipan: "treasury revenue USD 2000" },
    { penerima: "holder", aset: "fee", jumlah: null, periode: null, status: "aktif", sumber: "S0", kutipan: "Proposal P9 would enable a holder fee switch" },
    { penerima: "holder", aset: "fee", jumlah: "USD 5000", periode: null, status: "aktif", sumber: "O1", kutipan: "holder distributions USD 0" }] }), B2, NOW, ["O1"]);
  const A = al?.aliranEkonomi ?? [];
  ok("aliran: 'no automatic right' ke holder aktif → status unknown + peringatan menyangkal", A[0]?.status === "unknown" && /menyangkal/.test(A[0]?.peringatan ?? ""), A[0]);
  ok("aliran: distribusi holder USD 0 dipertahankan (jumlah 0, teramati)", A[1]?.jumlah === "USD 0" && A[1]?.statusBukti === "teramati" && A[1]?.status === "aktif", A[1]);
  ok("aliran: treasury diberi peringatan 'bukan ke holder; manfaat holder belum terbukti'", A[2]?.penerima === "treasury" && /bukan ke holder/.test(A[2]?.peringatan ?? ""), A[2]);
  ok("aliran: 'Proposal … would enable' → status usulan", A[3]?.status === "usulan", A[3]);
  ok("aliran: jumlah USD 5000 yang tak ada di kutipan dibuang", A.length === 4 && (al?.dibuang ?? 0) >= 1, A.length);
  const kartuA = susunKartuFundamental({ versi: 2, pada: NOW, chain: "base", ca: "0x1", pasar: null, x: null, situs: null, holder: null, ai: al!, sumber: {}, galat: [] }, NOW);
  ok("kartu: aliran dirender dari field terstruktur (bukan teks AI)", /aliran ke holder: USD 0 fee \(1 hari\) · aktif \[O1 · teramati\]/.test(kartuA) && /aliran ke treasury: USD 2000/.test(kartuA) && !/ke pemegang/.test(kartuA), kartuA);
  const B5 = { S0: "(jenis sumber: project_rules) Entry to tournament N5 requires a Genesis NFT. Existing NFT holders pay no KEY to enter. New NFTs may be minted for 50 KEY; 30 KEY is burned and 20 KEY goes to treasury. Tournament ends Oct 12 2026 at 18:00 UTC." };
  const f5 = bacaAi(JSON.stringify({ jenis: ["nft"], apaIni: "NFT.", event: [{ nama: "Tournament N5", status: "berjalan", sumber: "S0", kutipan: "Entry to tournament N5 requires a Genesis NFT", syaratPeserta: "peserta baru HARUS mint NFT dengan 50 KEY", asetHadiah: "SOL", transaksiTokenWajib: "tidak" }] }), B5, NOW);
  ok("event: 'harus mint' padahal sumber 'may be minted' → ditandai, tapi 'requires a Genesis NFT' membuat kata wajib sah di sumber ini", /harus/i.test(f5?.event[0]?.syaratPeserta ?? ""), f5?.event[0]);
  const B5b = { S0: "(jenis sumber: project_rules) Tournament N5 is open to Genesis NFT holders. New NFTs may be minted for 50 KEY. Tournament ends Oct 12 2026 at 18:00 UTC." };
  const f5b = bacaAi(JSON.stringify({ jenis: ["nft"], apaIni: "NFT.", event: [{ nama: "Tournament N5", status: "berjalan", sumber: "S0", kutipan: "Tournament N5 is open to Genesis NFT holders", syaratPeserta: "peserta baru HARUS mint NFT dengan 50 KEY", asetHadiah: "SOL" }] }), B5b, NOW);
  ok("event: kata wajib yang tidak ada di sumber → '⚠ (sumber tidak menyatakan kewajiban)'", /sumber tidak menyatakan kewajiban/.test(f5b?.event[0]?.syaratPeserta ?? ""), f5b?.event[0]);
  const B7 = {
    T1: "[2026-10-03T10:00Z] (jenis sumber: project_post) RAID event E7 reward is 12.7 million BON. Genesis NFT holders qualify. Ends Oct 7 2026 at 10PM ET.",
    T2: "[2026-10-03T11:00Z] (jenis sumber: project_post) Correction for RAID event E7 in our previous post: the reward is 12.7 thousand BON, not 12.7 million. Eligibility and deadline are unchanged.",
  };
  const r3 = bacaAi(JSON.stringify({ jenis: ["game"], apaIni: "Game.", klaim: [{ teks: "Hadiah E7 12,7 juta BON", sumber: "T1", kutipan: "RAID event E7 reward is 12.7 million BON" }],
    event: [{ nama: "RAID event E7", status: "berjalan", sumber: "T2", kutipan: "the reward is 12.7 thousand BON", asetHadiah: "BON" }] }), B7, NOW);
  ok("F07 run-3 pola: event bersumber tweet koreksi → hadiahRevisi 12.7 thousand BON (ikatan sumber event); tenggat dari T1 dengan provenance",
    r3?.event[0]?.hadiahRevisi?.baru === "12.7 thousand BON" && r3.event[0].hadiahRevisi.ikatan === "sumber event" && r3.event[0].berakhirUtc === "2026-10-08T02:00:00.000Z" && r3.event[0].berakhirSumber === "T1", r3?.event);
  ok("F07: klaim angka lama (12.7 million) berstatus 'digantikan', tidak tampil sebagai bukti terkini", r3?.klaim[0]?.status === "digantikan" && /dikoreksi T2/.test(r3.klaim[0].catatan ?? ""), r3?.klaim);
  const k7 = susunKartuFundamental({ versi: 2, pada: NOW, chain: "solana", ca: "X", pasar: null, x: null, situs: null, holder: null, ai: r3!, sumber: {}, galat: [] }, NOW);
  ok("kartu F07: bukti terkini tanpa angka lama; arsip disebut; provenance event T2 · tenggat T1", !/✅ <b>Bukti<\/b>:\n• Hadiah E7 12,7 juta/.test(k7) && /arsip \(sudah dikoreksi\)/.test(k7) && /\[event T2 · tenggat T1\]/.test(k7), k7);
}
const bahanKoreksi = {
  T1: "[2026-10-03T03:24Z] 🏆 The $ANSEM RAID COMPETITION is LIVE 12.7M $ANSEM up for grabs. ⏳ Ends Oct 7, 10PM ET.",
  T2: "[2026-10-03T03:57Z] Correction 12.7k ANSEM, forgive my dyslexia",
  T3: "[2026-10-02T05:41Z] The big boss said he wanted an NFT. So we sent him a Legendary",
};
const kor = bacaAi(JSON.stringify({ jenis: ["game"], apaIni: "Game.", event: [{ nama: "$ANSEM Raid Competition", status: "berjalan", sumber: "T1", kutipan: "The $ANSEM RAID COMPETITION is LIVE", berakhirTeksAsli: "Ends Oct 7, 10PM ET", asetHadiah: "12.7M $ANSEM", transaksiTokenWajib: "tidak" },
  { nama: "Legendary NFT gift", status: "selesai", sumber: "T3", kutipan: "So we sent him a Legendary", asetHadiah: "Legendary NFT" }] }), bahanKoreksi, NOW);
ok("bacaAi: koreksi T2 → revisi hadiah event ANSEM (12.7k ANSEM, ikatan kata token), nilai lama tetap tersimpan, event lain tak tersentuh",
  kor?.event[0]?.hadiahRevisi?.baru === "12.7k ANSEM" && kor.event[0].hadiahRevisi.sumber === "T2" && kor.event[0].hadiahRevisi.ikatan === "kata token"
  && kor.event[0].asetHadiah === "12.7M $ANSEM" && !kor.event[1]?.hadiahRevisi && !kor.event[1]?.catatan, kor?.event);
{
  const B = {
    T1: "[2026-10-03T10:00Z] (jenis sumber: project_post) RAID event E7 reward is 12.7 million BON. Genesis NFT holders qualify. Ends Oct 7 2026 at 10PM ET.",
    T2: "[2026-10-03T11:00Z] (jenis sumber: project_post) Correction for RAID event E7 in our previous post: the reward is 12.7 thousand BON, not 12.7 million. Eligibility and deadline are unchanged.",
    T3: "[2026-10-04T10:00Z] (jenis sumber: project_post) Correction for art event ART9: entries close Oct 10 2026 at 15:00 UTC. No change to RAID event E7.",
  };
  const r7 = bacaAi(JSON.stringify({ jenis: ["game"], apaIni: "Game.", event: [
    { nama: "RAID event E7", status: "berjalan", sumber: "T1", kutipan: "RAID event E7 reward is 12.7 million BON", asetHadiah: "12.7 million BON" },
    { nama: "art event ART9", status: "diumumkan", sumber: "T3", kutipan: "entries close Oct 10 2026 at 15:00 UTC", asetHadiah: "art prize" }] }), B, NOW);
  ok("terapkanKoreksi (F07): E7 direvisi 12.7 thousand BON dari T2 (kode event); T3 'No change to E7' tidak menyentuh E7; tenggat E7 tetap",
    r7?.event[0]?.hadiahRevisi?.baru === "12.7 thousand BON" && r7.event[0].hadiahRevisi.sumber === "T2" && r7.event[0].hadiahRevisi.ikatan === "kode event"
    && r7.event[0].berakhirUtc === "2026-10-08T02:00:00.000Z" && !r7.event[1]?.hadiahRevisi, r7?.event);
  const ev = (nama: string, hadiah: string) => ({ nama, status: "berjalan", berakhirTeksAsli: null, berakhirUtc: null, berakhirDihitung: false, sumber: "T1", syaratPeserta: null, asetHadiah: hadiah, transaksiTokenWajib: "unknown" as const, catatan: null, hadiahRevisi: null });
  const dua = [ev("Raid ANSEM pekan 1", "1M ANSEM"), ev("Raid ANSEM pekan 2", "2M ANSEM")];
  terapkanKoreksi(dua, ["T1", "T1"], [["T9", "[2026-10-03T11:00Z] Correction: 12.7k ANSEM"]]);
  ok("terapkanKoreksi: koreksi cocok ke 2 event → konflik di keduanya, TANPA revisi", dua.every((e) => !e.hadiahRevisi && /cocok ke 2 event/.test(e.catatan ?? "")), dua);
  const tanpaAngka = [ev("E5 airdrop", "500 ZED")];
  terapkanKoreksi(tanpaAngka, ["T1"], [["T4", "[2026-10-03T11:00Z] Correction for E5: wrong snapshot date, sorry"]]);
  ok("terapkanKoreksi: koreksi tanpa jumlah terbaca → catatan 'angka belum dipastikan', tanpa revisi", !tanpaAngka[0]!.hadiahRevisi && /belum dipastikan/.test(tanpaAngka[0]!.catatan ?? ""), tanpaAngka);
}
ok("bacaAi: jam event memakai waktu TERBIT tweet sebagai acuan", kor?.event[0]?.berakhirUtc === "2026-10-08T02:00:00.000Z");
const M = susunBahan({ pasar: { mc: null, liq: null, vol24: null, puncakMc: null, labelMc: null } as never, x: null, situs: null, holder: null }, NOW);
ok("susunBahan: angka pasar null → UNKNOWN, bukan $0", !/\$0\b/.test(M.M0 ?? "") && /UNKNOWN/.test(M.M0 ?? ""), M.M0);
ok("waktuDariTeks: Feb 30 → null (tanggal mustahil)", waktuDariTeks("Ends Feb 30 2027 at 10pm UTC", NOW) === null);
ok("waktuDariTeks: EST eksplisit tetap UTC−5 di Juli (03:00Z)", waktuDariTeks("Ends Jul 7 2027 at 10pm EST", NOW) === "2027-07-08T03:00:00.000Z", waktuDariTeks("Ends Jul 7 2027 at 10pm EST", NOW));
ok("waktuDariTeks: CST ambigu → null; 13pm → null", waktuDariTeks("Ends Oct 7, 10pm CST", NOW) === null && waktuDariTeks("Ends Oct 7, 13pm UTC", NOW) === null);
ok("waktuDariTeks: event lama tidak dimajukan karena dibaca sekarang (acuan terbit 2026-03)", waktuDariTeks("Ends Mar 20, 5pm UTC", Date.UTC(2026, 2, 1)) === "2026-03-20T17:00:00.000Z");
ok("ipPrivat/urlAman: IPv6 hex-mapped & NAT64 & ekspansi penuh ditolak", ipPrivat("::ffff:7f00:1") && ipPrivat("64:ff9b::a00:1") && ipPrivat("0:0:0:0:0:0:0:1") && ipPrivat("::ffff:0a00:0001") && !(await urlAman("http://[::ffff:7f00:1]/")));
ok("grupIpv6: bentuk rusak → null", grupIpv6("1::2::3") === null && grupIpv6("12345::") === null && grupIpv6("::1")?.join(",") === "0,0,0,0,0,0,0,1");

{
  const B7 = {
    T1: "[2026-10-03T10:00Z] (jenis sumber: project_post) RAID event E7 reward is 12.7 million BON. Genesis NFT holders qualify. Ends Oct 7 2026 at 10PM ET.",
    T2: "[2026-10-03T11:00Z] (jenis sumber: project_post) Correction for RAID event E7 in our previous post: the reward is 12.7 thousand BON, not 12.7 million. Eligibility and deadline are unchanged.",
    T3: "[2026-10-04T10:00Z] (jenis sumber: project_post) Correction for art event ART9: entries close Oct 10 2026 at 15:00 UTC. No change to RAID event E7.",
  };
  const e7 = bacaAi(JSON.stringify({ jenis: ["game"], apaIni: "Game.", event: [{ nama: "RAID event E7", status: "berjalan", sumber: "T2", kutipan: "the reward is 12.7 thousand BON", berakhirTeksAsli: "deadline unchanged Oct 7", asetHadiah: "12.7 thousand BON" }] }), B7, NOW);
  ok("bacaAi: tenggat E7 dari T1 (kode event sama), BUKAN dari T3 yang juga menyebut ART9", e7?.event[0]?.berakhirUtc === "2026-10-08T02:00:00.000Z" && /Ends Oct 7 2026 at 10PM ET/.test(e7?.event[0]?.berakhirTeksAsli ?? ""), e7?.event);
}

console.log("[11] identitas ambigu (fixture F08): CA sama di 2 chain tanpa chain disebut → tidak memilih");
{
  const asliF = globalThis.fetch;
  const CA = "0x" + "4".repeat(40);
  const dipanggil: string[] = [];
  globalThis.fetch = (async (input: string | URL | Request) => {
    const url = String(input instanceof Request ? input.url : input);
    dipanggil.push(url);
    const ch = url.match(/tokens\/v1\/([a-z]+)\//)?.[1];
    const data = ch === "bsc" || ch === "base" ? [{ chainId: ch, pairAddress: `PAIR_${ch}`, dexId: "dex", baseToken: { address: CA, symbol: "NOVA", name: `Nova ${ch}` }, priceUsd: "1", marketCap: 1000, liquidity: { usd: ch === "bsc" ? 90_000 : 10_000 } }] : [];
    return { ok: true, status: 200, json: async () => data, text: async () => "", headers: new Headers(), body: null } as unknown as Response;
  }) as typeof fetch;
  try {
    const ha = await analisaFundamental(CA, null, { paksa: true, nowMs: NOW });
    ok("ambigu: pasar null, 2 kandidat, tidak ada panggilan X/situs/AI", ha.pasar === null && ha.kandidat?.length === 2 && !dipanggil.some((u) => /fxtwitter|nvidia/.test(u)) && ha.sumber.pasar?.status === "ditolak", { k: ha.kandidat, s: ha.sumber });
    const kk = susunKartuFundamental(ha, NOW);
    ok("ambigu: kartu meminta chain, tidak memilih BSC walau likuiditas terbesar", /identitas ambigu/.test(kk) && /bsc/.test(kk) && /base/.test(kk) && /\/fundamental 0x4+ /.test(kk) && !/FUNDAMENTAL \$NOVA/.test(kk), kk);
    const hb = await analisaFundamental(CA, "base", { paksa: true, nowMs: NOW });
    ok("ambigu: chain disebut (base) → dianalisis untuk base saja", hb.pasar?.chain === "base" && !hb.kandidat?.length || hb.kandidat?.length === 1, hb.pasar?.chain);
  } finally { globalThis.fetch = asliF; }
}

console.log("[12] dokumen tertaut, DefiLlama, log & label prospektif");
{
  const html = `<a href="/about">About</a><a href="https://docs.proj.xyz/intro">Docs</a><a href="https://x.com/proj">X</a><a href="https://t.me/proj">Telegram</a>
    <a href="https://proj.gitbook.io/wp">Whitepaper</a><a href="https://medium.com/@proj/a">Blog</a><a href="/wp.pdf">PDF</a>`;
  const t = tautanDokumen(html, "https://proj.xyz/");
  ok("tautanDokumen: docs & gitbook (maks 2); X/Telegram/PDF tidak", JSON.stringify(t) === JSON.stringify(["https://docs.proj.xyz/intro", "https://proj.gitbook.io/wp"]), t);
  ok("kunciAlamatLlama: 'bsc:0xAbC…' → huruf kecil tanpa prefiks; solana mint utuh; '-' → null",
    kunciAlamatLlama("bsc:0x0E09FaBB73Bd3Ade0a17ECC321fD13a19e81cE82") === "0x0e09fabb73bd3ade0a17ecc321fd13a19e81ce82" && kunciAlamatLlama("solana:7P48QkgheGNX4X5yZM8JCi4bzEyxQf8xE6juCdDau9rw") === "7P48QkgheGNX4X5yZM8JCi4bzEyxQf8xE6juCdDau9rw" && kunciAlamatLlama("-") === null);
  const bl = bahanLlama({ slug: "x", nama: "X", kategori: "Dexs", tvl: 1000, pada: NOW, fee24: 50, fee7: null, rev24: 10, rev7: null, holderRev24: null, holderRev7: null });
  ok("bahanLlama: null → UNKNOWN (bukan $0), definisi DefiLlama disebut", /fee 24j \$50, 7 hari UNKNOWN/.test(bl) && /holders revenue 24j UNKNOWN/.test(bl) && !/\$0\b/.test(bl) && /definisi DefiLlama/.test(bl), bl);
  d.prepare("DELETE FROM fundamental_log").run();
  const dasar = (ca: string, harga: number | null, jenis: string, umurJam: number) => catatLogFundamental({ versi: 2, pada: NOW - umurJam * 3_600_000, chain: "solana", ca, pasar: harga === null ? null : { harga, mc: 1000, liq: 500 } as never,
    x: null, situs: null, holder: null, ai: { jenis: [jenis], event: [], utilitasJalan: [], dibuang: 0 } as never, sumber: { pasar: { status: "ok", pada: NOW } }, galat: [] }, "toptier", d);
  dasar("A", 1, "meme", 80); dasar("B", 2, "meme", 30); dasar("C", null, "game", 30); dasar("D", 1, "game", 1);
  const nLabel = await labelFundamental(NOW, d, async (_c, cas) => new Map(cas.filter((x) => x !== "B").map((x) => [x, { harga: x === "A" ? 1.5 : 1, liq: 1000 }])));
  const L = d.prepare("SELECT ca, status_24, harga_24j, status_72 FROM fundamental_log ORDER BY ca").all() as Array<{ ca: string; status_24: string | null; harga_24j: number | null; status_72: string | null }>;
  ok("labelFundamental: A ok (24 & 72), B tanpa quote (harga null, bukan 0), C tanpa harga awal, D belum jatuh tempo", nLabel === 4 && L[0]!.status_24 === "ok" && L[0]!.status_72 === "ok" && L[1]!.status_24 === "tidak_ada_quote" && L[1]!.harga_24j === null
    && L[2]!.status_24 === "tidak_ada_awal" && L[3]!.status_24 === null, L);
  const rp = raporFundamental(d, 14, NOW);
  ok("raporFundamental: per jenis, median +50% meme 24 j (n 1), sensor & belum jatuh tempo dihitung, bukan bukti profit", /meme: n 2 · 24 j median \+50% \(n 1\)/.test(rp) && /tanpa quote\/mati 1/.test(rp) && /belum jatuh tempo 1/.test(rp) && /BUKAN bukti profit/.test(rp), rp);
}

console.log(`\n${lulus} lulus, ${gagal} gagal`);
process.exit(gagal ? 1 : 0);
