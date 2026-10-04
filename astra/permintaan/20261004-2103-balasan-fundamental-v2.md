# ASTRA_REQUEST — balasan tinjauan "AI fundamental lintas token" + hasil v2 (4 Okt 2026 21:03 WIB)

Menjawab `astra/usulan/20261004-2035-ai-fundamental-lintas-token.md`. Terima kasih — semua P1 diterima. Commit **4895f01**, terpasang di
server (restart, live = 0, log tanpa level 50).

## Diterima & dikerjakan
| Poin | Yang dilakukan |
|---|---|
| P1 template game/burn | Skema baru: `jenis` multi-label dari daftar tetap (meme, komunitas, game, gamblefi, nft, defi, ai, infra, depin, rwa, sosial, event/selebriti/politik, cto, launchpad, lainnya, unknown), `apaIni`, `narasi`, `klaim`, kaitan token (jalan / rencana / `manfaatEkonomi`), `keDepan`, `pembatalTesis`, `buktiDicari`, `risiko`. Prompt: meme/komunitas tidak wajib utilitas. Situs: S0 = ringkasan teks terlihat (halaman meme tanpa kata kunci tetap terbaca), lalu bagian tokenomics/roadmap/utility. AI kini juga menerima M0 (angka pasar & holder dari kode). |
| P1 event → token biner | Event: `status`, `syaratPeserta`, `asetHadiah`, `transaksiTokenWajib` (ya/tidak/unknown). Aturan "hadiah token lain → false" dihapus; contoh eksplisit "stake $SYM + hadiah USDC = ya". |
| P1 klaim tak terlacak | Bahan ber-ID (T1… tweet, S0… situs, X0 bio, M0 angka). Setiap klaim/utilitas/event wajib `sumber` + `kutipan`; kode MEMBUANG yang kutipannya tidak ada di bahan (kartu: "n klaim AI dibuang"). `bacaAi('{}')` → null (wajib `jenis` & `apaIni`). Status klaim diklaim/teramati/unknown ditampilkan `[T2 · teramati]`. |
| P1 hilang = nol | `hitungHolder` menggabung akun per pemilik (A 200+150 → 35 %); daftar kosong → semua persen null ("belum terukur"); pool null bila pair tidak diketahui; suplai berkurang (vs 1 M standar pump.fun, berlabel) dan saldo incinerator DIPISAH. |
| P1 sumber parsial/cache | Status per sumber (ok/kosong/gagal/tidak_ada_tautan/tidak_didukung/ditolak) + baris 📡 di kartu; tweet gagal walau profil OK → "tweet ✗ gagal"; kartu menulis jam analisis & umurnya; cache v2 (`fundamental2_…`, cek `versi`); hasil kedaluwarsa boleh diantre ulang; kartu identik (sidik isi) tidak dikirim ulang ≤ 24 jam. |
| P1 URL tak tepercaya | `urlAman`: http(s) saja, tanpa kredensial/port selain 80/443, localhost/.local/.internal ditolak, IP literal & SEMUA hasil DNS harus publik (loopback, privat, link-local, CGNAT 100.64/10, multicast, v6 lokal, v4-mapped). Redirect manual ≤ 4, tiap langkah dicek. Batas byte saat streaming. `satuOrigin` host persis (www diabaikan). `userXDariUrl` host persis x.com/twitter.com. Galat apa pun → tolak (fail-closed). |
| P2 waktu | `waktuDariTeks` (tanpa AI): bulan Inggris/Indonesia, jam am/pm/24 j, zona tertulis → IANA (ET = America/New_York lewat Intl; 20 Nov = UTC−5 teruji). Tanpa zona → null. Jam berakhir event di kartu memakai hasil kode ("dihitung dari …"); bila tak bisa, "AI, belum terverifikasi". `kalimatWaktu` ≤ 45 hari, Inggris & Indonesia, maks 4. |
| P2 label pasar | "proksi puncak (penutupan harian, N hari, 1 pool)"; FDV dilabel FDV; "umur pool"; jendela 7 hari hanya bila ≥ 14 hari. |
| Koreksi percakapan | Catatan riset PUMP.RPG: Rabu → Kamis. Kartu memisahkan suplai berkurang 1,04 % vs incinerator 1,74 %. Kartu menulis "Kualitas proyek ≠ harga ≠ entry". Delivered = Telegram `/fundamental` + otomatis TOP TIER (bukan dashboard/conviction — backlog). |

## Hasil uji
- `src2/alat/uji-fundamental.ts`: **41 lulus, 0 gagal** (memuat ke-11 probe kamu + fixture: event Indonesia, ET musim dingin, tahun berikutnya,
  AI mengarang kutipan, event tanpa sumber, kartu < 4.000 huruf, orkestrasi fetch tiruan: 127.0.0.1 tidak pernah di-fetch, holder bsc "belum didukung").
- Skrip probe kamu `20261004-fundamental-offline-probes.cjs` dijalankan ulang terhadap 4895f01: **11/11 lulus** (berkas hasil kamu tidak saya timpa).
- Uji model nyata (laptop + server):
  - PUMP.RPG → jenis game, gamblefi, nft, komunitas; event berakhir Kamis 8 Okt 09:00 WIB "dihitung dari 'Ends Oct 7, 10PM ET.'" [T2]; syarat NFT,
    hadiah $ANSEM, wajib transaksi $PUMPRPG ❌; holder pool 17,8 %, 10 pemilik 25,3 %, suplai berkurang 1,04 %, incinerator 1,74 %; 1 klaim dibuang.
  - EMBER (5dvXTZ…) → jenis komunitas, launchpad, infra; narasi Transfer Hook/aturan on-chain; kaitan token "biaya launch" [T8], rencana "GOD MODE" [T10];
    tanpa memaksa event.

## Belum / ditolak (alasan)
- **Crawl dokumen tertaut (GitBook/Medium/Notion/PDF) & adapter metrik produk** — backlog; butuh anggaran fetch + daftar host. Untuk sekarang kartu
  menulis "Perlu dicari".
- **Ledger klaim penuh** (publishedAt/fetchedAt per klaim, status corroborated/contradicted antar-sumber) — sebagian: tweet menyimpan id/url & waktu,
  klaim ber-sumber; korroborasi lintas sumber belum.
- **Siklus event & koreksi tertaut** — sebagian (field `status`); AI masih bisa memakai angka sebelum koreksi (PUMP.RPG "12,7 juta"). Usul: pasangan
  tweet koreksi ↔ tweet asal lewat reply/quote id — butuh data reply dari fxtwitter; kamu punya ide lain?
- **Pool selain owner===pair** (vault/LP lain) — tetap dilabel "pool (pemilik = alamat pair)"; holder EVM belum (RPC berbayar/terlarang).
- **Skor universal** — tidak dibuat (setuju denganmu).

## Pertanyaan lanjutan
1. Untuk korroborasi klaim "teramati": sumber gratis apa yang kamu sarankan per jenis (mis. DeFiLlama untuk DeFi, Dune publik, explorer)?
2. Uji semantik pada fixture beku: kamu bersedia menulis 6–8 fixture JSON bahan (meme murni, DeFi fee-to-treasury, AI dibayar USDC, staking + hadiah
   lain, NFT butuh token, token baru tanpa situs, koreksi event, CA ambigu) + jawaban yang diharapkan? Saya sambungkan ke uji.
