// UJI PEMBACA X (28 Sep 2026, P4): fungsi murni + UJUNG-KE-UJUNG klien CDP dengan Chromium SUNGGUHAN (headless) melawan server
// HTTP lokal yang meniru respons GraphQL X dan halaman login — tanpa menyentuh x.com.
//   node scripts/pembaca-x/uji-pembaca.mjs [path-chrome]
// Tanpa Chromium (argumen/CHROME tidak ada) bagian ujung-ke-ujung dilewati dan dilaporkan.
import http from "node:http";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import { waktuIso, tweetDariGraphql, saringBaru, tantangan, giliran, itemRiset, bukaChrome, Tantangan, POLA_GRAPHQL } from "./pembaca.mjs";
import { frame, buatPengurai } from "./cdp.mjs";

let lulus = 0, gagal = 0;
const uji = (n, ok, d) => { if (ok) { lulus++; console.log(`  ✓ ${n}`); } else { gagal++; console.log(`  ✗ ${n}`, JSON.stringify(d)); } };

// Respons GraphQL tiruan: satu tweet sendiri (bentuk baru: screen_name di user.core), satu retweet, satu note_tweet panjang,
// satu dibungkus TweetWithVisibilityResults, satu quote milik akun lain (bentuk lama: screen_name di legacy).
const user = (sn, baru = true) => ({ rest_id: "9", core: baru ? { screen_name: sn, created_at: "Tue Mar 21 20:50:14 +0000 2006" } : undefined,
  legacy: { ...(baru ? {} : { screen_name: sn, created_at: "Wed Jan 01 00:00:00 +0000 2020" }), followers_count: 1000, friends_count: 10, statuses_count: 500 } });
const tweet = (id, sn, teks, extra = {}) => ({ __typename: "Tweet", rest_id: id, core: { user_results: { result: user(sn, sn !== "lain") } },
  legacy: { id_str: id, full_text: teks, created_at: "Sun Sep 28 02:50:37 +0000 2026", ...extra.legacy }, ...extra.luar });
const gql = { data: { user: { result: { timeline: { timeline: { instructions: [{ entries: [
  { content: { itemContent: { tweet_results: { result: tweet("1971000000000000005", "elonmusk", "gm $DOGE") } } } },
  { content: { itemContent: { tweet_results: { result: tweet("1971000000000000004", "elonmusk", "RT @x: hi", { legacy: { retweeted_status_result: { result: tweet("1971000000000000001", "x", "hi") } } }) } } } },
  { content: { itemContent: { tweet_results: { result: tweet("1971000000000000003", "elonmusk", "pendek…", { luar: { note_tweet: { note_tweet_results: { result: { text: "teks panjang utuh" } } } } }) } } } },
  { content: { itemContent: { tweet_results: { result: { __typename: "TweetWithVisibilityResults", tweet: tweet("1971000000000000002", "elonmusk", "terbungkus") } } } } },
  { content: { itemContent: { tweet_results: { result: tweet("1971000000000000006", "lain", "quote", {}) } } } },
] }] } } } } } };

console.log("== fungsi murni ==");
{
  uji("waktu klasik X → ISO", waktuIso("Sun Sep 28 02:50:37 +0000 2026") === "2026-09-28T02:50:37.000Z", waktuIso("Sun Sep 28 02:50:37 +0000 2026"));
  uji("waktu tak terbaca → null", waktuIso("kemarin") === null && waktuIso(5) === null);
  const tw = tweetDariGraphql(gql);
  const ids = tw.map((t) => t.id).sort();
  uji("semua tweet ditemukan rekursif (termasuk terbungkus & yang di-retweet)", ids.length === 6 && ids.includes("1971000000000000002") && ids.includes("1971000000000000001"), ids);
  const e5 = tw.find((t) => t.id === "1971000000000000005");
  uji("profil penulis bentuk baru (user.core) + angka", e5?.penulis.username === "elonmusk" && e5.penulis.followers === 1000 && e5.penulis.dibuat === "2006-03-21T20:50:14.000Z", e5);
  const baru29 = tweetDariGraphql({ x: { __typename: "Tweet", rest_id: "1971000000000000009", legacy: { full_text: "halo", created_at: "Sun Sep 28 02:50:37 +0000 2026" },
    core: { user_results: { result: { __typename: "User", core: { screen_name: "SMOKENSHIT", created_at: "Fri Nov 12 09:02:11 +0000 2021" },
      relationship_counts: { followers: 2666, following: 989 }, tweet_counts: { tweets: 25196, media_tweets: 4583 } } } } } });
  uji("bentuk user 29 Sep (relationship_counts / tweet_counts, tanpa legacy) → angka profil terbaca",
    baru29[0]?.penulis.followers === 2666 && baru29[0].penulis.following === 989 && baru29[0].penulis.tweets === 25196 && baru29[0].penulis.dibuat === "2021-11-12T09:02:11.000Z", baru29[0]);
  uji("bentuk lama (legacy.screen_name) juga terbaca", tw.find((t) => t.id === "1971000000000000006")?.penulis.username === "lain");
  uji("note_tweet memakai teks panjang utuh", tw.find((t) => t.id === "1971000000000000003")?.teks === "teks panjang utuh");
  const baru = saringBaru(tw, "ElonMusk", "1971000000000000002");
  uji("saring: milik handle, bukan retweet, > id terakhir, terbaru dulu", baru.map((t) => t.id).join() === "1971000000000000005,1971000000000000003", baru.map((t) => t.id));
  uji("saring tanpa id terakhir: semua milik handle non-RT", saringBaru(tw, "elonmusk", null).length === 3);
  uji("tantangan: URL alur login", tantangan("https://x.com/i/flow/login?redirect", false)?.startsWith("URL"));
  uji("tantangan: tombol login tampil", !!tantangan("https://x.com/elonmusk", true));
  uji("tanpa tantangan", tantangan("https://x.com/elonmusk", false) === null);
  uji("pola GraphQL: UserOriginalsTimeline (profil, 29 Sep), UserTweets, SearchTimeline tertangkap",
    ["UserOriginalsTimeline", "UserTweets", "SearchTimeline"].every((op) => POLA_GRAPHQL.test(`https://x.com/i/api/graphql/abc/${op}?variables=1`)));
  uji("pola GraphQL: UserByScreenName / ViewerBadgeCounts / TimelineX palsu di path lain tidak", !POLA_GRAPHQL.test("https://x.com/i/api/graphql/abc/UserByScreenName?v=1")
    && !POLA_GRAPHQL.test("https://x.com/i/api/graphql/abc/ViewerBadgeCounts?v=1") && !POLA_GRAPHQL.test("https://x.com/i/api/1.1/flow/timeline.json"));
  uji("tantangan: alur login baru /i/jf/onboarding (28 Sep, lolos sebelumnya)", !!tantangan("https://x.com/i/jf/onboarding/web?redirect_after_login=%2Fsearch&mode=login", false));
  uji("tantangan: ?mode=login", !!tantangan("https://x.com/apa?mode=login", false));
  const g = giliran(["a", "b", "c", "d", "e"], 3, 3);
  uji("giliran bergulir melingkar", g.pilih.join() === "d,e,a" && g.idxBaru === 1, g);
  const it = itemRiset("So11111111111111111111111111111111111111112", ["x"], ["https://x.com/search?q=x"], tw);
  uji("item riset format B (id, teks, waktu, penulis)", it.tweets.length === 6 && it.tweets[0].penulis && typeof it.tweets[0].waktu === "string");
}

console.log("== WebSocket: bingkai & pengurai ==");
{
  const pesan = [];
  const urai = buatPengurai((op, d) => pesan.push([op, d.toString()]));
  // frame server (tanpa topeng): teks pendek, teks 70 000 byte (panjang 64-bit? tidak — 16-bit), fragmen dua bagian
  const srv = (fin, op, data) => { const b = Buffer.from(data); const len = b.length; const k = len < 126 ? Buffer.from([fin << 7 | op, len]) : Buffer.from([fin << 7 | op, 126, len >> 8, len & 255]); return Buffer.concat([k, b]); };
  const besar = "x".repeat(60_000);
  const aliran = Buffer.concat([srv(1, 1, "halo"), srv(1, 1, besar), srv(0, 1, "ba"), srv(1, 0, "gian")]);
  for (let i = 0; i < aliran.length; i += 777) urai(aliran.subarray(i, i + 777)); // dipotong-potong acak seperti TCP
  uji("pesan pendek, 60 KB, dan fragmen tergabung utuh", pesan.length === 3 && pesan[0][1] === "halo" && pesan[1][1].length === 60_000 && pesan[2][1] === "bagian", pesan.map((p) => p[1].length));
  const f = frame(1, Buffer.alloc(60_000));
  uji("bingkai klien bertopeng, panjang 16-bit (60 000)", (f[1] & 0x80) === 0x80 && (f[1] & 0x7f) === 126 && f.readUInt16BE(2) === 60_000 && f.length === 4 + 4 + 60_000);
  const g = frame(1, Buffer.alloc(70_000));
  uji("bingkai > 65 535 byte memakai panjang 64-bit", (g[1] & 0x7f) === 127 && g.readBigUInt64BE(2) === 70_000n && g.length === 10 + 4 + 70_000);
}

const chrome = process.argv[2] ?? process.env.CHROME;
if (!chrome || !fs.existsSync(chrome)) {
  console.log("== ujung-ke-ujung DILEWATI (Chromium tidak diberikan) ==");
} else {
  console.log("== ujung-ke-ujung: Chromium sungguhan + server tiruan ==");
  const srv = http.createServer((req, res) => {
    if (req.url.startsWith("/i/api/graphql/AbC/UserOriginalsTimeline")) { res.writeHead(200, { "content-type": "application/json" }); res.end(JSON.stringify(gql)); return; }
    if (req.url.startsWith("/gambar.png")) { res.writeHead(200, { "content-type": "image/png" }); res.end("x"); srv.gambar = (srv.gambar ?? 0) + 1; return; }
    if (req.url.startsWith("/profil")) { res.writeHead(200, { "content-type": "text/html" }); res.end(`<img src="/gambar.png"><script>fetch('/i/api/graphql/AbC/UserOriginalsTimeline?variables=1')</script>`); return; }
    if (req.url.startsWith("/dinding")) { res.writeHead(200, { "content-type": "text/html" }); res.end(`<a data-testid="loginButton" href="/login">Masuk</a>`); return; }
    res.writeHead(404); res.end();
  });
  await new Promise((r) => srv.listen(0, "127.0.0.1", r));
  const port = srv.address().port;
  const profil = fs.mkdtempSync(path.join(os.tmpdir(), "uji-pembaca-"));
  const proses = spawn(chrome, ["--headless=new", "--remote-debugging-port=9339", "--remote-debugging-address=127.0.0.1", `--user-data-dir=${profil}`, "--no-first-run", "--no-sandbox", "about:blank"], { stdio: "ignore" });
  try {
    let siap = false;
    for (let i = 0; i < 50 && !siap; i++) { await new Promise((r) => setTimeout(r, 200)); try { siap = (await (await fetch("http://127.0.0.1:9339/json/list")).json()).length > 0; } catch { /* belum */ } }
    uji("Chromium DevTools siap", siap);
    const c = await bukaChrome({ devtools: "http://127.0.0.1:9339" });
    const tw = await c.kunjungi(`http://127.0.0.1:${port}/profil`);
    uji("respons GraphQL tertangkap lewat CDP (Network.getResponseBody) & diurai", tw.length === 6 && tw.some((t) => t.id === "1971000000000000005"), tw.length);
    uji("gambar diblokir selama pembacaan (Network.setBlockedURLs)", !srv.gambar, srv.gambar);
    let t = null;
    try { await c.kunjungi(`http://127.0.0.1:${port}/dinding`); } catch (e) { t = e; }
    uji("dinding login → Tantangan (berhenti)", t instanceof Tantangan && /tombol login/.test(t.message), String(t));
    await c.tutup();
  } finally {
    const keluar = new Promise((r) => proses.once("exit", r));
    proses.kill("SIGKILL");
    await Promise.race([keluar, new Promise((r) => setTimeout(r, 3000))]);
    srv.close();
    // 29 Sep: di server, anak proses Chrome masih menulis ke profil sesaat → ENOTEMPTY; coba ulang, sisa di /tmp tidak menggagalkan uji
    try { fs.rmSync(profil, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 }); } catch (e) { console.log(`  (profil uji tertinggal: ${profil} — ${e.code})`); }
  }
}

console.log(`\n${lulus} lulus, ${gagal} gagal`);
process.exit(gagal ? 1 : 0);
