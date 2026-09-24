# Studi: token tiruan pasca-tweet tokoh besar — siapa menang, apa pembedanya di menit-menit awal

Sumber: GMGN same-origin fetch (`search_v3`, `token_candles`, `dev_created_tokens`) via browser tab terpisah, 24 Sep 2026. Data mentah: `studi-token-katalis.json`. **Batasan penting dibaca dulu di bagian akhir** — hasil `search_v3` bukan daftar kronologis lengkap, hanya token teratas menurut relevansi/ATH, jadi "jumlah token tiruan" di bawah ini adalah batas bawah, bukan sensus lengkap.

## Kasus 1 — Elon Musk: "K2 economy" / Kardashev / Kitty II + CUMROCKET

Klaster inti lahir dalam ~28 menit (unix 1790230721–1790232435).

| Token | Lahir (menit rel.) | Launchpad | Twitter link | Holder | ATH ($) | Harga menit-5/15/30 vs ATH |
|---|---|---|---|---|---|---|
| Kitty II (stonkfun) — **lahir pertama** | 0 | stonkfun | akun KOL pihak ketiga | 3 | 12.4rb | ATH terjadi di **menit 0**, lalu ambruk (menit-5 sudah tinggal 28% dari ATH) |
| **Kitty II (pemenang, K2)** | +5,7 | meteora_virtual_curve | akun KOL @intelligentdog9 (bukan Elon langsung) | 29 | **149rb** | trading hampir berhenti (5 candle saja); ATH menit ke-3, menit-5 sudah ≈97% ATH |
| K2 economy (K2E) | +12,2 | Pump.fun | link tweet Elon langsung | 1 | 3,3rb (gagal) | ATH menit 0, flat setelahnya |
| **CUMROCKET/CUMMIES (pemenang)** | +26,6 | meteora_virtual_curve | link tweet Elon langsung | 28 | **151rb** | ATH menit ke-3, menit-5 ≈95% ATH |
| CUMMIES (pool_fluxbeam, holder=2) | +27,5 | — | — | 2 | 1,44jt (**angka palsu**, dibuang sesuai arahan) | — |

**Pembeda dini yang terlihat:** bukan "lahir pertama" (yang pertama lahir malah kolaps di menit 0), bukan link tweet Elon langsung (K2E dapat link asli tapi mati; dua pemenang malah dari repost akun KOL/orang lain). Yang membedakan: **launchpad meteora_virtual_curve + holder tumbuh ke puluhan dalam menit pertama** — kedua pemenang sama-sama meteora_virtual_curve dengan holder 28–29, sedangkan yang mati holder 1–3. ATH untuk kedua pemenang terjadi **di menit ke-3**, dan harga di menit-5 sudah 95–97% dari ATH — jadwal riset 15 menit **sudah terlambat**.

## Kasus 2 — Trump: "Super Intelligence" (SI)

Klaster inti lahir dalam ~9 menit (unix 1790222838–1790223375), semua repost komunitas X, bukan link tweet Trump langsung.

| Token | Lahir (menit rel.) | Launchpad | Holder | KOL | ATH ($) | Catatan candle |
|---|---|---|---|---|---|---|
| SI #1 — lahir pertama | 0 | meteora_virtual_curve | 152 | 0 | 774rb | **anomali**: high candle melonjak 6 orde besar dari harga sekitarnya (wick 1 trade, bukan harga bisa dieksekusi) |
| **SI #2 (82ezhRLK, satu-satunya data wajar)** | +0,4 | **Pump.fun** | **2.719** | **6** | 875rb | 344 menit candle nyata; harga justru **turun** menit 5→30 (0,000124→0,0000764) baru naik ke ATH **~4,3 jam kemudian** |
| SI #3 | +3,4 | meteora_virtual_curve | 210 | 0 | 2,49jt | anomali wick sama |
| SI #4 | +4,9 | meteora_virtual_curve | 35 | 0 | 1,45jt | anomali ekstrem: ATH 55 vs harga sekitar 0,0002–0,0007 (~80.000×), hampir pasti bukan harga nyata |
| SI #5 | +8,9 | meteora_virtual_curve | 151 | 0 | 1,2jt | anomali wick sama |

**Pembeda dini:** dari 5 token, hanya **satu** (Pump.fun, bukan meteora_virtual_curve) yang punya perdagangan berkelanjutan dan holder tumbuh ke ribuan (2.719) plus KOL masuk (6) sejak menit-menit awal. Empat lainnya (meteora_virtual_curve) tampak "menang" di `ath_market_cap` tapi candle-nya nyaris kosong dan lonjakan harga tak masuk akal — **kemungkinan besar data ATH untuk pool meteora_virtual_curve baru tidak bisa dipercaya/tidak bisa dieksekusi**. Pemenang sungguhan (82ezhRLK) justru **turun** dulu di menit 5–30, ATH baru di jam ke-4 — momentum menit awal tidak memprediksi pemenang ini.

## Kasus 3 — Katalis tambahan (Grok, Jensen/NVIDIA, CZ Binance)

- **Grok/"Grokpod"** (5 token nama sama dalam 15 menit): ramai tapi lemah — ATH semua di kisaran $55rb–132rb, tak ada yang benar-benar meledak. Holder awal bervariasi liar (7 vs 2.117) tanpa pola jelas terhadap ATH.
- **Jensen Huang/NVIDIA**: katalis gagal total — semua sampel holder=1, ATH < $8rb, tak ada satupun hidup.
- **CZ Binance**: 1 wallet (`BXkc43m…`, tercatat ≥11 token buatannya) mencetak **5 token identik** "CZ 🔶 币安" dalam **191 detik** lewat meteora, semua holder ≤4 (indikasi wash-trading pool sendiri). "Pemenang" (#5, $141rb) tak bisa dibedakan lebih awal dari 4 saudaranya — sama persis nama/logo/launchpad, hanya urutan lahir beda.
- **FLIGHT14 / OPTIMUS**: tidak diproses mendalam — hasil pencarian menunjukkan token dengan nama ini lahir **berulang selama berminggu-minggu/berbulan-bulan** (bukan ledakan tunggal dalam 60 menit), jadi tidak cocok untuk analisis "menit-menit awal pasca-tweet" dan digantikan dua katalis di atas yang polanya lebih jelas.

Semua creator token pemenang yang dicek (`dev_created_tokens`) adalah **pabrik serial** (≥11 hingga ≥33 token per wallet) — tak ada satupun pemenang dari wallet baru/sekali pakai.

## ATURAN DINI YANG MEMBEDAKAN PEMENANG (dukungan: 2 kasus kuat + pola konsisten di kasus lain)

1. **Launchpad dengan likuiditas nyata (Pump.fun bonding curve atau meteora_virtual_curve yang benar-benar tertrading) mengalahkan pool_fluxbeam/pool artifisial.** Didukung: CUMROCKET palsu (pool_fluxbeam, 2 holder, ath $1,44jt) dibuang manual; SI meteora dengan 4-6 candle saja terbukti anomali harga. (2 kasus)
2. **Holder tumbuh cepat ke puluhan–ribuan di menit-menit pertama** memisahkan pemenang dari yang mati — kedua pemenang Elon (28–29 holder di awal) vs token mati (1–3 holder); SI Pump.fun (2.719 holder) vs SI meteora anomali (35–210 holder tapi candle kosong). (2 kasus)
3. **Link tweet ke sumber asli TIDAK menjamin menang** — K2 economy dapat link tweet Elon langsung tapi mati ($3,3rb); dua pemenang malah berasal dari repost akun KOL/komunitas pihak ketiga. (1 kasus, perlu lebih banyak sampel untuk generalisasi)
4. **Lahir pertama tidak menjamin menang, bahkan sering kalah** — token pertama di kasus Elon ambruk di menit 0 sendiri (ATH lalu turun 72% di menit-5); di kasus CZ, urutan lahir (0–3,2 menit) tidak berkorelasi dengan ATH. (2 kasus)
5. **Creator adalah "pabrik" serial di hampir semua kasus** (pemenang maupun yang mati) — jadi riwayat dev SAJA bukan pembeda pemenang vs mati, tapi mengonfirmasi tak ada token dari dev pemula yang menang di sampel ini. (4 kasus)

## Berapa kali lipat dari MC menit-5/15 ke ATH, dan seberapa terlambat jadwal 15 menit?

- Untuk token yang trading-nya berhenti cepat (mayoritas sampel, termasuk kedua pemenang kasus Elon): **ATH terjadi di menit ke-0 hingga ke-3**, dan harga di menit-5 sudah 95–100% dari ATH. **Kelipatan dari menit-5 ke ATH ≈ 1,0–1,05×** — nyaris tidak ada ruang naik lagi setelah menit 5. **Jadwal riset 15 menit sudah terlambat** untuk pola ini.
- Untuk satu-satunya token dengan trading berkelanjutan (SI #2, Pump.fun, 2.719 holder): harga di menit-5 justru **di ATAS** harga di menit-30 (turun dulu), dan ATH baru tercapai **~257 menit (4,3 jam)** kemudian, dengan kelipatan **≈7× dari harga menit-5**. Untuk pola token bertahan-lama semacam ini, jadwal 15/30 menit **tidak terlambat** — window realistis justru berjam-jam.
- **Kesimpulan gabungan:** dua pola berbeda drastis coexist. Mayoritas token "ledakan-lalu-mati" (banyak di antaranya kemungkinan wash/anomali data pool baru) sudah selesai sebelum menit-5; sebagian kecil token dengan likuiditas nyata dan holder terus tumbuh baru mencapai ATH berjam-jam kemudian. Membedakan keduanya di menit-5 memerlukan sinyal holder/KOL-count (bukan hanya harga), sesuai temuan #2 di atas.

## Batasan data (baca sebelum dipakai untuk keputusan trading)

- `search_v3` mengembalikan hasil teratas menurut relevansi/ATH, **bukan daftar kronologis lengkap** — jumlah "token tiruan dalam 60 menit" di sini adalah batas bawah dari yang ditemukan, bukan sensus.
- Candle 1 menit untuk token dengan sedikit trade hanya berisi 2–12 baris meski window diminta 6 jam — artinya API GMGN tidak mengisi candle kosong untuk menit tanpa trade (bukan berarti tokennya hidup lalu datanya hilang).
- Pada beberapa token likuiditas sangat tipis (`meteora_virtual_curve` baru), field `high` melonjak 3–5 orde besar dari harga sekitarnya (dicurigai wick 1 wallet atau anomali kurva harga awal) — nilai `ath_market_cap` dari `search_v3` untuk token semacam ini **tidak divalidasi bisa dieksekusi** dan sebaiknya tidak dipakai mentah-mentah.
- MC per menit **tidak dihitung absolut** (candle GMGN hanya memberi price, bukan market cap per-candle); yang dipakai adalah rasio harga terhadap ATH, bukan dolar mutlak per menit.
- `dev_created_tokens` tampak dibatasi (n=20 di dua alamat) — kemungkinan page-size cap API, jadi jumlah token per dev di atas adalah batas bawah (≥).
- Jam tweet asli di X **tidak diverifikasi langsung**; semua estimasi waktu berasal dari `created_at` token pertama di klaster, sesuai instruksi tugas.
- FLIGHT14/OPTIMUS tidak dianalisis mendalam karena pola kemunculannya berulang lintas minggu/bulan, tidak cocok dengan kerangka "ledakan 60 menit pasca satu tweet".
