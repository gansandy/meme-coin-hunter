// UJI AGEN FUNDAMENTAL (4 Okt 2026) — npx tsx src2/alat/uji-fundamental.ts
//
// TANPA jaringan: hanya fungsi murni belajar/fundamental.ts + antrean (SQLite in-memory). Yang dijaga:
//   • userXDariUrl: profil sah; tautan komunitas/intent/status-saja ditolak.
//   • devDariBio: "Made by @AzFlin" terbaca; "powered by @pumpfun" BUKAN dev; maks 2; akun proyek sendiri dibuang.
//   • ringkasOhlcv: puncak = penutupan harian tertinggi di hari bervolume ≥ $1.000 (candle pembuka pool BSC berharga aneh diabaikan).
//   • hitungHolder: pool dipisah, incinerator dihitung terbakar, suplai pump.fun 1 M.
//   • waktuWib: "Oct 7 10PM ET" = 2026-10-08T02:00Z → "Kamis 8 Okt 09:00 WIB"; tanggal rusak → null.
//   • bacaAi: JSON dalam ```json; bukan JSON → null; dorongBeliToken bukan boolean → null.
//   • potongKataKunci: bagian tokenomics didahulukan, potongan kode dibuang.
//   • antreFundamental: dedup per token, chain di luar config ditolak.
import Database from "better-sqlite3";
import { loadConfig, getConfig } from "../config.js";
import { _pakaiDbUntukUji, jalankanMigrasiKe, kvGetJson } from "../db/database.js";
import { antreFundamental, bacaAi, kalimatWaktu, devDariBio, hitungHolder, potongKataKunci, ringkasOhlcv, susunKartuFundamental, userXDariUrl, waktuWib, type HasilFundamental } from "../belajar/fundamental.js";

let gagal = 0, lulus = 0;
const ok = (nama: string, syarat: boolean, detail: unknown = ""): void => {
  if (syarat) { lulus++; console.log(`  ✓ ${nama}`); } else { gagal++; console.log(`  ✗ ${nama}${detail !== "" ? ` — ${typeof detail === "string" ? detail : JSON.stringify(detail)}` : ""}`); }
};

loadConfig();
const d = new Database(":memory:");
jalankanMigrasiKe(d);
_pakaiDbUntukUji(d);

ok("userXDariUrl: profil", userXDariUrl("https://x.com/pump_rpg") === "pump_rpg" && userXDariUrl("https://twitter.com/AzFlin?s=20") === "AzFlin");
ok("userXDariUrl: komunitas/intent ditolak", userXDariUrl("https://x.com/i/communities/123") === null && userXDariUrl("https://x.com/intent/follow") === null && userXDariUrl(null) === null);

ok("devDariBio: made by terbaca, powered by bukan dev",
  JSON.stringify(devDariBio("The first RPG + GambleFi arena powered by @pumpfun traders. Made by @AzFlin.", "pump_rpg")) === JSON.stringify(["AzFlin"]),
  devDariBio("The first RPG + GambleFi arena powered by @pumpfun traders. Made by @AzFlin.", "pump_rpg"));
ok("devDariBio: akun proyek sendiri dibuang, maks 2", JSON.stringify(devDariBio("founder @a, dev @b, ceo @c, built by @proj", "proj")) === JSON.stringify(["a", "b"]));

const D = 86_400;
const ohlcv = [
  [1 * D, 1, 5000, 1, 3, 50],          // candle pembuka pool: high & close aneh, volume $50 → diabaikan
  [2 * D, 0.001, 0.0012, 0.0008, 0.0010, 200_000],
  [3 * D, 0.001, 0.0015, 0.0009, 0.0011, 150_000],
  [4 * D, 0.0011, 0.0011, 0.0005, 0.0006, 20_000],
  [5 * D, 0.0006, 0.0007, 0.0005, 0.0005, 10_000],
  [6 * D, 0.0005, 0.0006, 0.0004, 0.0005, 5_000],
  [7 * D, 0.0005, 0.0006, 0.0004, 0.0005, 5_000],
  [8 * D, 0.0005, 0.0006, 0.0004, 0.00055, 4_000],
];
const r = ringkasOhlcv(ohlcv, 1e9, 0.00055);
ok("ringkasOhlcv: puncak = penutupan 0,0011 × 1 M (candle aneh diabaikan)", Math.abs((r.puncakMc ?? 0) - 1_100_000) < 1, r);
ok("ringkasOhlcv: turun dari puncak −50 %", Math.abs((r.turunDariPuncakPct ?? 0) + 50) < 0.01, r);
ok("ringkasOhlcv: volume 7 hari awal = rata-rata hari 1–7, akhir = hari 2–8, n 8", Math.abs((r.vol7Awal ?? 0) - 390_050 / 7) < 0.01 && Math.abs((r.vol7Akhir ?? 0) - 394_000 / 7) < 0.01 && r.nHari === 8, r);
ok("ringkasOhlcv: kosong → null", ringkasOhlcv([], 1e9, 1).puncakMc === null);

const POOL = "2izawyjfMKd9A5Xxgsa5XjD4dPdvJaNbHW666EquPAAZ";
const hh = hitungHolder(989_566_371, [
  { owner: POOL, jml: 178_000_000 }, { owner: "HVKN", jml: 44_600_000 }, { owner: "5nL5", jml: 34_000_000 },
  { owner: "1nc1nerator11111111111111111111111111111111", jml: 17_200_000 },
], POOL, 1e9);
ok("hitungHolder: pool 18 %, terbesar 4,5 %", Math.abs((hh?.poolPct ?? 0) - 17.99) < 0.05 && Math.abs((hh?.terbesarPct ?? 0) - 4.51) < 0.05, hh);
ok("hitungHolder: terbakar = (1 M − suplai) + incinerator ≈ 2,76 %", Math.abs((hh?.terbakarPct ?? 0) - 2.76) < 0.02, hh);
ok("hitungHolder: suplai kosong → null", hitungHolder(null, [], null, null) === null);

const NOW = Date.UTC(2026, 9, 4, 12, 0, 0);
ok("waktuWib: Oct 7 10PM ET → Kamis 8 Okt 09:00 WIB (sisa 3 hari 14 jam)", waktuWib("2026-10-08T02:00:00Z", NOW) === "Kamis 8 Okt 09:00 WIB (sisa 3 hari 14 jam)", waktuWib("2026-10-08T02:00:00Z", NOW));
ok("waktuWib: < 48 jam → sisa jam; lewat → sudah lewat", /sisa 5 jam/.test(waktuWib("2026-10-04T17:00:00Z", NOW) ?? "") && /sudah lewat/.test(waktuWib("2026-10-01T00:00:00Z", NOW) ?? ""));
ok("waktuWib: rusak/null → null", waktuWib("besok", NOW) === null && waktuWib(null, NOW) === null);

const ai = bacaAi("```json\n{\"ringkas\":\"x\",\"produk\":\"game\",\"utilitasJalan\":[\"burn\"],\"utilitasRencana\":[],\"event\":[{\"nama\":\"raid\",\"berakhirUtc\":\"2026-10-08T02:00:00Z\",\"teksAsli\":\"Ends Oct 7, 10PM ET\",\"hadiah\":\"12.7k ANSEM\",\"untukSiapa\":\"NFT\",\"dorongBeliToken\":\"tidak\"}],\"katalis\":[],\"risiko\":[],\"pertanyaanDev\":\"q\"}\n```");
ok("bacaAi: JSON dalam ```json terbaca", ai?.utilitasJalan[0] === "burn" && ai.event[0]?.teksAsli === "Ends Oct 7, 10PM ET", ai);
ok("bacaAi: dorongBeliToken bukan boolean → null", ai?.event[0]?.dorongBeliToken === null, ai?.event);
ok("bacaAi: bukan JSON → null", bacaAi("maaf, saya tidak bisa") === null && bacaAi("{rusak") === null);

const situs = `<html><body><div>Welcome</div><script>var a={b:(c)=>{return d(e)};f=g;h=(i);}; event(x);</script>` +
  `<section>$TOKEN Tokenomics: 5% of every pool buys back and burns the token. Hero upgrades and runes are planned.</section>` +
  `<p>Roadmap: tournaments, seasons and tradeable heroes.</p></body></html>`;
const pot = potongKataKunci(situs);
ok("potongKataKunci: tokenomics & roadmap ada", /Tokenomics: 5% of every pool/.test(pot) && /Roadmap: tournaments/.test(pot), pot);
ok("potongKataKunci: kode dibuang", !/return d\(e\)/.test(pot), pot);

const h: HasilFundamental = {
  pada: NOW, chain: "solana", ca: "CA1", galat: ["holder"], situs: null, holder: null,
  pasar: { chain: "solana", ca: "CA1", sym: "RPG", nama: "R", pair: POOL, dex: "pumpswap", harga: 0.0001, mc: 95_000, liq: 32_000, vol24: 6_400, beli24: 111, jual24: 62, ch24: -13,
    lahir: NOW - 47 * 86_400_000, website: null, xUser: "r", telegram: null, puncakMc: 980_000, turunDariPuncakPct: -90, vol7Awal: 300_000, vol7Akhir: 5_800, nHari: 48 },
  x: { user: "pump_rpg", nama: "P", pengikut: 1275, bio: "", tweet: [{ pada: NOW - 3_600_000, teks: "t", suka: 1, lihat: 1 }], dev: [{ user: "AzFlin", pengikut: 32_421, bio: "" }] },
  ai: ai!,
};
const kartu = susunKartuFundamental(h, NOW);
ok("kartu: judul, pasar, puncak, dev, event WIB, tidak mendorong (null → ❔), bukan saran", /FUNDAMENTAL \$RPG/.test(kartu) && /puncak harian ±\$980,0 rb → kini −90%/.test(kartu)
  && /@AzFlin \(32421\)/.test(kartu) && /Kamis 8 Okt 09:00 WIB/.test(kartu) && /mendorong beli token ini: ❔/.test(kartu) && /bukan saran beli/.test(kartu) && /tidak terbaca: holder/.test(kartu), kartu);
ok("kartu: HTML aman (< > di-escape)", !/<script/.test(susunKartuFundamental({ ...h, ai: { ...ai!, ringkas: "<script>x</script>" } }, NOW)));

const tw = [{ pada: NOW - 30 * 3_600_000, teks: "🏆 The $ANSEM RAID COMPETITION is LIVE\n12.7M $ANSEM up for grabs. 5 days.\n⏳ Ends Oct 7, 10PM ET. Prizes go to each winning hero's holder at draw time.", suka: 1, lihat: 1 },
  { pada: NOW - 20 * 86_400_000, teks: "Ends Sep 1 UTC", suka: 1, lihat: 1 }, { pada: NOW - 3_600_000, teks: "gm frens", suka: 1, lihat: 1 }];
const kw = kalimatWaktu(tw, NOW);
ok("kalimatWaktu: 'Ends Oct 7, 10PM ET' terbaca persis; tweet > 14 hari & tanpa waktu diabaikan", kw.some((k) => /^Ends Oct 7, 10PM ET/.test(k.teks)) && !kw.some((k) => /Sep 1/.test(k.teks)), kw);
getConfig().fundamental.chains = ["solana", "robinhood"];
antreFundamental("solana", "CA1", NOW); antreFundamental("solana", "CA1", NOW); antreFundamental("bsc", "0xabc", NOW);
const antre = kvGetJson<Array<{ ca: string }>>("fundamental_antre", []);
ok("antreFundamental: dedup & chain di luar config ditolak", antre.length === 1 && antre[0]?.ca === "CA1", antre);

console.log(`\n${lulus} lulus, ${gagal} gagal`);
process.exit(gagal ? 1 : 0);
