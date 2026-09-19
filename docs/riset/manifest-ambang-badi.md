# Manifest ambang tiruan MEMEBADI — PIPA-MANIFEST-1

Dibuat otomatis dari `src2/pipa/manifestAmbang.ts` (jangan diedit tangan; jalankan `npx tsx src2/alat/pipa-manifest-md.ts`).
Semesta kalibrasi sumber: MC $40,000–$500,000 (Solana). Gerbang: `PIPA-GATE-1` · kebijakan wajib/opsional: `PIPA-KEBIJAKAN-1`. BD-2 (`belajar/bd.ts`) BEKU dan tidak diubah.

Status bukti: **DIAMATI** = tertulis di kartu sumber · **DIINFERENSI** = diturunkan dari banyak kartu · **KONFLIK** = kartu sumber saling bertentangan · **ANGKA_KAMI** = bukan milik mereka. Tidak satu pun berarti "terbukti profit".
Peran: **FAIL** = boleh menolak · **WARN_ONLY** = hanya peringatan, tidak pernah menolak · **BENDERA** = penanda untuk ditinjau, bukan otomatis AVOID · **INFO**.

| Ambang | Nilai | Unit | Penyebut | Pembanding | Peran | Semesta | Bila tak terukur | Sumber | Status |
|---|---|---|---|---|---|---|---|---|---|
| `marketcap_range` rentang market cap | 40.000–500.000 | USD | - | 40.000 ≤ MC ≤ 500.000 (kedua batas ikut di dalam) | **INFO** | penentu semesta itu sendiri | MC null → gerbang UNKNOWN (berhenti) | msg 341 (5 Sep 2026) & 354: 'rentang $40k–$500k' | DIAMATI |
| `likuiditas` likuiditas pool | hard 10.000 · soft 20.000 | USD | - | < hard = FAIL · hard ≤ x < soft = WARN | **FAIL** | MC $40k–$500k (Solana) | null → UNKNOWN (wajib) | msg 341 (5 Sep) menulis hard $6k / soft $20k; kartu 15 Sep hard $10k (dipakai BD-2) | KONFLIK |
| `liq_mc` rasio likuiditas / MC | 3 | % | MC USD | < 3 % = FAIL | **FAIL** | MC $40k–$500k (Solana) | liq atau MC null → UNKNOWN (wajib) | msg 341, 354: 'target ≥3%' | DIAMATI |
| `top10` top-10 holder (tanpa pool) | 30 | % supply | total supply | > 30 % = WARN | **WARN_ONLY** | MC $40k–$500k (Solana) | null → ❔ terlihat, TIDAK memblokir | msg 341: '19.4% supply ✅ (<30% warn)'; probe PM 31 % → lolos + warning | DIAMATI |
| `churn_vol_mc` churn: volume 24 j / MC | 10 | kali | MC USD | > 10× = FAIL | **FAIL** | MC $40k–$500k (Solana) | null → lihat limb lain; keduanya null → UNKNOWN (wajib) | 65 kartu FAIL (msg 20…2239); msg 1464 FAIL hanya dengan limb ini (35,7×) | DIINFERENSI |
| `churn_swaps_holder` churn: swap per holder per jam | 5 | swap/holder/jam | jumlah holder | > 5 DAN vol/MC ≤ 10× (atau tak terukur) = WARN | **WARN_ONLY** | MC $40k–$500k (Solana) | null → lihat limb lain | msg 341 (6,6 · vol/MC 3,7× · umur 8 mnt → PASS) vs msg 354 (7,4 · vol/MC 3,0× · umur 25 mnt → WARN); 0 kartu FAIL dengan limb ini saja | KONFLIK |
| `renounced` mint & freeze authority | keduanya nonaktif | boolean ×2 | - | mint=false DAN freeze=false → PASS; salah satu true → FAIL | **FAIL** | Solana | salah satu null (dan tak ada yang true) → UNKNOWN (wajib). null+false BUKAN 'keduanya dilepas'. | msg 341: 'mint_auth=None, freeze_auth=None' | DIAMATI |
| `fee_dev` fee dev vs patokan | patokan = MC_USD ÷ 10.000 → hasil dalam SOL; pita FAIL < 40 · WARN 40–<70 · PASS ≥ 70 | % dari patokan (SOL/SOL) | patokan SOL = MC_USD ÷ 10.000 | rasio = fee_dev_SOL ÷ patokan_SOL × 100 | **FAIL** | MC $40k–$500k (Solana) | fee dev atau MC null → UNKNOWN ❔ (deep opsional; tidak memblokir T1) | msg 341/354 'Expected Fee (MC/10000)'; 82 kartu ringkas: FAIL 1–39 % (n 19) · WARN 40–66 % (n 19) · PASS 74–234 % (n 44) | DIINFERENSI |
| `transfer_in` transfer-in top-15 holder | 10 | wallet | 15 holder teratas non-pool yang TERUKUR (tampilkan n/terukur) | ≥ 10/15 = BENDERA | **BENDERA** | MC $40k–$500k (Solana) | cara perolehan tak tersedia → ❔ | msg 575 (7 Sep 2026): '78% survivor vs 0% control' dari kalibrasi 7 kasus + 31 control | DIAMATI |
| `sumber_berulang` transfer-in dari satu sumber berulang | 15 | % supply | total supply | ≥ 15 % = WAIT_BUNDLE_REDUCE | **BENDERA** | MC $40k–$500k (Solana) | ❔ | msg 575 | DIAMATI |
| `fresh48` fresh wallet 48 jam | 50 | % sampel | holder teratas non-pool yang umur wallet-nya TERUKUR (sampel diminta 20) | > 50 % = FAIL | **FAIL** | MC $40k–$500k (Solana) | terukur < 10 dari 20 → UNKNOWN; kartu WAJIB menulis 'n/20' (mis. 2/20), sisa TIDAK dianggap aman | kartu ringkas 'fresh48h=…%' (msg 1341; msg 13 = PESAN UJI, dikeluarkan) | DIAMATI |
| `top10_lahir` top-10 fresh relatif token | 6 | wallet | top-10 non-pool yang TERUKUR (msg 1341: 'fresh-rel 0/2' → penyebut berubah) | ≥ 6 = FAIL | **FAIL** | MC $40k–$500k (Solana) | lahir token null / 0 wallet terukur → UNKNOWN | msg 354: '0/4 top-10 wallet lahir < umur token+6j (fail ≥6)' | DIAMATI |
| `saldo_sol` saldo SOL top-10 | 2 | SOL | top-10 non-pool terukur | < 2 SOL = WARN | **WARN_ONLY** | MC $40k–$500k (Solana) | ❔ | msg 1341 (9 Sep 2026): 'saldo<2SOL 8/10 (avg 1.98 SOL) ⚠️' → kartu tetap WATCH | DIAMATI |
| `dev_pabrik` dev factory | 100 | token dibuat | - | ≥ 100 = AVOID | **FAIL** | MC $40k–$500k (Solana) | ❔ | msg 575 | DIAMATI |
| `skor_insider_arah` ARAH skor insider | sumber: skor ≥ 50 = BUY_NOW, < 50 = AVOID (tinggi = BAIK); tetapi label 'INSIDER 65/100' & 'skor insider 55/100 → HIDDEN_SUPPLY_INSIDER' (tinggi = insider) | 0–100 | - | - | **INFO** | MC $40k–$500k (Solana) | - | msg 575 (7 Sep) & msg 1618 (12 Sep 2026) | KONFLIK |
| `rugcheck` rugcheck (padanan kita) | 60 | skorRug 0–100 | - | keras ATAU ≥ 60 = FAIL | **FAIL** | semua chain | null → UNKNOWN (wajib) | angka kami (BD-2) | ANGKA_KAMI |

## Catatan per ambang
- **marketcap_range** — PIPA-GATE-1: di luar rentang = OUTSIDE_BADI_SCOPE (BUKAN REJECT). < $40k → jalur NEW_PAIR (Ponyin; $40k = keputusan pemilik 19 Sep untuk FIELD jalur, belum disetujui sebagai batas strategi Ponyin). > $500k → maju dengan semua ambang Badi ❔ nilai mentah.
- **likuiditas** — Dua versi hard di sumber ($6k vs $10k). Msg 341 sendiri salah membaca $21.249 sebagai 'di bawah soft $20k' → kartu sumber bisa keliru. Kita pakai $10k (lebih ketat, BD-2 beku).
- **top10** — WARN-only. BUKAN syarat maksimal/penolak. Gerbang distribusi kita yang terpisah boleh menolak, tetapi harus menyebut asalnya (bukan 'meniru Badi').
- **churn_vol_mc** — Semua 65 kartu FAIL punya vol/MC > 10 (min 10,1×). Limb ini SENDIRI cukup untuk FAIL (msg 1464).
- **churn_swaps_holder** — BD-2 (beku) menolak dengan OR → menolak kartu PASS mereka sendiri (probe PM). Data: limb ini tanpa vol/MC > 10 TIDAK PERNAH FAIL di arsip (1 PASS, 1 WARN). PIPA-GATE-1 memakai WARN sampai ada pembanding lebih banyak. TIDAK menebak AND.
- **renounced** — Bug BD-2 (probe PM): mint=null + freeze=false → 'keduanya dilepas'. PIPA-GATE-1 menuntut KEDUANYA diketahui. 'Tidak ada komponen risiko di skorRug' ≠ bukti authority dicabut.
- **fee_dev** — Batas WARN/PASS ada di celah 66–74 % yang tidak teramati; kita pakai 70 (msg 341 menyebut 0,7). 'Fee dev' = fee kreator yang TERKUMPUL (GMGN), BUKAN global trading fee. Estimasi volume × tarif pool TIDAK BOLEH dilabeli fee dev (penalaran melingkar). Fee tinggi ≠ bukti bebas wash. Bukan bukti profit.
- **transfer_in** — BENDERA, bukan otomatis AVOID: msg 575 membedakan insider terkonfirmasi (PAIRZ, FONE) dari structured winner (TROLL, neet) — keduanya bisa punya transfer-in tinggi. Transfer masuk ≠ beli. Escrow/operator harus dibedakan dari akun pool/infrastruktur.
- **sumber_berulang** — Penyebut BERBEDA dari transfer_in (supply vs jumlah wallet) — jangan tertukar.
- **fresh48** — Definisi timestamp: wallet fresh ⇔ first_tx_wallet > now − 48 jam. first-tx dari riwayat TERBATAS (≥ 1000 signature) hanyalah BATAS ATAS tanggal lahir → sah untuk 'bukan fresh', TIDAK sah untuk 'fresh' (lahirBatasAtas). 'Pembeli baru bagi token' ≠ 'wallet baru dibuat'.
- **top10_lahir** — Timestamp eksplisit: umur_wallet < umur_token + 6 jam ⇔ first_tx_wallet > token_lahir − 6 jam. BUKAN 'wallet lahir setelah token' (penyederhanaan keliru di jawaban 45006). Cakupan first-tx sama dengan fresh48.
- **saldo_sol** — WARN-only (jawaban 44923 sempat menyebut 'menolak' — keliru, dikoreksi 45006).
- **skor_insider_arah** — Sumber memakai DUA skor dengan arah berlawanan di bawah nama mirip. Skor KITA dinamai `risikoInsider` (0–100, TINGGI = BURUK) dan kartu menuliskannya; TIDAK BOLEH dibandingkan dengan ambang '≥ 50 = BUY_NOW' milik sumber. Tabel komponen + arah: komentar `nilaiDeep`.
- **rugcheck** — BUKAN RugCheck eksternal mereka; jangan dilabeli 'meniru Badi'.

## Matriks churn dari kartu nyata
Sumber: `docs/riset/matriks-churn-badi.json` (67 baris status churn dari arsip 408 pesan; pesan uji/dummy dikeluarkan). sh = swaps/holder/jam (ambang 5), vm = vol/MC (ambang 10×).

| Sel | PASS | WARN | FAIL | contoh msg |
|---|---|---|---|---|
| sh>5 & vm>10 | 0 | 0 | 64 | 20, 21, 31, 34, 40 |
| sh>5 & vm≤10 | 1 | 1 | 0 | 341, 354 |
| sh? & vm>10 | 0 | 0 | 1 | 1464 |

**Aturan yang konsisten dengan data (PIPA-GATE-1):** vol/MC > 10× = FAIL (65/65, satu di antaranya tanpa limb swaps/holder). swaps/holder > 5 dengan vol/MC ≤ 10× = **KONFLIK** di sumber (msg 341 PASS pada umur 8 mnt; msg 354 WARN pada umur 25 mnt; 0 FAIL) → kita pakai **WARN** (tidak menolak). Aturan OR milik BD-2 menolak kartu PASS mereka sendiri; aturan AND tidak bisa dibedakan dari "vm saja" dengan data ini, jadi TIDAK ditebak. Kartu ringkas hanya mencetak limb yang MELANGGAR, sehingga sel "sh ≤ 5 & vm ≤ 10 → PASS" tidak teramati sebagai angka. Ketergantungan umur token tidak bisa diuji (hanya 2 kartu memuat umur + churn non-FAIL).

## Pita fee dev dari kartu nyata
82 kartu ringkas "fee dev X SOL vs patokan Y SOL = Z % (STATUS)": FAIL 1–39 % (n 19) · WARN 40–66 % (n 19) · PASS 74–234 % (n 44). Celah 66–74 % tidak teramati → batas 70 % adalah pilihan kita di dalam celah (msg 341 menyebut 0,7).

## Fixture uji/dummy yang DIKELUARKAN dari bukti kalibrasi
- msg 13 (BADI ALPHA) — penanda "PESAN UJI"
- msg 22 (BADI ALPHA) — penanda "PESAN UJI"
- msg 274 (BADI ALPHA) — penanda "CONTOH FORMAT"
- msg 275 (BADI ALPHA) — penanda "CONTOH FORMAT"

## Kebijakan komponen WAJIB vs OPSIONAL (PIPA-KEBIJAKAN-1)
WAJIB hilang → UNKNOWN berhenti · OPSIONAL hilang → tetap maju, ❔ terlihat di kartu & `pipa_nilai.opsionalHilang` · terukur BURUK selalu TOLAK.

| Tahap | Komponen | Solana | EVM |
|---|---|---|---|
| T0 | pasar | WAJIB | WAJIB |
| T0 | data keamanan | WAJIB | WAJIB |
| T0 | honeypot | OPSIONAL | OPSIONAL |
| T0 | mint/freeze | OPSIONAL | TAK_BERLAKU |
| T0 | pajak | OPSIONAL | OPSIONAL |
| T0 | scam transfer-in | OPSIONAL | OPSIONAL |
| T0 | scan grup | OPSIONAL | OPSIONAL |
| T1 | gerbang cepat | WAJIB | WAJIB |
| T1 | skor rug | OPSIONAL | OPSIONAL |
| T1 | bundle | OPSIONAL | OPSIONAL |
| T1 | distribusi holder | OPSIONAL | OPSIONAL |
| T1 | scam transfer-in | OPSIONAL | OPSIONAL |
| T1 | deep analysis | OPSIONAL | TAK_BERLAKU |
| T2 | perhatian pasar | OPSIONAL | OPSIONAL |
| T2 | tesis bersumber | OPSIONAL | OPSIONAL |
