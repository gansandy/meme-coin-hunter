// Ambil data tweet katalis tiap posisi np_katalis lewat api.fxtwitter.com (publik, tanpa login) → tweet.json
const fs = require("fs");
const dir = __dirname;
const d = JSON.parse(fs.readFileSync(dir + "/fitur.json", "utf8"));
const cachePath = dir + "/tweet.json";
const cache = fs.existsSync(cachePath) ? JSON.parse(fs.readFileSync(cachePath, "utf8")) : {};
const tunggu = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const ids = new Map();
  for (const o of d) {
    const t = o.tok?.tw || o.np?.twitter || "";
    const m = t.match(/(?:x|twitter)\.com\/([A-Za-z0-9_]+)\/status\/(\d+)/);
    if (m) ids.set(m[2], m[1]);
  }
  let n = 0;
  for (const [id, h] of ids) {
    if (cache[id]) continue;
    try {
      const r = await fetch(`https://api.fxtwitter.com/${h}/status/${id}`, { signal: AbortSignal.timeout(15000) });
      const j = await r.json();
      const tw = j.tweet;
      cache[id] = tw ? { h: tw.author?.screen_name, f: tw.author?.followers, ver: tw.author?.verification?.type ?? null, t: tw.created_timestamp * 1000, v: tw.views, l: tw.likes, rt: tw.retweets, teks: (tw.text || "").slice(0, 140) } : { gagal: j.code };
    } catch (e) { cache[id] = { gagal: String(e).slice(0, 60) }; }
    if (++n % 20 === 0) { fs.writeFileSync(cachePath, JSON.stringify(cache)); process.stdout.write(n + " "); }
    await tunggu(700);
  }
  fs.writeFileSync(cachePath, JSON.stringify(cache));
  console.log("\nselesai", Object.keys(cache).length, "gagal", Object.values(cache).filter((x) => x.gagal).length);
})();
