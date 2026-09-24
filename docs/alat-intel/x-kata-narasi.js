// x-kata-narasi.js — "attention arbitrage" (tradinghoex/PDF §15): kata/frasa apa yang TIBA-TIBA naik di
// timeline Following, dibanding baseline putaran sebelumnya. Sumber ide $TRILLIONS (Plasma), narasi katalis §3.
// CARA PAKAI:
//   1) mcp__Claude_Browser__navigate ke https://x.com/home (pastikan tab "Following" aktif — klik bila perlu,
//      navigate tidak memilih tab; skrip TIDAK mengklik tab supaya tidak mengubah preferensi tampilan akun).
//   2) jalankan skrip ini langsung (skrip men-scroll SENDIRI di dalam halaman lewat window.scrollBy — tidak
//      perlu computer scroll terpisah).
// Baseline kata disimpan di localStorage tab x.com (kunci intel_kata_narasi_baseline) — panggilan berikutnya
// otomatis membandingkan dan mengembalikan kata yang frekuensinya naik PALING CEPAT (dinormalisasi per total
// kata, bukan hitungan mentah, supaya adil terhadap jumlah tweet yang berbeda tiap putaran).
//
// KELUARAN:
//   { totalTweet, tweetDalamWindowJam, naikCepat: [{frasa, sekarang, sebelum, delta, contoh}], pertamaKali }
//
// BATASAN:
//   - Hanya tab "Following" yang harus sudah aktif (skrip tidak mengklik tab apa pun di X — permintaan pemilik).
//   - Window "2-6 jam terakhir": skrip mengambil SEMUA tweet yang termuat lewat scroll (maks 6× @ ~1400px),
//     lalu HANYA memakai yang datetime-nya <= 6 jam untuk hitungan kata (tweet lebih tua dibuang, bukan error).
//   - Frasa 1-3 kata, huruf kecil, tanda baca dibuang; stopword Inggris/Indonesia/umum-kripto umum saja —
//     daftar tidak lengkap, kata baru yang aneh bisa lolos sebagai noise.
//   - Baseline per-BROWSER (localStorage), bukan riwayat panjang tersimpan — bandingkan hanya dengan putaran
//     SEBELUMNYA yang dijalankan dari browser yang sama.

(async () => {
  const MAKS_SCROLL = 6;
  const JAM_WINDOW = 6;

  const STOPWORD = new Set([
    "the","a","an","and","or","but","is","are","was","were","be","been","being","to","of","in","on","at","for",
    "with","this","that","it","its","i","you","he","she","they","we","my","your","our","their","as","by","from",
    "not","no","so","if","just","will","would","can","could","should","do","does","did","have","has","had",
    "what","when","where","who","how","why","up","out","about","into","over","after","than","then","now","get",
    "got","go","going","like","one","two","yang","dan","di","ke","dari","untuk","dengan","ini","itu",
    "yg","ga","gak","nggak","aja","juga","udah","sudah","saya","kamu","kita","dia","mereka","akan","bisa",
    "ada","tidak","kalau","karena","atau","tapi","masih","lagi","banget","coin","token","sol","solana","btc",
    "eth","crypto","memecoin","meme","buy","sell","chart","market","cap","mc","pump","price","new","trading",
    "trade","project","community","holders","holder","volume",
  ]);

  function tokenize(teks) {
    return teks
      .toLowerCase()
      .replace(/https?:\/\/\S+/g, " ")
      .replace(/[^a-z0-9$#\s]/g, " ")
      .split(/\s+/)
      .filter((w) => w.length >= 3 && !STOPWORD.has(w));
  }

  function ngrams(tokens, n) {
    const out = [];
    for (let i = 0; i + n <= tokens.length; i++) out.push(tokens.slice(i, i + n).join(" "));
    return out;
  }

  const seen = new Map();
  function kumpulkan() {
    const arts = Array.from(document.querySelectorAll('article[data-testid="tweet"]'));
    for (const a of arts) {
      const timeEl = a.querySelector("time");
      const permalink = timeEl && timeEl.closest("a") ? timeEl.closest("a").href : null;
      if (!permalink || seen.has(permalink)) continue;
      const jam = timeEl ? timeEl.getAttribute("datetime") : null;
      const textEl = a.querySelector('div[data-testid="tweetText"]');
      const teks = textEl ? textEl.innerText : "";
      seen.set(permalink, { jam, teks });
    }
  }

  kumpulkan();
  for (let i = 0; i < MAKS_SCROLL; i++) {
    window.scrollBy(0, 1400);
    await new Promise((r) => setTimeout(r, 450));
    kumpulkan();
  }

  const batasWaktu = Date.now() - JAM_WINDOW * 3600_000;
  const tweetDalamWindow = Array.from(seen.values()).filter((t) => t.jam && new Date(t.jam).getTime() >= batasWaktu && t.teks);

  const freq = new Map();
  const contohFrasa = new Map();
  let totalKata = 0;
  for (const t of tweetDalamWindow) {
    const tokens = tokenize(t.teks);
    totalKata += tokens.length;
    for (const n of [1, 2, 3]) {
      for (const g of ngrams(tokens, n)) {
        freq.set(g, (freq.get(g) || 0) + 1);
        if (!contohFrasa.has(g)) contohFrasa.set(g, t.teks.slice(0, 180));
      }
    }
  }

  const KUNCI = "intel_kata_narasi_baseline";
  let baseline = null;
  try {
    const raw = localStorage.getItem(KUNCI);
    baseline = raw ? JSON.parse(raw) : null;
  } catch (e) {}

  const totalKataLama = baseline ? baseline.totalKata || 1 : 1;
  const naik = [];
  for (const [frasa, n] of freq.entries()) {
    if (n < 2) continue; // buang kemunculan tunggal (noise)
    const rateSekarang = n / Math.max(totalKata, 1);
    const nLama = baseline && baseline.freq ? baseline.freq[frasa] || 0 : 0;
    const rateLama = nLama / totalKataLama;
    naik.push({ frasa, sekarang: n, sebelum: nLama, delta: rateSekarang - rateLama, contoh: contohFrasa.get(frasa) });
  }
  naik.sort((a, b) => b.delta - a.delta);

  try {
    const freqObj = Object.fromEntries(freq.entries());
    localStorage.setItem(KUNCI, JSON.stringify({ waktu: new Date().toISOString(), totalKata, freq: freqObj }));
  } catch (e) {}

  return {
    totalTweet: seen.size,
    tweetDalamWindowJam: tweetDalamWindow.length,
    pertamaKali: !baseline,
    naikCepat: naik.slice(0, 15),
  };
})();
