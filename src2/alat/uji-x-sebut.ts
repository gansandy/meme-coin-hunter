// Uji pengumpul SEBUTAN X (17 Sep 2026) — parser sintetis saja.
//   npx tsx src2/alat/uji-x-sebut.ts
// TANPA jaringan, TANPA DB (hanya fungsi murni: ekstrakSebut, uraiRssNitter, uraiSindikasi).
// Contoh RSS/JSON di bawah disalin dari bentuk nyata hasil uji 17 Sep 2026 (nitter.netbub.com &
// syndication.twitter.com), dengan teks dipendekkan.
import { ekstrakSebut, uraiRssNitter, uraiSindikasi } from "../belajar/xSebut.js";

let gagal = 0;
function harap(ok: boolean, pesan: string): void { console.log(`  ${ok ? "OK " : "GAGAL"} ${pesan}`); if (!ok) gagal++; }

const CA_SOL = "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263";
const CA_SOL2 = "Hg5Ja55T5wESq4vyFoiVCMeHXtGyVA69X2UHq8hgpump";
const CA_EVM = "0x12d834f0780c367909319c73f42310dc0b201e18";

// ---------------------------------------------------------------------------
console.log("[1] ekstrakSebut — ticker, CA, tebakan chain");
{
  const a = ekstrakSebut(`$Bonk - CA: ${CA_SOL} ape in now`);
  harap(a.ticker.length === 1 && a.ticker[0] === "BONK", `cashtag $Bonk → BONK (${a.ticker.join(",")})`);
  harap(a.ca.length === 1 && a.ca[0] === CA_SOL, `CA Solana terbaca (${a.ca.join(",")})`);
  harap(a.chain === "solana", `chain ditebak solana (${a.chain})`);

  const b = ekstrakSebut(`new four.meme gem ${CA_EVM} $PEPE2 lfg`);
  harap(b.ca.length === 1 && b.ca[0] === CA_EVM.toLowerCase(), `CA EVM huruf kecil (${b.ca.join(",")})`);
  harap(b.chain === "bsc", `four.meme → bsc (${b.chain})`);
  harap(b.ticker.includes("PEPE2"), "ticker $PEPE2 ikut terbaca");

  const c = ekstrakSebut("just bought more $BTC and $ETH, also $USDC parked");
  harap(c.ticker.length === 0, `cashtag aset besar disaring (${c.ticker.join(",")})`);
  harap(c.ca.length === 0 && c.chain === null, "tanpa CA → chain null");

  const d = ekstrakSebut("aku menuliskan kalimat panjang tanpa alamat kontrak apa pun di dalamnya sama sekali");
  harap(d.ca.length === 0, `kata biasa bukan CA (${d.ca.join(",")})`);
  harap(ekstrakSebut("1234567890123456789012345678901234567890").ca.length === 0, "deretan angka bukan CA");
  harap(ekstrakSebut("abcdefghijkmnpqrstuvwxyzabcdefghijkmnpqr").ca.length === 0, "huruf kecil polos 40 char bukan CA");

  const e = ekstrakSebut(`${CA_SOL} dan lagi ${CA_SOL2} lalu ${CA_SOL} sekali lagi`);
  harap(e.ca.length === 2, `dua CA berbeda tanpa duplikat (${e.ca.length})`);

  const f = ekstrakSebut(`live on Robinhood chain now, ${CA_EVM}`);
  harap(f.chain === "robinhood", `kata "Robinhood chain" → robinhood (${f.chain})`);
}

// ---------------------------------------------------------------------------
console.log("[2] uraiRssNitter — feed timeline satu handle");
const RSS_TIMELINE = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"><channel><title>elonmusk / @elonmusk</title>
<item>
  <title>Starlink V5 terminal is in production</title>
  <dc:creator>@elonmusk</dc:creator>
  <description><![CDATA[<p>Starlink V5 terminal is in production</p>]]></description>
  <pubDate>Thu, 17 Sep 2026 04:49:48 GMT</pubDate>
  <link>https://nitter.netbub.com/elonmusk/status/2100447103927353423#m</link>
</item>
<item>
  <title>RT by @elonmusk: gm, $WIF still my top holding CA: ${CA_SOL2}</title>
  <dc:creator>@degenfren</dc:creator>
  <description><![CDATA[<p>gm, $WIF still my top holding<br>CA: ${CA_SOL2}</p>]]></description>
  <pubDate>Thu, 17 Sep 2026 06:03:20 GMT</pubDate>
  <link>https://nitter.netbub.com/degenfren/status/2100465607519207867#m</link>
</item>
<item>
  <title>tanpa pubDate yang sah</title>
  <pubDate>bukan tanggal</pubDate>
  <link>https://nitter.netbub.com/elonmusk/status/999#m</link>
</item>
</channel></rss>`;
{
  const r = uraiRssNitter(RSS_TIMELINE, "elonmusk", "nitter:tes");
  harap(r.length === 2, `item bertanggal sah saja yang dipakai (${r.length}/3)`);
  const a = r[0]!;
  harap(a.tweetId === "2100447103927353423", `tweet_id dari URL (${a.tweetId})`);
  harap(a.waktu === Date.parse("Thu, 17 Sep 2026 04:49:48 GMT"), "waktu = pubDate");
  harap(a.handle === "elonmusk", `handle dari dc:creator (${a.handle})`);
  harap(a.sumber === "nitter:tes", "sumber tercatat");
  harap(!/[<>]/.test(a.teks) && a.teks.startsWith("Starlink"), `teks bersih tanpa tag (${a.teks.slice(0, 40)})`);
  const b = r[1]!;
  harap(b.handle === "degenfren", `retweet → penulis asli (${b.handle})`);
  harap(b.ca.includes(CA_SOL2), `CA di dalam retweet terbaca (${b.ca.join(",")})`);
  harap(b.ticker.includes("WIF"), "ticker $WIF terbaca");
}

console.log("[3] uraiRssNitter — feed pencarian (/search/rss), penulis dari URL");
const RSS_CARI = `<rss><channel>
<item>
  <title>Old $BONK scan, SELL at $383.5M. ${CA_SOL}</title>
  <pubDate>Thu, 17 Sep 2026 03:58:58 GMT</pubDate>
  <link>https://nitter.netbub.com/jethalal_gada1/status/2100380000000000001#m</link>
</item>
</channel></rss>`;
{
  const r = uraiRssNitter(RSS_CARI, "(cari)", "nitter-cari:tes");
  harap(r.length === 1 && r[0]!.handle === "jethalal_gada1", `handle disimpulkan dari URL (${r[0]?.handle})`);
  harap(r[0]!.ca.includes(CA_SOL), "CA di hasil pencarian terbaca");
}

console.log("[4] teks dipotong 280 karakter");
{
  const panjang = "a".repeat(400);
  const r = uraiRssNitter(`<rss><channel><item><title>${panjang}</title><pubDate>Thu, 17 Sep 2026 03:58:58 GMT</pubDate><link>https://n/x/status/12345#m</link></item></channel></rss>`, "x", "tes");
  harap(r[0]!.teks.length === 280, `teks 400 char → 280 (${r[0]?.teks.length})`);
}

console.log("[5] uraiSindikasi — __NEXT_DATA__ X (cadangan)");
const SINDIKASI = `<html><body><script id="__NEXT_DATA__" type="application/json">${JSON.stringify({
  props: { pageProps: { timeline: { entries: [
    { type: "tweet", content: { tweet: { id_str: "2100447103927353423", created_at: "Tue Sep 15 14:59:05 +0000 2026", full_text: `looking at $MOODENG ${CA_SOL2} on solana`, permalink: "/kolx/status/2100447103927353423", user: { screen_name: "KolX" } } } },
    { type: "tweet", content: {} },
  ] } } },
})}</script></body></html>`;
{
  const r = uraiSindikasi(SINDIKASI, "kolx");
  harap(r.length === 1, `entri tanpa tweet dilewati (${r.length})`);
  harap(r[0]!.handle === "kolx", `handle huruf kecil (${r[0]?.handle})`);
  harap(r[0]!.sumber === "sindikasi" && r[0]!.url === "https://x.com/kolx/status/2100447103927353423", "sumber + URL x.com");
  harap(r[0]!.ca.includes(CA_SOL2) && r[0]!.chain === "solana", "CA + chain dari teks sindikasi");
  harap(uraiSindikasi("<html>tanpa next data</html>", "kolx").length === 0, "HTML tanpa __NEXT_DATA__ → kosong");
}

console.log(gagal === 0 ? "\nSEMUA UJI LULUS" : `\n${gagal} UJI GAGAL`);
process.exit(gagal === 0 ? 0 : 1);
