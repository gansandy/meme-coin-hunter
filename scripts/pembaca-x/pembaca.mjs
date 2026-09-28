// PEMBACA X TANPA CLAUDE (28 Sep 2026, perintah laptop P4) — server browser (1 CPU / 1 GB). Dijalankan timer systemd tiap
// 10–15 mnt sebagai user `peramban`; memakai Chrome yang SUDAH login X (boss login sekali lewat noVNC) lewat CDP 127.0.0.1:9222.
// HANYA MEMBACA: tanpa like/follow/post/klik. Data diambil dari respons GraphQL X yang dimuat halaman (UserTweets, SearchTimeline) —
// teks, waktu, dan profil penulis (followers/following/tweets/tanggal dibuat) tanpa menebak dari tampilan.
//   a) timeline handle kolCall.handle bot → posting baru → bot `kol-masuk` (src2/alat/kol-call-masuk.ts)
//   b) antrean x_riset_antre (bot `xriset-antre`) → pencarian live CA & $TICKER → bot `xriset-hasil` (format B x-riset.ts)
//   c) cuitan tokoh (elonmusk, realDonaldTrump, …) → bot `tokoh-masuk` (src2/alat/x-tokoh-masuk.ts, tabel x_tokoh)
// Satu tab bergilir (tab pertama Chrome, tidak membuka tab baru), gambar/video diblokir selama berjalan (hemat RAM), jeda acak
// 6–14 dtk antar halaman, maks ±10 halaman per putaran. X menantang login → BERHENTI, tandai, cek ulang paling cepat 60 mnt.
// Pengiriman ke bot lewat SSH kunci perintah-paksa (src2/alat/pembaca-masuk.sh); gagal kirim → antre di /var/lib/pembaca-x/keluar.
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { ambilJson, SesiCdp } from "./cdp.mjs";

const MENIT = 60_000, JAM = 60 * MENIT;
const KONFIG_BAKU = {
  devtools: "http://127.0.0.1:9222",
  botHost: "100.79.160.47",
  kunciBot: "/home/peramban/.ssh/pembaca_bot",
  knownHostsBot: "/home/peramban/.ssh/known_hosts_bot",
  dirData: "/var/lib/pembaca-x",
  tokoh: ["elonmusk", "realDonaldTrump", "cz_binance", "toly", "saylor", "nvidia", "WhiteHouse", "a1lon9"],
  handleCadangan: [],
  perPutaran: { kol: 4, tokoh: 3, riset: 2 },
  jedaMs: [6_000, 14_000],
  cekLoginUlangMs: 60 * MENIT,
  maksTweetPerHandle: 20,
};
// 29 Sep: timeline profil kini lewat operasi `UserOriginalsTimeline` (dulu `UserTweets`) → pola dibuat umum: operasi apa pun
// yang namanya berakhiran Tweets/Timeline (UserTweets, UserOriginalsTimeline, SearchTimeline, …). Isi tetap disaring tweetDariGraphql.
export const POLA_GRAPHQL = /\/i\/api\/graphql\/[^/]+\/\w*(Tweets|Timeline)\w*(\?|$)/;
const BLOKIR = ["*.jpg*", "*.jpeg*", "*.png*", "*.webp*", "*.gif*", "*.mp4*", "*.m3u8*", "*video.twimg.com*", "*pbs.twimg.com/media*", "*.woff*"];

// ---------------------------------------------------------------------------------------------------------------------
// FUNGSI MURNI (diuji di uji-pembaca.mjs)
// ---------------------------------------------------------------------------------------------------------------------
/** Format waktu klasik X ("Sat Sep 28 02:50:37 +0000 2026") → ISO; null bila tak terbaca. */
export function waktuIso(s) {
  if (typeof s !== "string") return null;
  const m = s.match(/^\w{3} (\w{3}) (\d{1,2}) (\d{2}:\d{2}:\d{2}) ([+-]\d{4}) (\d{4})$/);
  const t = m ? Date.parse(`${m[2]} ${m[1]} ${m[5]} ${m[3]} GMT${m[4]}`) : Date.parse(s);
  return Number.isFinite(t) ? new Date(t).toISOString() : null;
}

/** Semua tweet di satu respons GraphQL X (penelusuran rekursif; bentuk lama & baru: screen_name di user.core atau user.legacy). */
export function tweetDariGraphql(json) {
  const out = new Map();
  const jalan = (o, d) => {
    if (!o || typeof o !== "object" || d > 60) return;
    if (Array.isArray(o)) { for (const x of o) jalan(x, d + 1); return; }
    const leg = o.legacy;
    const user = o.core?.user_results?.result;
    if (leg && typeof leg.full_text === "string" && user && (o.rest_id || leg.id_str)) {
      const id = String(o.rest_id ?? leg.id_str);
      const ul = user.legacy ?? {};
      const username = user.core?.screen_name ?? ul.screen_name;
      const teks = o.note_tweet?.note_tweet_results?.result?.text ?? leg.full_text;
      const waktu = waktuIso(leg.created_at);
      if (/^\d{5,25}$/.test(id) && typeof username === "string" && waktu && !out.has(id)) {
        out.set(id, {
          id, teks, waktu, retweet: !!leg.retweeted_status_result || /^RT @/.test(leg.full_text),
          penulis: {
            // 29 Sep: X memindahkan angka profil ke relationship_counts / tweet_counts (legacy kosong) — baca keduanya
            username, followers: angka(ul.followers_count ?? user.relationship_counts?.followers),
            following: angka(ul.friends_count ?? user.relationship_counts?.following), tweets: angka(ul.statuses_count ?? user.tweet_counts?.tweets),
            dibuat: waktuIso(user.core?.created_at ?? ul.created_at),
          },
        });
      }
    }
    for (const k of Object.keys(o)) jalan(o[k], d + 1);
  };
  jalan(json, 0);
  return [...out.values()];
}
const angka = (v) => (Number.isInteger(v) && v >= 0 ? v : null);

/** Tweet milik `handle` (bukan retweet), lebih baru dari `idTerakhir` (bandingan BigInt), terbaru dulu, maks n. */
export function saringBaru(tweets, handle, idTerakhir, n = KONFIG_BAKU.maksTweetPerHandle) {
  const h = handle.toLowerCase();
  const batas = idTerakhir && /^\d+$/.test(idTerakhir) ? BigInt(idTerakhir) : 0n;
  return tweets.filter((t) => t.penulis.username.toLowerCase() === h && !t.retweet && BigInt(t.id) > batas)
    .sort((a, b) => (BigInt(b.id) > BigInt(a.id) ? 1 : -1)).slice(0, n);
}

/** Halaman menantang login? (URL alur login/akses akun, atau tombol login tampil). */
export function tantangan(href, adaTombolLogin) {
  // 28 Sep: X memakai alur baru /i/jf/onboarding/web?…mode=login — dulu lolos, pembaca terus jalan tanpa login (0 tweet)
  if (/\/(i\/flow\/login|login|account\/access|i\/flow\/signup|i\/jf\/onboarding)\b/.test(href ?? "") || /[?&]mode=login\b/.test(href ?? "")) return `URL ${href}`;
  if (adaTombolLogin) return "tombol login tampil (belum login / sesi habis)";
  return null;
}

/** n anggota bergilir mulai idx. */
export function giliran(daftar, idx, n) {
  if (!daftar.length) return { pilih: [], idxBaru: 0 };
  const pilih = [];
  for (let i = 0; i < Math.min(n, daftar.length); i++) pilih.push(daftar[(idx + i) % daftar.length]);
  return { pilih, idxBaru: (idx + pilih.length) % daftar.length };
}

/** Item hasil riset format B untuk src2/alat/x-riset.ts hasil. */
export function itemRiset(ca, dicari, sumber, tweets) {
  return {
    ca, dicari, sumber,
    tweets: tweets.slice(0, 500).map((t) => ({ id: t.id, teks: t.teks.slice(0, 2000), waktu: t.waktu, penulis: t.penulis })),
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// KEADAAN, ANTREAN KELUAR, KIRIM KE BOT
// ---------------------------------------------------------------------------------------------------------------------
const log = (...a) => console.log(new Date().toISOString(), ...a);
const tidur = (ms) => new Promise((r) => setTimeout(r, ms));
const acak = ([a, b]) => a + Math.floor(Math.random() * (b - a));

function muatKonfig() {
  try { return { ...KONFIG_BAKU, ...JSON.parse(fs.readFileSync("/etc/pembaca-x/pembaca.json", "utf8")) }; } catch { return KONFIG_BAKU; }
}
function muatKeadaan(k) {
  try { return JSON.parse(fs.readFileSync(path.join(k.dirData, "keadaan.json"), "utf8")); } catch { return { idTerakhir: {}, giliranKol: 0, giliranTokoh: 0, tantangan: null, cekLoginPada: 0 }; }
}
function simpanKeadaan(k, s) {
  const f = path.join(k.dirData, "keadaan.json");
  fs.writeFileSync(`${f}.tmp`, JSON.stringify(s, null, 1)); fs.renameSync(`${f}.tmp`, f);
}

/** Panggil gerbang bot (perintah-paksa). null = gagal (kunci belum dipasang di bot / jaringan). */
function bot(k, subperintah, input) {
  if (!fs.existsSync(k.kunciBot)) return null;
  const r = spawnSync("ssh", ["-i", k.kunciBot, "-o", "BatchMode=yes", "-o", "StrictHostKeyChecking=yes", "-o", `UserKnownHostsFile=${k.knownHostsBot}`,
    "-o", "ConnectTimeout=20", `root@${k.botHost}`, subperintah], { input: input ?? "", encoding: "utf8", timeout: 180_000 });
  if (r.status !== 0 && !(subperintah === "xriset-hasil" && r.status === 2)) { log(`bot ${subperintah} gagal (kode ${r.status}): ${(r.stderr || "").trim().slice(0, 200)}`); return null; }
  return r.stdout;
}

function antreKeluar(k, jenis, data) {
  if (!data.length) return;
  const dir = path.join(k.dirData, "keluar");
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, `${jenis}-${Date.now()}.json`), JSON.stringify(data));
}

/** Kirim semua antrean keluar; basi dibuang (riset > 2 jam ditolak bot; lainnya > 24 jam). */
function kirimKeluar(k) {
  const dir = path.join(k.dirData, "keluar");
  if (!fs.existsSync(dir)) return;
  const sub = { kol: "kol-masuk", tokoh: "tokoh-masuk", riset: "xriset-hasil" };
  for (const f of fs.readdirSync(dir).sort()) {
    const [jenis, ts] = f.replace(/\.json$/, "").split("-");
    const umur = Date.now() - Number(ts);
    if (!sub[jenis] || umur > (jenis === "riset" ? 2 * JAM : 24 * JAM)) { fs.rmSync(path.join(dir, f)); log(`keluar ${f} dibuang (basi/tak dikenal)`); continue; }
    const out = bot(k, sub[jenis], fs.readFileSync(path.join(dir, f), "utf8"));
    if (out === null) { log(`keluar ${f} tertahan (gerbang bot belum bisa dipakai)`); return; }
    log(`terkirim ${f}: ${out.trim().slice(0, 300)}`);
    fs.rmSync(path.join(dir, f));
  }
}

// ---------------------------------------------------------------------------------------------------------------------
// CHROME
// ---------------------------------------------------------------------------------------------------------------------
export class Tantangan extends Error {}

export async function bukaChrome(k) {
  const target = (await ambilJson(`${k.devtools}/json/list`)).filter((t) => t.type === "page" && t.webSocketDebuggerUrl);
  if (!target.length) throw new Error("tidak ada tab Chrome (layanan chrome-x mati?)");
  const s = await SesiCdp.sambung(target[0].webSocketDebuggerUrl);
  const tangkap = new Map();
  let hasil = [];
  s.on("Network.responseReceived", (p) => { if (POLA_GRAPHQL.test(p.response?.url ?? "")) tangkap.set(p.requestId, p.response.url); });
  s.on("Network.loadingFinished", async (p) => {
    if (!tangkap.has(p.requestId)) return;
    tangkap.delete(p.requestId);
    try {
      const b = await s.kirim("Network.getResponseBody", { requestId: p.requestId });
      hasil.push(...tweetDariGraphql(JSON.parse(b.base64Encoded ? Buffer.from(b.body, "base64").toString("utf8") : b.body)));
    } catch { /* respons hilang dari cache — lewati */ }
  });
  await s.kirim("Network.enable", { maxTotalBufferSize: 20_000_000 });
  await s.kirim("Page.enable");
  await s.kirim("Network.setBlockedURLs", { urls: BLOKIR });
  return {
    async kunjungi(url) {
      hasil = [];
      await s.kirim("Page.navigate", { url });
      const mulai = Date.now();
      let pertama = 0;
      while (Date.now() - mulai < 25_000) {
        await tidur(700);
        if (hasil.length && !pertama) pertama = Date.now();
        if (pertama && Date.now() - pertama > 2_000) break;
        if (Date.now() - mulai > 6_000 && !hasil.length) {
          const c = await s.kirim("Runtime.evaluate", { returnByValue: true,
            expression: `({ href: location.href, login: !!document.querySelector('[data-testid="loginButton"],[data-testid="LoginForm_Login_Button"],[data-testid="signupButton"],a[href="/login"],a[href*="/i/flow/login"],iframe[src*="accounts.google.com/gsi"]') })` });
          const t = tantangan(c.result?.value?.href, c.result?.value?.login);
          if (t) throw new Tantangan(t);
        }
      }
      return hasil;
    },
    async tutup() { try { await s.kirim("Network.setBlockedURLs", { urls: [] }); } catch { /* abaikan */ } s.tutup(); },
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// PUTARAN
// ---------------------------------------------------------------------------------------------------------------------
export async function putaran() {
  const k = muatKonfig();
  fs.mkdirSync(k.dirData, { recursive: true });
  const st = muatKeadaan(k);
  kirimKeluar(k);
  if (st.tantangan && Date.now() - st.cekLoginPada < k.cekLoginUlangMs) { log(`berhenti: X menantang login sejak ${st.tantangan.pada} (${st.tantangan.alasan}) — cek ulang ≥ 60 mnt`); return; }
  st.cekLoginPada = Date.now();
  const c = await bukaChrome(k);
  let halaman = 0, terbacaTimeline = 0;
  const jeda = async () => { if (halaman++) await tidur(acak(k.jedaMs)); };
  try {
    // a) KOL
    let daftarKol = [];
    const kh = bot(k, "kol-handle");
    try { daftarKol = kh ? JSON.parse(kh) : k.handleCadangan.map((h) => ({ handle: h, tweetIdTerakhir: null })); } catch { daftarKol = []; }
    const g1 = giliran(daftarKol, st.giliranKol ?? 0, k.perPutaran.kol);
    st.giliranKol = g1.idxBaru;
    const posting = [];
    for (const { handle, tweetIdTerakhir } of g1.pilih) {
      await jeda();
      const tw = await c.kunjungi(`https://x.com/${encodeURIComponent(handle)}`);
      terbacaTimeline += tw.length;
      const baru = saringBaru(tw, handle, tweetIdTerakhir ?? st.idTerakhir[handle] ?? null);
      for (const t of baru) posting.push({ handle: handle.toLowerCase(), tweetId: t.id, waktu: t.waktu, teks: t.teks, url: `https://x.com/${handle}/status/${t.id}` });
      if (baru[0]) st.idTerakhir[handle] = baru[0].id;
      log(`kol @${handle}: ${tw.length} tweet terbaca, ${baru.length} baru`);
    }
    antreKeluar(k, "kol", posting);
    // c) TOKOH
    const g2 = giliran(k.tokoh, st.giliranTokoh ?? 0, k.perPutaran.tokoh);
    st.giliranTokoh = g2.idxBaru;
    const cuitan = [];
    for (const handle of g2.pilih) {
      await jeda();
      const tw = await c.kunjungi(`https://x.com/${encodeURIComponent(handle)}`);
      terbacaTimeline += tw.length;
      const kunci = `tokoh:${handle}`;
      const baru = saringBaru(tw, handle, st.idTerakhir[kunci] ?? null);
      for (const t of baru) cuitan.push({ handle: handle.toLowerCase(), tweetId: t.id, waktu: t.waktu, teks: t.teks, url: `https://x.com/${handle}/status/${t.id}` });
      if (baru[0]) st.idTerakhir[kunci] = baru[0].id;
      log(`tokoh @${handle}: ${tw.length} tweet terbaca, ${baru.length} baru`);
    }
    antreKeluar(k, "tokoh", cuitan);
    // 29 Sep: "0 tweet di semua timeline" BUKAN bukti belum login (penyebabnya ternyata nama operasi GraphQL X berubah) — hanya
    // dicatat. Tantangan login hanya dari URL onboarding/mode=login atau tombol login (lihat kunjungi).
    if (terbacaTimeline === 0 && g1.pilih.length + g2.pilih.length > 0) log("PERINGATAN: 0 tweet di semua timeline profil — cek nama operasi GraphQL X");
    // b) RISET X (antrean diambil dari bot; tanpa gerbang bot → dilewati)
    const ar = bot(k, `xriset-antre ${k.perPutaran.riset}`);
    let antre = [];
    try { antre = ar ? JSON.parse(ar) : []; } catch { antre = []; }
    const hasilRiset = [];
    for (const a of antre) {
      const dicari = [a.ca, ...(a.ticker ? [`$${String(a.ticker).replace(/^\$/, "")}`] : [])];
      const sumber = [], semua = new Map();
      for (const q of dicari) {
        await jeda();
        const url = `https://x.com/search?q=${encodeURIComponent(q)}&f=live&src=typed_query`;
        sumber.push(url);
        for (const t of await c.kunjungi(url)) semua.set(t.id, t);
      }
      hasilRiset.push(itemRiset(a.ca, dicari, sumber, [...semua.values()]));
      log(`riset ${a.ticker ?? a.ca}: ${semua.size} tweet`);
    }
    antreKeluar(k, "riset", hasilRiset);
    st.tantangan = null;
  } catch (e) {
    if (e instanceof Tantangan) { st.tantangan = { pada: new Date().toISOString(), alasan: e.message }; log(`X MENANTANG LOGIN: ${e.message} — berhenti; boss login lewat noVNC`); }
    else throw e;
  } finally {
    await c.tutup();
    simpanKeadaan(k, st);
  }
  kirimKeluar(k);
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname)) {
  putaran().then(() => process.exit(0)).catch((e) => { log(`GAGAL: ${e?.stack ?? e}`); process.exit(1); });
}
