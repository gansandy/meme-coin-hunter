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
  satuOrigin, susunKartuFundamental, urlAman, userXDariUrl, waktuDariTeks, waktuWib, type HasilFundamental,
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
ok("kartu: event dihitung dari teks asli, wajib transaksi ❌, sumber per kutipan", /Kamis 8 Okt 09:00 WIB/.test(kartu) && /dihitung dari "Ends Oct 7, 10PM ET"/.test(kartu) && /wajib transaksi \$RPG: ❌ tidak/.test(kartu) && /\[T1 · teramati\]/.test(kartu), kartu);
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

console.log(`\n${lulus} lulus, ${gagal} gagal`);
process.exit(gagal ? 1 : 0);
