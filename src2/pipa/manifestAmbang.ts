// PIPA — MANIFEST AMBANG TIRUAN MEMEBADI (koreksi P1-5, 19 Sep 2026; audit PM Astra kritik 2–6 & "yang terlewat").
//
// Tiap ambang yang kita TIRU dari MEMEBADI dicatat dengan: sumber (msg id + tanggal), unit, penyebut, pembanding,
// PERAN (FAIL / WARN_ONLY / BENDERA / INFO), semesta berlaku, dan aturan bila data tidak terukur.
// `status`: DIAMATI (tertulis di kartu sumber) · DIINFERENSI (diturunkan dari banyak kartu) · KONFLIK (kartu sumber
// saling bertentangan) · ANGKA_KAMI (bukan milik mereka). TIDAK SATU PUN berstatus "terbukti profit".
// Arsip sumber: tmp-claude/badi-bot-semua.json (408 pesan, 2–18 Sep 2026). Pesan uji/dummy (13, 22, 274, 275)
// DIKELUARKAN dari bukti kalibrasi — lihat docs/riset/matriks-churn-badi.json `fixtureDikeluarkan`.
export const VERSI_MANIFEST = "PIPA-MANIFEST-1";
export const SEMESTA_BADI = { mcMinUsd: 40_000, mcMaksUsd: 500_000 } as const;

export type PeranAmbang = "FAIL" | "WARN_ONLY" | "BENDERA" | "INFO";
export type StatusBukti = "DIAMATI" | "DIINFERENSI" | "KONFLIK" | "ANGKA_KAMI";

export interface Ambang {
  kunci: string;
  nama: string;
  nilai: string;
  unit: string;
  penyebut: string;
  pembanding: string;
  peran: PeranAmbang;
  semesta: string;
  unknown: string;
  sumber: string;
  status: StatusBukti;
  catatan: string;
}

const S = "MC $40k–$500k (Solana)";

export const MANIFEST_AMBANG: Ambang[] = [
  { kunci: "marketcap_range", nama: "rentang market cap", nilai: "40.000–500.000", unit: "USD", penyebut: "-", pembanding: "40.000 ≤ MC ≤ 500.000 (kedua batas ikut di dalam)",
    peran: "INFO", semesta: "penentu semesta itu sendiri", unknown: "MC null → gerbang UNKNOWN (berhenti)",
    sumber: "msg 341 (5 Sep 2026) & 354: 'rentang $40k–$500k'", status: "DIAMATI",
    catatan: "PIPA-GATE-1: di luar rentang = OUTSIDE_STANDARD_SCOPE / di luar lingkup standar (BUKAN REJECT; nama lama OUTSIDE_BADI_SCOPE). < $40k → BERHENTI tanpa kartu, jalur new pair ditunda pemilik (Ponyin; $40k = keputusan pemilik 19 Sep untuk FIELD jalur, belum disetujui sebagai batas strategi Ponyin). > $500k → maju dengan semua ambang Badi ❔ nilai mentah." },
  { kunci: "likuiditas", nama: "likuiditas pool", nilai: "hard 10.000 · soft 20.000", unit: "USD", penyebut: "-", pembanding: "< hard = FAIL · hard ≤ x < soft = WARN",
    peran: "FAIL", semesta: S, unknown: "null → UNKNOWN (wajib)",
    sumber: "msg 341 (5 Sep) menulis hard $6k / soft $20k; kartu 15 Sep hard $10k (dipakai BD-2)", status: "KONFLIK",
    catatan: "Dua versi hard di sumber ($6k vs $10k). Msg 341 sendiri salah membaca $21.249 sebagai 'di bawah soft $20k' → kartu sumber bisa keliru. Kita pakai $10k (lebih ketat, BD-2 beku)." },
  { kunci: "liq_mc", nama: "rasio likuiditas / MC", nilai: "3", unit: "%", penyebut: "MC USD", pembanding: "< 3 % = FAIL",
    peran: "FAIL", semesta: S, unknown: "liq atau MC null → UNKNOWN (wajib)", sumber: "msg 341, 354: 'target ≥3%'", status: "DIAMATI", catatan: "" },
  { kunci: "top10", nama: "top-10 holder (tanpa pool)", nilai: "30", unit: "% supply", penyebut: "total supply", pembanding: "> 30 % = WARN",
    peran: "WARN_ONLY", semesta: S, unknown: "null → ❔ terlihat, TIDAK memblokir",
    sumber: "msg 341: '19.4% supply ✅ (<30% warn)'; probe PM 31 % → lolos + warning", status: "DIAMATI",
    catatan: "WARN-only. BUKAN syarat maksimal/penolak. Gerbang distribusi kita yang terpisah boleh menolak, tetapi harus menyebut asalnya (bukan 'meniru Badi')." },
  { kunci: "churn_vol_mc", nama: "churn: volume 24 j / MC", nilai: "10", unit: "kali", penyebut: "MC USD", pembanding: "> 10× = FAIL",
    peran: "FAIL", semesta: S, unknown: "null → lihat limb lain; keduanya null → UNKNOWN (wajib)",
    sumber: "65 kartu FAIL (msg 20…2239); msg 1464 FAIL hanya dengan limb ini (35,7×)", status: "DIINFERENSI",
    catatan: "Semua 65 kartu FAIL punya vol/MC > 10 (min 10,1×). Limb ini SENDIRI cukup untuk FAIL (msg 1464)." },
  { kunci: "churn_swaps_holder", nama: "churn: swap per holder per jam", nilai: "5", unit: "swap/holder/jam", penyebut: "jumlah holder", pembanding: "> 5 DAN vol/MC ≤ 10× (atau tak terukur) = WARN",
    peran: "WARN_ONLY", semesta: S, unknown: "null → lihat limb lain",
    sumber: "msg 341 (6,6 · vol/MC 3,7× · umur 8 mnt → PASS) vs msg 354 (7,4 · vol/MC 3,0× · umur 25 mnt → WARN); 0 kartu FAIL dengan limb ini saja", status: "KONFLIK",
    catatan: "BD-2 (beku) menolak dengan OR → menolak kartu PASS mereka sendiri (probe PM). Data: limb ini tanpa vol/MC > 10 TIDAK PERNAH FAIL di arsip (1 PASS, 1 WARN). PIPA-GATE-1 memakai WARN sampai ada pembanding lebih banyak. TIDAK menebak AND." },
  { kunci: "renounced", nama: "mint & freeze authority", nilai: "keduanya nonaktif", unit: "boolean ×2", penyebut: "-", pembanding: "mint=false DAN freeze=false → PASS; salah satu true → FAIL",
    peran: "FAIL", semesta: "Solana", unknown: "salah satu null (dan tak ada yang true) → UNKNOWN (wajib). null+false BUKAN 'keduanya dilepas'.",
    sumber: "msg 341: 'mint_auth=None, freeze_auth=None'", status: "DIAMATI",
    catatan: "Bug BD-2 (probe PM): mint=null + freeze=false → 'keduanya dilepas'. PIPA-GATE-1 menuntut KEDUANYA diketahui. 'Tidak ada komponen risiko di skorRug' ≠ bukti authority dicabut." },
  { kunci: "fee_dev", nama: "fee dev vs patokan", nilai: "patokan = MC_USD ÷ 10.000 → hasil dalam SOL; pita FAIL < 40 · WARN 40–<70 · PASS ≥ 70", unit: "% dari patokan (SOL/SOL)", penyebut: "patokan SOL = MC_USD ÷ 10.000",
    pembanding: "rasio = fee_dev_SOL ÷ patokan_SOL × 100", peran: "FAIL", semesta: S, unknown: "fee dev atau MC null → UNKNOWN ❔ (deep opsional; tidak memblokir T1)",
    sumber: "msg 341/354 'Expected Fee (MC/10000)'; 82 kartu ringkas: FAIL 1–39 % (n 19) · WARN 40–66 % (n 19) · PASS 74–234 % (n 44)", status: "DIINFERENSI",
    catatan: "Batas WARN/PASS ada di celah 66–74 % yang tidak teramati; kita pakai 70 (msg 341 menyebut 0,7). 'Fee dev' = fee kreator yang TERKUMPUL (GMGN), BUKAN global trading fee. Estimasi volume × tarif pool TIDAK BOLEH dilabeli fee dev (penalaran melingkar). Fee tinggi ≠ bukti bebas wash. Bukan bukti profit." },
  { kunci: "transfer_in", nama: "transfer-in top-15 holder", nilai: "10", unit: "wallet", penyebut: "15 holder teratas non-pool yang TERUKUR (tampilkan n/terukur)", pembanding: "≥ 10/15 = BENDERA",
    peran: "BENDERA", semesta: S, unknown: "cara perolehan tak tersedia → ❔",
    sumber: "msg 575 (7 Sep 2026): '78% survivor vs 0% control' dari kalibrasi 7 kasus + 31 control", status: "DIAMATI",
    catatan: "BENDERA, bukan otomatis AVOID: msg 575 membedakan insider terkonfirmasi (PAIRZ, FONE) dari structured winner (TROLL, neet) — keduanya bisa punya transfer-in tinggi. Transfer masuk ≠ beli. Escrow/operator harus dibedakan dari akun pool/infrastruktur." },
  { kunci: "sumber_berulang", nama: "transfer-in dari satu sumber berulang", nilai: "15", unit: "% supply", penyebut: "total supply", pembanding: "≥ 15 % = WAIT_BUNDLE_REDUCE",
    peran: "BENDERA", semesta: S, unknown: "❔", sumber: "msg 575", status: "DIAMATI", catatan: "Penyebut BERBEDA dari transfer_in (supply vs jumlah wallet) — jangan tertukar." },
  { kunci: "fresh48", nama: "fresh wallet 48 jam", nilai: "50", unit: "% sampel", penyebut: "holder teratas non-pool yang umur wallet-nya TERUKUR (sampel diminta 20)", pembanding: "> 50 % = FAIL",
    peran: "FAIL", semesta: S, unknown: "terukur < 10 dari 20 → UNKNOWN; kartu WAJIB menulis 'n/20' (mis. 2/20), sisa TIDAK dianggap aman",
    sumber: "kartu ringkas 'fresh48h=…%' (msg 1341; msg 13 = PESAN UJI, dikeluarkan)", status: "DIAMATI",
    catatan: "Definisi timestamp: wallet fresh ⇔ first_tx_wallet > now − 48 jam. first-tx dari riwayat TERBATAS (≥ 1000 signature) hanyalah BATAS ATAS tanggal lahir → sah untuk 'bukan fresh', TIDAK sah untuk 'fresh' (lahirBatasAtas). 'Pembeli baru bagi token' ≠ 'wallet baru dibuat'." },
  { kunci: "top10_lahir", nama: "top-10 fresh relatif token", nilai: "6", unit: "wallet", penyebut: "top-10 non-pool yang TERUKUR (msg 1341: 'fresh-rel 0/2' → penyebut berubah)", pembanding: "≥ 6 = FAIL",
    peran: "FAIL", semesta: S, unknown: "lahir token null / 0 wallet terukur → UNKNOWN",
    sumber: "msg 354: '0/4 top-10 wallet lahir < umur token+6j (fail ≥6)'", status: "DIAMATI",
    catatan: "Timestamp eksplisit: umur_wallet < umur_token + 6 jam ⇔ first_tx_wallet > token_lahir − 6 jam. BUKAN 'wallet lahir setelah token' (penyederhanaan keliru di jawaban 45006). Cakupan first-tx sama dengan fresh48." },
  { kunci: "saldo_sol", nama: "saldo SOL top-10", nilai: "2", unit: "SOL", penyebut: "top-10 non-pool terukur", pembanding: "< 2 SOL = WARN",
    peran: "WARN_ONLY", semesta: S, unknown: "❔", sumber: "msg 1341 (9 Sep 2026): 'saldo<2SOL 8/10 (avg 1.98 SOL) ⚠️' → kartu tetap WATCH", status: "DIAMATI",
    catatan: "WARN-only (jawaban 44923 sempat menyebut 'menolak' — keliru, dikoreksi 45006)." },
  { kunci: "dev_pabrik", nama: "dev factory", nilai: "100", unit: "token dibuat", penyebut: "-", pembanding: "≥ 100 = AVOID", peran: "FAIL", semesta: S, unknown: "❔",
    sumber: "msg 575", status: "DIAMATI", catatan: "" },
  { kunci: "skor_insider_arah", nama: "ARAH skor insider", nilai: "sumber: skor ≥ 50 = BUY_NOW, < 50 = AVOID (tinggi = BAIK); tetapi label 'INSIDER 65/100' & 'skor insider 55/100 → HIDDEN_SUPPLY_INSIDER' (tinggi = insider)",
    unit: "0–100", penyebut: "-", pembanding: "-", peran: "INFO", semesta: S, unknown: "-",
    sumber: "msg 575 (7 Sep) & msg 1618 (12 Sep 2026)", status: "KONFLIK",
    catatan: "Sumber memakai DUA skor dengan arah berlawanan di bawah nama mirip. Skor KITA dinamai `risikoInsider` (0–100, TINGGI = BURUK) dan kartu menuliskannya; TIDAK BOLEH dibandingkan dengan ambang '≥ 50 = BUY_NOW' milik sumber. Tabel komponen + arah: komentar `nilaiDeep`." },
  { kunci: "rugcheck", nama: "rugcheck (padanan kita)", nilai: "60", unit: "skorRug 0–100", penyebut: "-", pembanding: "keras ATAU ≥ 60 = FAIL", peran: "FAIL", semesta: "semua chain",
    unknown: "null → UNKNOWN (wajib)", sumber: "angka kami (BD-2)", status: "ANGKA_KAMI", catatan: "BUKAN RugCheck eksternal mereka; jangan dilabeli 'meniru Badi'." },
];

export const ambang = (kunci: string): Ambang | undefined => MANIFEST_AMBANG.find((a) => a.kunci === kunci);

/** Pita fee dev (MURNI). Masukan SOL & USD eksplisit supaya unit tidak pernah tertukar. */
export function pitaFeeDev(feeDevSol: number | null, mcUsd: number | null): { patokanSol: number | null; pct: number | null; pita: "FAIL" | "WARN" | "PASS" | "UNKNOWN" } {
  if (feeDevSol === null || mcUsd === null || !Number.isFinite(feeDevSol) || !Number.isFinite(mcUsd) || !(mcUsd > 0) || feeDevSol < 0) return { patokanSol: null, pct: null, pita: "UNKNOWN" };
  const patokanSol = mcUsd / 10_000;
  const pct = (100 * feeDevSol) / patokanSol;
  return { patokanSol, pct, pita: pct < 40 ? "FAIL" : pct < 70 ? "WARN" : "PASS" };
}

/** Cakupan sampel (MURNI): "2/20" + cukup=false bila terukur < minimum. Sisa sampel TIDAK PERNAH diasumsikan aman. */
export function cakupanSampel(terukur: number, diminta: number, minTerukur: number): { teks: string; cukup: boolean } {
  return { teks: `${terukur}/${diminta}`, cukup: terukur >= minTerukur };
}
