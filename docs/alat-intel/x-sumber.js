// x-sumber.js — siapa pertama membicarakan CA/ticker/nama ini di X, dan apakah kebanyakan spam bot.
// CARA PAKAI (dua langkah, navigate BUKAN JavaScript jadi harus dipisah dari eksekusi skrip):
//   1) mcp__Claude_Browser__navigate ke:
//      https://x.com/search?q=<KUERI URL-encoded>&src=typed_query&f=live
//      (pakai CA persis, atau "$TICKER", atau nama token/proyek di antara tanda kutip)
//   2) tunggu ~1–2 dtk lalu jalankan skrip ini lewat mcp__Claude_Browser__javascript_tool pada tab yang sama.
// Edit KUERI di bawah supaya cocok dengan yang dipakai di langkah navigate (hanya untuk dicatat di keluaran,
// skrip TIDAK melakukan navigate sendiri).
//
// KELUARAN (objek, diserialkan JSON otomatis oleh javascript_tool):
//   { kueri, jumlahTerlihat, postingPertama, adaTerverifikasi, posting: [...10 tertua yang terlihat...] }
//   posting[i]: { jam (ISO), akun, permalink, terverifikasi, teks (<=200 char), botSpam (true/false, alasan) }
//
// BATASAN:
//   - Hanya membaca yang SUDAH termuat di layar (tab "Latest"/f=live). Untuk >10 posting, scroll dulu manual
//     (computer scroll) baru jalankan skrip lagi — skrip ini tidak auto-scroll (menjaga jeda rate limit X).
//   - Jumlah follower TIDAK tersedia di kartu pencarian X (hanya di halaman profil) — pakai x-profil-snapshot.js
//     untuk akun yang menarik perhatian.
//   - "terverifikasi" = centang biru (bisa dibeli siapa saja), BUKAN bukti tokoh/akun resmi.
//   - Deteksi bot memakai daftar kata kunci umum (join TG/Discord, "claim link", "vote", "listing ID", dst) —
//     heuristik, bisa salah; baca teksnya sendiri untuk kasus meragukan.

(() => {
  const KUERI = "HMD6LV9hj6SdSKF4oTd7dYTVUhVL8MzYvPZYgb7BQSrW"; // <-- EDIT sebelum menjalankan

  const KATA_BOT = [
    "join tg", "join the tg", "join discord", "dm to join", "claim link", "claim your",
    "listing id", "vote", "top 100 leaderboard", "airdrop", "whitelist spot", "limited capacity",
    "presale", "giveaway", "guaranteed", "100x soon", "next 100x", "round for", "private tg",
  ];

  function jadiBotSpam(teks) {
    const t = teks.toLowerCase();
    const cocok = KATA_BOT.filter((k) => t.includes(k));
    return { botSpam: cocok.length > 0, alasan: cocok };
  }

  function parseTweet(a) {
    const timeEl = a.querySelector("time");
    const jam = timeEl ? timeEl.getAttribute("datetime") : null;
    const permalink = timeEl && timeEl.closest("a") ? timeEl.closest("a").href : null;
    const userLink = a.querySelector('div[data-testid="User-Name"] a[role="link"]');
    const akun = userLink ? userLink.href.split("/").filter(Boolean).pop() : null;
    const terverifikasi = !!a.querySelector('svg[data-testid="icon-verified"]');
    const textEl = a.querySelector('div[data-testid="tweetText"]');
    const teksPenuh = textEl ? textEl.innerText : "";
    const { botSpam, alasan } = jadiBotSpam(teksPenuh);
    return { jam, akun, permalink, terverifikasi, teks: teksPenuh.slice(0, 200), botSpam, alasanBot: alasan };
  }

  const arts = Array.from(document.querySelectorAll('article[data-testid="tweet"]'));
  const posting = arts.slice(0, 10).map(parseTweet);
  const terurutLama = [...posting].filter((p) => p.jam).sort((a, b) => new Date(a.jam) - new Date(b.jam));

  return {
    kueri: KUERI,
    jumlahTerlihat: arts.length,
    postingPertama: terurutLama[0] || null,
    adaTerverifikasi: posting.some((p) => p.terverifikasi && !p.botSpam),
    posting,
    catatan: "hanya yang termuat di layar tab Latest; scroll manual untuk lebih banyak",
  };
})();
