// x-profil-snapshot.js — deteksi ganti PFP/nama/bio SEBELUM pengumuman (pola @bot Elon, pr6spr 19 Agu).
// CARA PAKAI (per handle, ulangi langkah 1–2 untuk tiap handle di daftar):
//   1) mcp__Claude_Browser__navigate ke https://x.com/<handle>
//   2) tunggu ~1–2 dtk, lalu jalankan skrip ini lewat javascript_tool pada tab yang sama.
//      Edit HANDLE di bawah supaya cocok dengan URL yang baru dibuka (dipakai sebagai kunci localStorage,
//      bukan untuk verifikasi — skrip tetap membaca DOM apa adanya).
// Snapshot disimpan di localStorage TAB X.COM (origin-scoped, bertahan lintas sesi Claude, kunci
// `intel_profil_<handle>`) — panggilan berikutnya otomatis membandingkan dengan snapshot lama.
//
// KELUARAN:
//   { handle, sekarang: {nama,bio,avatar,banner,followers,following,lokasi,url,bergabung},
//     berubah: null (pertama kali) | { field: {lama, baru}, ... } | {} (tidak ada perubahan),
//     snapshotLama: waktu ISO snapshot sebelumnya atau null }
//
// BATASAN:
//   - localStorage per-BROWSER/tab (origin x.com), bukan disimpan di server — hilang bila profil browser
//     berbeda atau cache dibersihkan; jangan andalkan untuk riwayat panjang, hanya "apa yang berubah sejak
//     terakhir saya cek".
//   - followers/following berupa TEKS ringkas X (mis. "241.6M Followers"), bukan angka pasti.
//   - avatar/banner dibandingkan sebagai URL gambar (nama file berubah walau gambarnya mirip = tetap dianggap
//     "berubah"; X mengganti nama file tiap upload baru, jadi ini pas untuk mendeteksi upload baru).

(() => {
  const HANDLE = "elonmusk"; // <-- EDIT sesuai profil yang sedang dibuka

  const primaryCol = document.querySelector('div[data-testid="primaryColumn"]');
  if (!primaryCol) return { error: "primaryColumn tidak ditemukan — pastikan sudah di halaman profil x.com/<handle>" };

  const nameEl = primaryCol.querySelector('div[data-testid="UserName"]');
  const bioEl = primaryCol.querySelector('div[data-testid="UserDescription"]');
  const avatarImg = primaryCol.querySelector('img[src*="profile_images"]');
  const bannerA = primaryCol.querySelector('a[href$="/header_photo"]');
  const bannerImg = bannerA ? bannerA.querySelector("img") : null;
  const urlEl = primaryCol.querySelector('[data-testid="UserUrl"]');
  const locEl = primaryCol.querySelector('[data-testid="UserLocation"]');
  const joinLink = Array.from(primaryCol.querySelectorAll("a")).find((a) => /\/about$/.test(a.href));
  const followersLink = Array.from(primaryCol.querySelectorAll("a")).find((a) => /\/verified_followers$/.test(a.href) || /\/followers$/.test(a.href));
  const followingLink = Array.from(primaryCol.querySelectorAll("a")).find((a) => /\/following$/.test(a.href));

  const sekarang = {
    nama: nameEl ? nameEl.innerText.split("\n")[0] : null,
    bio: bioEl ? bioEl.innerText : null,
    avatar: avatarImg ? avatarImg.src : null,
    banner: bannerImg ? bannerImg.src : null,
    followers: followersLink ? followersLink.innerText : null,
    following: followingLink ? followingLink.innerText : null,
    lokasi: locEl ? locEl.innerText : null,
    url: urlEl ? urlEl.innerText : null,
    bergabung: joinLink ? joinLink.innerText : null,
  };

  const KUNCI = `intel_profil_${HANDLE}`;
  let lama = null;
  try {
    const raw = localStorage.getItem(KUNCI);
    lama = raw ? JSON.parse(raw) : null;
  } catch (e) {
    lama = null;
  }

  let berubah = null;
  if (lama) {
    berubah = {};
    for (const k of Object.keys(sekarang)) {
      if (lama.data && lama.data[k] !== sekarang[k]) berubah[k] = { lama: lama.data[k], baru: sekarang[k] };
    }
  }

  try {
    localStorage.setItem(KUNCI, JSON.stringify({ waktu: new Date().toISOString(), data: sekarang }));
  } catch (e) {
    // localStorage penuh/diblokir — tetap kembalikan hasil baca, hanya snapshot tidak tersimpan
  }

  return {
    handle: HANDLE,
    sekarang,
    berubah,
    snapshotLama: lama ? lama.waktu : null,
  };
})();
