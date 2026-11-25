import { z } from "zod";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const ROOT_DIR = path.resolve(__dirname, "..");
export const CONFIG_DIR = path.join(ROOT_DIR, "config");
export const CONFIG_PATH = path.join(CONFIG_DIR, "config.json");
export const DEFAULT_CONFIG_PATH = path.join(CONFIG_DIR, "config.default.json");
export const DATA_DIR = path.join(ROOT_DIR, "data");
export const LOG_DIR = path.join(DATA_DIR, "logs");

const LadderRungSchema = z.object({
  porsi: z.number().min(0.01).max(1),
  tipe: z.enum(["market", "support"]),
  level: z.number().int().min(1).max(3).optional(),
  opsional: z.boolean().optional(),
});

const TakeProfitSchema = z.object({
  naikPct: z.number().min(1),
  jualPorsi: z.number().min(0.01).max(1),
});

export const ConfigSchema = z.object({
  umum: z.object({
    bahasa: z.literal("id").default("id"),
    zonaWaktu: z.string().default("Asia/Jakarta"),
    modeEksekusi: z.enum(["SEMI_AUTO", "AUTO"]).default("SEMI_AUTO"),
    modeTrading: z.enum(["PAPER", "REAL"]).default("PAPER"),
  }),
  // MODE HANYA DATA (perintah pemilik 23 Sep 2026: "hapus semua paper varian, hentikan semua, jangan ada pengerjaan yang memakan
  // processor; yang diperlukan nanti data signal call siapa yang profit per address"). Bila aktif: HANYA job di `jobIzin` yang
  // didaftarkan scheduler, dan TIDAK ADA posisi (paper maupun cermin live) yang dibuka kecuali varian di `varianIzin`.
  // Pembaca sesi Telegram & pemantau wallet FW (bukan job) tetap jalan → kol_alert, dm_pantau, badi_pesan, fomo_wallet_tx terus terisi.
  hanyaData: z.object({
    aktif: z.boolean().default(false),
    jobIzin: z.array(z.string()).default(["badi-resolusi","refresh-panas","refresh-watch","kol-fomo-leaderboard","kol-fomo-tape","fomo-wallet-temu","fw-verifikasi-ulang","rhtrenches","pantau-channel","label-sinyal","pembaca-alpha","pantau-db","bersih-bersih","laporan-harian","buku-call","buku-call-hasil","buku-call-wallet","conviction","kol-rapor","top-tier","early","uji-kertas","uji-kertas-nilai","pemimpin","cepat-wallet","kawanan-dompet","kawanan-dompet-nilai","degentape","dip-kertas","noid-kertas","riset-np","riset-np-kertas","tangga-kol","katalis","nadir","arus-dompet","arus-stream","pra-pump","dompet-sinyal","swing-pemenang","bdy","pemenang-lama","narasi-meledak","nilai-dompet-chain","fundamental","papan-rotasi","call-badi","phoenix","konfluensi-top","performa-sinyal","logo-token","trader-uji","trader-uji2","status-onchain","ct-kandidat","penjaga"]),
    varianIzin: z.array(z.string()).default([]),
  }).default({ aktif: false, jobIzin: ["badi-resolusi","refresh-panas","refresh-watch","kol-fomo-leaderboard","kol-fomo-tape","fomo-wallet-temu","fw-verifikasi-ulang","rhtrenches","pantau-channel","label-sinyal","pembaca-alpha","pantau-db","bersih-bersih","laporan-harian","buku-call","buku-call-hasil","buku-call-wallet","conviction","kol-rapor","top-tier","early","uji-kertas","uji-kertas-nilai","pemimpin","cepat-wallet","kawanan-dompet","kawanan-dompet-nilai","degentape","dip-kertas","noid-kertas","riset-np","riset-np-kertas","tangga-kol","katalis","nadir","arus-dompet","arus-stream","pra-pump","dompet-sinyal","swing-pemenang","bdy","pemenang-lama","narasi-meledak","nilai-dompet-chain","fundamental","papan-rotasi","call-badi","phoenix","konfluensi-top","performa-sinyal","logo-token","trader-uji","trader-uji2","status-onchain","ct-kandidat","penjaga"], varianIzin: [] }),
  telegram: z.object({
    botToken: z.string().default(""),
    chatId: z.number().default(0),
    jamLaporanHarian: z.number().int().min(0).max(23).default(21),
    // Kredensial MTProto (my.telegram.org) — BUKAN untuk bot ini, melainkan untuk
    // membaca grup/channel sinyal sebagai akun biasa. Bot API tidak bisa ikut
    // membaca grup yang tidak mengundangnya. Disimpan di sini agar siap dipakai.
    apiId: z.number().default(0),
    apiHash: z.string().default(""),
    // Channel Telegram PUBLIK yang dipantau lewat web (t.me/s/<nama>) — tanpa login.
    // CA yang muncul di sana dicatat sebagai call smart money.
    channelPublik: z.array(z.string()).default([]),
    // SESI AKUN USER (MTProto/GramJS StringSession) — dibuat SENDIRI oleh user lewat
    // scripts/buat-sesi-telegram.cjs (user memasukkan nomor & kode OTP). Dipakai untuk
    // membaca DM bot lain (copyfomo) yang tidak bisa dibaca Bot API. RAHASIA: setara
    // akses penuh akun; hanya di config server (chmod 600), jangan pernah di-log.
    sesiPengguna: z.string().nullable().default(null),
    // Username (tanpa @) pengirim DM yang dibaca; pesan lain diabaikan.
    dmPantau: z.array(z.string()).default(["copyfomo_bot"]),
    // Username (tanpa @) CHANNEL/GRUP yang akun user ikuti dan ingin dibaca lewat sesi
    // (call KOL, alert bot lain di grup). Kosong = hanya DM di atas.
    chatPantau: z.array(z.string()).default([]),
    chatCatatSaja: z.array(z.string()).default([]), // channel/grup yang hanya DICATAT ke dm_pantau (riset), tidak masuk antrean call
    // ALIAS CHAT TANPA USERNAME (11 Sep 2026): grup privat yang di-join lewat tautan undangan TIDAK punya username,
    // sehingga pencocokan berbasis username selalu meleset (kasus WhaleAI: akun ada di grupnya, pesannya dibuang).
    // Bentuk: { "<label yang dipakai di chatPantau/chatCatatSaja/pembacaAlpha.chats>": ["<chat id>", "<judul persis>"] }.
    chatIdAlias: z.record(z.string(), z.array(z.string())).default({}),
    // JALUR SINYAL TERPISAH (user 4 Sep 2026 23:40): chat Telegram kedua penerima kartu sinyal
    // varian terpilih (dipasang lewat /kode_sinyal di chat utama → /pasang_sinyal <kode> di chat kedua)
    chatIdSinyal: z.number().default(0),
    // GRUP ARC (user 16 Sep 2026): SEMUA sinyal & info chain arc (alert copyfomo arc, kartu F4A, konfluensi, exit,
    // status arc-siap, ringkasan pasar & wallet bagus Arc) dikirim ke grup ini. Dipasang dengan /pasang_arc di grup itu.
    chatIdArc: z.number().default(0),
    arcAktif: z.boolean().default(false), // 12 Okt 2026 (boss: "arc saya tidak mau tau. matikan saja"): semua pesan chain arc dibuang
    // KIRIM KARTU LEWAT AKUN PEMILIK (24 Sep 2026): kartu topik ini dikirim oleh akun sesi pengguna (bukan bot) supaya
    // Phanes (bot) membaca CA-nya — bot tidak bisa membaca pesan bot lain. Gagal/batas → bot sebagai cadangan.
    kirimLewatAkun: z.object({
      aktif: z.boolean().default(true),
      topik: z.array(z.string()).default(["conviction", "topTier", "early"]),
      maksPerJam: z.number().int().min(1).default(60),
    }).default({ aktif: true, topik: ["conviction", "topTier", "early"], maksPerJam: 60 }),
    // GRUP PIPA ber-topik (19 Sep 2026): pemilik mengetik /pasang <nama> DI DALAM tiap topik → bot menyimpan chat id +
    // message_thread_id. chatId 0 / topik 0 = belum dipasang → kartu jatuh ke chat utama dengan awalan nama topik.
    grupPipa: z.object({
      chatId: z.number().default(0),
      topik: z.object({
        alpha: z.number().int().default(0),
        cekStandar: z.number().int().default(0),
        forensik: z.number().int().default(0),
        deteksiRunner: z.number().int().default(0),   // 🏃 RUNNER DETECTION (Fase 2); config lama tanpa kunci ini tetap sah
        siapEntry: z.number().int().default(0),
        pascaEntry: z.number().int().default(0),
        conviction: z.number().int().default(0),      // 💎 CONVICTION (23 Sep 2026)
        topTier: z.number().int().default(0),         // 🏆 TOP TIER TRADER (23 Sep 2026)
        early: z.number().int().default(0),           // ⚡ EARLY (23 Sep 2026)
        riset: z.number().int().default(0),           // 🔎 RISET Med & Big MC — call KOL X (27 Sep 2026)
        phoenix: z.number().int().default(0),         // 🐦‍🔥 PHOENIX — token mati bangkit, grup @sambelikanlabs (5 Okt 2026); 0 = ke chat utama
        konfluensiTop: z.number().int().default(0),   // 🤝 KONFLUENSI TOP TRADER — daftar ter-pin + kartu (5 Okt 2026)
        ujiInti: z.number().int().default(0),         // 🧪 TEST TRADER INTI — calon trader inti + pendukung (7 Okt 2026)
        ujiInti2: z.number().int().default(0),        // 🧪² TEST TRADER INTI 2 — trader Fomo > 18rb follower (8 Okt 2026); 0 = ikut topik ujiInti
      }).default({ alpha: 0, cekStandar: 0, forensik: 0, deteksiRunner: 0, siapEntry: 0, pascaEntry: 0, conviction: 0, topTier: 0, early: 0, riset: 0, phoenix: 0, konfluensiTop: 0, ujiInti: 0, ujiInti2: 0 }),
    }).default({ chatId: 0, topik: { alpha: 0, cekStandar: 0, forensik: 0, deteksiRunner: 0, siapEntry: 0, pascaEntry: 0, conviction: 0, topTier: 0, early: 0, riset: 0, phoenix: 0, konfluensiTop: 0, ujiInti: 0, ujiInti2: 0 } }),
    varianSinyal: z.array(z.string()).default(["W", "F", "F4"]),
  }),
  chains: z.object({
    solana: z.boolean().default(true),
    bsc: z.boolean().default(true),
    base: z.boolean().default(true),
    robinhood: z.boolean().default(true),
  }),
  screener: z.object({
    intervalMenit: z.number().min(1).default(3),
    intervalPenilaianDetik: z.number().min(20).default(60),
    skorMinimum: z.number().min(0).max(100).default(65),
    likuiditasMinUsd: z.number().min(0).default(20000),
    volume1JamMinUsd: z.number().min(0).default(5000),
    umurMinMenit: z.number().min(0).default(30),
    umurMaksJam: z.number().min(1).default(96),
    maxProposalPerJam: z.number().int().min(1).default(6),
    mcapSweetSpotMinUsd: z.number().default(25000),
    mcapSweetSpotMaxUsd: z.number().default(200000),
    mcapMaksUsd: z.number().default(2000000),
    rasioVolMcapIdealMin: z.number().default(0.4),
    rasioVolMcapIdealMax: z.number().default(0.5),
    rasioLikuiditasMcapIdealMin: z.number().default(0.12),
    rasioLikuiditasMcapIdealMax: z.number().default(0.2),
    // Syarat tambahan (opsional) yang berlaku global kalau diisi
    volume24JamMinUsd: z.number().min(0).default(0),
    feePoolMinUsd: z.number().min(0).default(0),
    wajibAuditLolos: z.boolean().default(false),
    // Tambahan ambang skor bila token tidak punya data candle sama sekali
    penaltiTanpaCandle: z.number().min(0).default(10),
    // Sinyal yang belum diputuskan otomatis kedaluwarsa setelah ini (menit).
    // Memecoin bergerak cepat: penilaian 6 jam lalu sudah tidak valid.
    umurSinyalBasiMenit: z.number().min(5).default(45),
    // Setelan KHUSUS per chain — menimpa nilai global di atas.
    // Contoh: Robinhood Chain butuh ambang berbeda dari Solana/BNB/Base.
    perChain: z
      .record(
        z.string(),
        z.object({
          likuiditasMinUsd: z.number().min(0).optional(),
          volume1JamMinUsd: z.number().min(0).optional(),
          volume24JamMinUsd: z.number().min(0).optional(),
          feePoolMinUsd: z.number().min(0).optional(),
          wajibAuditLolos: z.boolean().optional(),
          mcapMaksUsd: z.number().min(0).optional(),
          umurMaksJam: z.number().min(1).optional(),
          skorMinimum: z.number().min(0).max(100).optional(),
        }),
      )
      .default({}),
  }),
  risiko: z.object({
    tolakHoneypot: z.boolean().default(true),
    tolakMintable: z.boolean().default(true),
    maxPajakBeliJualPct: z.number().default(10),
    maxTop10HolderPct: z.number().default(40),
    wajibLpTerkunciAtauBurn: z.boolean().default(true),
    minHolder: z.number().int().default(40),
    minNominalTopHolderUsd: z.number().default(150),
    deteksiWalletFarming: z.boolean().default(true),
    deteksiFakePump: z.boolean().default(true),
  }),
  strategi: z.object({
    // Persona berburu — mengubah bobot penilaian, syarat wajib, dan gaya entry
    persona: z
      .enum(["SEIMBANG", "PEMBURU_ROKET", "PEMBURU_META", "PENGINTAI_WHALE", "RH_FOMO"])
      .default("SEIMBANG"),
    modalPerPosisiUsd: z.number().min(1).default(100),
    maxPosisiTerbuka: z.number().int().min(1).default(5),
    // Jeda pantauan posisi terbuka (harga → SL/TP/thesis stop). Dulu 45 dtk; user 3 Sep
    // malam: "per menit sudah terlambat". Candle 1m tetap ≥45 dtk per posisi (jatah API).
    intervalPantauDetik: z.number().int().min(5).max(120).default(20),
    // PANTAU CEPAT (12 Sep 2026, $STUPIDINU: spike +46 % bertahan ±15 dtk terlewat oleh tick 20 dtk + konfirmasi dua tick):
    // posisi yang harganya sudah dekat pemicu TP/SL dibaca dari POOL ON-CHAIN tiap intervalDetik dan langsung dinilai —
    // dua bacaan berturut (10 dtk) cukup untuk konfirmasi. Hanya EVM (pool on-chain); satu eth_call per posisi per tick.
    pantauCepat: z.object({
      aktif: z.boolean().default(true),
      // User 12 Sep malam: "kalau lagi ada posisi cek tiap 10 detik; kalau tidak ada posisi tidak usah dicek" → SEMUA posisi terbuka
      // dibaca dari pool tiap 10 dtk (posisi live lebih dulu), tanpa posisi = nol RPC. hanyaDekat=true mengembalikan mode hemat (≤dekatPct dari TP/SL).
      intervalDetik: z.number().int().min(2).max(60).default(10),
      hanyaDekat: z.boolean().default(false),
      dekatPct: z.number().min(1).max(50).default(10),          // dipakai bila hanyaDekat
      maksPosisiPerTick: z.number().int().min(1).default(20),
    }).default({ aktif: true, intervalDetik: 10, hanyaDekat: false, dekatPct: 10, maksPosisiPerTick: 20 }),
    // Jeda tarik ulang candle 1 menit per posisi (GeckoTerminal/GMGN). Robinhood hanya punya
    // GMGN → tiap posisi RH = 1 permintaan GMGN per jeda ini; dinaikkan bila jatah GMGN
    // per IP harus disisakan untuk order LIVE (4 Sep 2026).
    intervalCandleDetik: z.number().int().min(20).max(600).default(45),
    ladder: z.array(LadderRungSchema).min(1),
    supportMinDiskonPct: z.number().default(5),
    supportMaxDiskonPct: z.number().default(40),
    // "Support biasanya ditembus 1 level" → order dipasang N level lebih dalam dari yang diminta
    offsetSupportLevel: z.number().int().min(0).max(2).default(1),
    // Rem anti-kejar: kalau harga sudah naik > X% dari base, porsi "beli market"
    // TIDAK dieksekusi di harga sekarang — dialihkan ke order support di bawah.
    antiKejarNaikPct: z.number().min(0).default(40),
    // Pasang sedikit DI BAWAH level support (wick sering menembus) — % di bawah harga support
    undercutSupportPct: z.number().min(0).max(10).default(2),
    stopLossPct: z.number().min(1).max(95).default(35),
    // TP2 per chain (user 10 Sep 2026: "BSC ga bagus dengan strategi TP2-nya, TP2 di 100 persen saja"); chain lain 130.
    tp2PctChain: z.record(z.string(), z.number().min(10)).default({ bsc: 100 }),
    // 11 Sep 2026 (user, uji 342 posisi): TP2 dimatikan — sisa 60 % jadi moonbag trailing. true = hidupkan lagi.
    tp2Aktif: z.boolean().default(false),
    // 11 Sep 2026 malam (user "hitung semua… terapkan", grid 4.368 kombinasi × 346 posisi F4* 14 hari, src2/alat/uji-exit-grid.cjs):
    // SL −50 % (SL-35 terburuk kedua; tanpa SL: drawdown 16–19 per $1 → tidak), TP1 +80 % jual 50 %, trailing 35 % segera setelah TP1,
    // lantai impas. Hasil per $1: 1,335 → 1,401 (tanpa 3 terbaik 1,222 → 1,288; jalur ≥24 jam 1,189 → 1,250).
    tp1NaikPct: z.number().min(5).default(80),
    // TP1 per chain (user 12 Sep 2026: "bsc trial TP 60 persen paper") — BSC live sedang dijeda, jadi ini uji paper.
    // Kosongkan entri untuk kembali ke tp1NaikPct. Hanya varian ber-tangga baku (F4/F4b/F5/F5b/FF/FW-uji); F4R pakai uji.f4r.tp1Pct.
    tp1PctChain: z.record(z.string(), z.number().min(5)).default({ bsc: 60 }),
    tp1JualPorsi: z.number().min(0.05).max(0.95).default(0.5),
    slStandarPct: z.number().min(5).max(95).default(50),         // SL sebelum TP1 varian ber-tangga baku (F/W/K tetap 35 sendiri)
    // Trailing 50 (user 11 Sep malam: "35 % di live selalu kena kemudian terbang"; uji-trailing-runner.cjs: 35 vs 50 rata sama 1,393/1,383,
    // keluar trailing 148 → 95, runner ≥10× 4,39 → 4,70; GMGN memakai puncak tick jadi 35 % di live lebih ketat dari paper).
    trailingMoonbagPct: z.number().min(5).max(90).default(51), // user 11 Sep malam: "trailing 51 persen saja"
    lantaiMoonbagPct: z.number().min(-50).max(50).default(0),    // lantai profit moonbag varian ini; 0 = impas (global kunciProfitMinPct 12 tetap untuk W/K)
    // Bundler lumayan tinggi → di TP jual SEMUA (tanpa moonbag), token begitu
    // biasanya rug sendiri ke depannya (aturan user)
    jualHabisJikaBundler: z.boolean().default(true),
    stopLossStruktural: z.boolean().default(true),
    takeProfit: z.array(TakeProfitSchema).min(1),
    trailingStopPct: z.number().min(1).max(95).nullable().default(null),
    // Trailing baru AKTIF setelah posisi untung sekian persen (jangan aktif saat
    // masih rugi — kalau tidak, trailing malah memperbesar kerugian)
    trailingAktifSetelahPct: z.number().min(0).default(30),
    // Lantai kunci profit: begitu trailing aktif, SL TIDAK PERNAH turun di bawah
    // harga masuk + sekian persen → "kalau turun pun tetap profit"
    kunciProfitMinPct: z.number().min(0).default(12),
    kedaluwarsaLadderJam: z.number().min(1).default(24),
    // Ladder adaptif: rung di bawah nilai ini digabung, karena memecah posisi
    // kecil jadi banyak transaksi membakar biaya tetap (riset: $20 dengan 3 rung
    // = 12,6% biaya vs 8,3% sekali beli)
    minRungUsd: z.number().min(0).default(15),
  }),
  // Dewan AI: dossier token dikirim ke beberapa model AI BERBEDA (via NVIDIA NIM,
  // gratis) — sinyal hanya lolos kalau minimal N model setuju. "3 AI setuju =
  // kemungkinan benar lebih tinggi" (permintaan user).
  // 10 Sep 2026: JALUR RUNTIME DEWAN AI DIBUANG (0 suara nyata dari 57.985 keputusan 3 hari;
  // belajar/dewanAi.ts & dewanLatar.ts dihapus, gerbang "dewanAi" tidak ada lagi di pipa).
  // Blok ini SENGAJA dipertahankan apa adanya: `nvidiaApiKey` & `model` dipakai modul lain
  // yang sedang dibangun (agen pembaca). Jangan ganti nama kuncinya. aktif/minSetuju/
  // lolosSaatDewanMati/vetoLajurEarly/diJalurKeputusan kini tidak dibaca siapa pun.
  dewanAi: z.object({
    aktif: z.boolean().default(false),
    nvidiaApiKey: z.string().nullable().default(null),
    minSetuju: z.number().int().min(1).default(2),
    // Kalau SEMUA model AI error (API down), apakah sinyal tetap boleh lolos?
    // Default false: lebih baik melewatkan peluang daripada masuk tanpa pemeriksa.
    lolosSaatDewanMati: z.boolean().default(false),
    // Lajur EARLY: Dewan hanya catatan (keputusan user 3 Sep 2026). 12 sidang early
    // 2 Sep: yang diveto memuat 4 pemenang besar ($WOJAK +391%, $JERK +287%), yang
    // diloloskan 3 pemenang dari 11 — veto membuang pemenang, dan menambah 75 dtk.
    vetoLajurEarly: z.boolean().default(false),
    // Dewan di jalur keputusan (menunggu & bisa memveto) — false sejak 3 Sep 2026 sore:
    // 4 hari data = 0 veto, tanpa daya pisah, median tunggu 72 dtk. Dewan kini bersidang
    // BELAKANGAN sebagai pembaca narasi (belajar/dewanLatar.ts) dan tidak menunda proposal.
    diJalurKeputusan: z.boolean().default(false),
    model: z.array(z.string()).default([
      "meta/llama-3.3-70b-instruct",
      "nvidia/llama-3.1-nemotron-70b-instruct",
      "mistralai/mixtral-8x22b-instruct-v0.1",
    ]),
  }).default({
    aktif: false,
    nvidiaApiKey: null,
    minSetuju: 2,
    lolosSaatDewanMati: false,
    vetoLajurEarly: false,
    diJalurKeputusan: false,
    model: [
      "meta/llama-3.3-70b-instruct",
      "nvidia/llama-3.1-nemotron-70b-instruct",
      "mistralai/mixtral-8x22b-instruct-v0.1",
    ],
  }),
  // Wallet pantauan (whale/KOL yang winrate tinggi & suka hold)
  walletPantau: z.object({
    // Jual otomatis kalau wallet pantauan yang ikut pegang mulai buang barangnya
    autoJualIkutWallet: z.boolean().default(false),
    // Kalau ikut wallet tipe FLIPPER (beli→shill→jual cepat), TP cepat di +X%
    tpIkutFlipperPct: z.number().min(5).default(30),
    // Deteksi bot scalping: transaksi per hari di atas ini = bot, bukan trader
    maxTxPerHariBot: z.number().min(5).default(30),
    // --- Saringan anti-scammer (pelajaran dari wallet pemompa grafik tangga) ---
    minModalHistorisUsd: z.number().min(0).default(500), // tolak wallet debu/baru
    minTransaksiBeli: z.number().min(0).default(10), // harus punya riwayat
    minTransaksiJual: z.number().min(0).default(5), // WAJIB pernah mencairkan profit
    minWinratePct: z.number().min(0).max(100).default(50),
    // Kenaikan di atas ini = artefak data / manipulasi, bukan pemenang sungguhan
    maxKenaikanWajarPct: z.number().min(100).default(5000),
  }).default({
    autoJualIkutWallet: false, tpIkutFlipperPct: 30, maxTxPerHariBot: 30,
    minModalHistorisUsd: 500, minTransaksiBeli: 10, minTransaksiJual: 5, minWinratePct: 50,
    maxKenaikanWajarPct: 5000,
  }),
  // Ukuran posisi dihitung dari RISIKO, bukan angka tetap (prinsip O5 user):
  //   size = (modalKerja × risikoPerTrade%) ÷ stopLoss%
  sizing: z.object({
    modalKerjaUsd: z.number().min(10).default(150),
    risikoPerTradePct: z.number().min(0.1).max(25).default(5),
    minPosisiUsd: z.number().min(1).default(15),
    maxPosisiUsd: z.number().min(1).default(50),
    // Naikkan modal kerja hanya setelah edge terbukti (prinsip O9)
    minSampelSebelumNaik: z.number().int().min(1).default(30),
  }).default({
    modalKerjaUsd: 150, risikoPerTradePct: 5, minPosisiUsd: 15,
    maxPosisiUsd: 50, minSampelSebelumNaik: 30,
  }),
  progresiModal: z.object({
    aktif: z.boolean().default(true),
    modalDasarUsd: z.number().min(1).default(100),
    kelipatanSetelahMenang: z.number().min(1.1).default(2),
    maxLangkah: z.number().int().min(1).max(6).default(2),
    resetSetelahKalah: z.boolean().default(true),
    kunciProfit: z.boolean().default(true),
  }),
  narasi: z.object({
    aktif: z.boolean().default(true),
    umurHari: z.number().min(1).default(5),
    boostSkorMaks: z.number().min(0).max(30).default(15),
    // Hanya coin yang benar-benar terbang yang boleh melahirkan narasi baru
    kenaikanPemenangPct: z.number().min(20).default(300),
    mcapMinPemenangUsd: z.number().min(0).default(150000),
  }),
  // Model biaya berbasis riset biaya nyata Solana 2026 (sumber primer: Solana docs,
  // Jito API, Jupiter docs, pump.fun help, GMGN docs). Lihat rencana untuk rinciannya.
  paper: z.object({
    saldoAwalUsd: z.number().min(10).default(1000),
    slippageDasarPct: z.number().min(0).default(1.0),
    // pump.fun/PumpSwap 1,25% pada mcap kecil — BUKAN 0,25% seperti Raydium
    feeDexPct: z.number().min(0).default(1.0),
    feeGmgnPct: z.number().min(0).default(1.0),
    // Biaya tetap per transaksi dipisah agar dampaknya pada posisi kecil terlihat.
    // Default = setelan bawaan bot (0,001 SOL ≈ $0,103) yang 100–500× harga jaringan.
    priorityFeeUsd: z.number().min(0).default(0.103),
    jitoTipUsd: z.number().min(0).default(0.103),
    baseFeeUsd: z.number().min(0).default(0.001),
    // Sewa akun token (ATA) — deposit refundable, bukan fee
    sewaAkunTokenUsd: z.number().min(0).default(0.209),
    klaimSewaAkun: z.boolean().default(true),
    maxPriceImpactPct: z.number().min(1).default(15),
    // Gerbang: tolak trade kalau biaya pulang-pergi melebihi ini (% dari posisi)
    batasBiayaPulangPergiPct: z.number().min(0).default(10),
    // BIAYA TETAP PER TRANSAKSI PER CHAIN (10 Sep 2026). Sebelumnya semua chain memakai
    // angka Solana (priority + Jito tip + base ≈ $0,207/tx) → BSC dilebihkan ~15×.
    // Terukur dari live_trades.gas_usd server 10 Sep 2026:
    //   bsc       n=16 tx, median $0,0143, p90 $0,0316, ~2,9 tx/posisi
    //   robinhood n=54 tx, median $0,332, p90 $0,962, ~2,7 tx/posisi
    // null = pakai jumlah priorityFeeUsd + jitoTipUsd + baseFeeUsd (perilaku lama; Solana TIDAK diubah).
    // base belum pernah live → tebakan L2 kasar, ganti bila sudah ada data.
    // Sewa akun token (ATA) hanya dibebankan untuk solana (EVM tidak punya sewa akun).
    biayaTetapPerTxUsd: z.object({
      solana: z.number().min(0).nullable().default(null),
      bsc: z.number().min(0).nullable().default(0.014),
      robinhood: z.number().min(0).nullable().default(0.33),
      base: z.number().min(0).nullable().default(0.02),
      arc: z.number().min(0).nullable().default(0.004), // basefee tetap 20 gwei, swap ≈ $0,004 (docs Arc, 15 Sep 2026)
    }).default({ solana: null, bsc: 0.014, robinhood: 0.33, base: 0.02, arc: 0.004 }),
  }),
  // LAJUR EARLY CALL — token sangat muda (data belum lengkap) tapi wallet pintar
  // sudah masuk. Risiko tinggi: syarat umur dilepas, chart boleh buta, tapi
  // struktur peluncuran lebih ketat, posisi lebih kecil, TP cepat, time stop.
  earlyCall: z.object({
    aktif: z.boolean().default(true),
    umurMaksMenit: z.number().min(5).default(60),
    likuiditasMinUsd: z.number().min(0).default(8000),
    volume1JamMinUsd: z.number().min(0).default(3000),
    minSmartMoney: z.number().int().min(0).default(5),
    minKol: z.number().int().min(0).default(2),
    // Data 6 jam: token muda ber-wallet-pintar bundle median 4%, p75 27% (HeeHaw 152x: 27%);
    // 30% meloloskan ~80% dan tetap membuang yang 40%+ (kuartil terburuk).
    maksBundlePct: z.number().min(0).max(100).default(30),
    maksTop10Pct: z.number().min(0).max(100).default(30),
    skorMinimum: z.number().min(0).max(100).default(70),
    porsiModal: z.number().min(0.1).max(1).default(0.5),
    tpPct: z.number().min(5).default(30),
    timeStopMenit: z.number().min(10).default(90),
    timeStopMinNaikPct: z.number().default(10),
    // Batas biaya pulang-pergi khusus early (posisi setengah di pool muda → biaya tetap
    // jadi porsi besar). TP +30% masih positif sampai ~12%.
    batasBiayaPct: z.number().min(1).default(12),
    // Batas MCAP early. 2 Sep malam, 16 keputusan early: semua yang dinilai pada
    // MCAP ≥ $150k turun 43–72% dalam 10–30 menit; yang naik hanya < $50k.
    // "Early" = MCAP masih kecil; token 12 menit ber-MCAP $790k adalah puncak.
    mcapMaksUsd: z.number().min(10_000).default(100_000),
    // Umur minimum early. 5 proposal early pertama (2 Sep 19:43–20:04): yang berumur
    // 6 & 8 menit ($GPRO, $SKINNYCOIN) −83% / −77%; dari 8 token early < 15 menit,
    // 7 turun 50–83%. Riset: 85% sniper keluar < 5 menit, rug median ~14 menit.
    umurMinMenit: z.number().min(0).default(15),
    // Sisa dump bukan early. 31 proposal (2–3 Sep): yang MCAP-nya < 50% dari puncak
    // sebelumnya ($BEAVER 288k→87k, $ROBINCOIN 198k→65k, $PLATY 114k→25k) median
    // −57%; yang ≥ 50% memuat semua pemenang besar ($SEND +362%, $JERK +183%).
    minRasioDariPuncak: z.number().min(0).max(1).default(0.5),
  }).default({
    aktif: true, umurMaksMenit: 60, likuiditasMinUsd: 8000, volume1JamMinUsd: 3000,
    minSmartMoney: 5, minKol: 2, maksBundlePct: 30, maksTop10Pct: 30, skorMinimum: 70,
    porsiModal: 0.5, tpPct: 30, timeStopMenit: 90, timeStopMinNaikPct: 10, batasBiayaPct: 12,
    mcapMaksUsd: 100_000, umurMinMenit: 15, minRasioDariPuncak: 0.5,
  }),
  // Feed sinyal resmi GMGN (uji coba, keputusan user 3 Sep 2026): 12 = smart money
  // membeli, 13 = call platform. Token yang muncul masuk antrean call smart money.
  sinyalGmgn: z.object({
    aktif: z.boolean().default(true),
    jenis: z.array(z.number().int()).default([12, 13]),
    maksPerChain: z.number().int().min(1).default(5),
    // 5 menit: bobot 3 per chain pada kuota OpenAPI; token_info hilang 48%→60% saat 3 menit
    intervalMenit: z.number().min(1).default(5),
    umurMaksMenit: z.number().min(1).default(30), // sinyal lebih tua dari ini diabaikan
  }).default({ aktif: true, jenis: [12, 13], maksPerChain: 5, intervalMenit: 5, umurMaksMenit: 30 }),
  // UKURAN MENGIKUTI KUALITAS BUKTI (kerangka trenching user: "evidence lemah → small
  // size, evidence kuat → larger size, jangan semua trench diberi size sama").
  // Skor ≥ skorPenuh → 100% ukuran; di antaranya → porsiSedang; di bawah skorSedang → porsiKecil.
  skalaBukti: z.object({
    aktif: z.boolean().default(true),
    skorPenuh: z.number().min(0).max(100).default(85),
    skorSedang: z.number().min(0).max(100).default(75),
    porsiSedang: z.number().min(0.1).max(1).default(0.75),
    porsiKecil: z.number().min(0.1).max(1).default(0.5),
  }).default({ aktif: true, skorPenuh: 85, skorSedang: 75, porsiSedang: 0.75, porsiKecil: 0.5 }),
  // Mode AUTO: hanyaSupport = eksekusi otomatis hanya untuk rencana yang seluruh
  // rung-nya order limit di support (beli saat harga turun), bukan beli market.
  autoAped: z.object({
    hanyaSupport: z.boolean().default(true),
  }).default({ hanyaSupport: true }),
  // UJI A/B lajur early (arahan user 3 Sep 2026): tiap proposal early dibuka sebagai
  // DUA posisi paper pada token & harga masuk yang sama —
  //   B = aturan bot: TP +30% jual semua
  //   A = TP +100% jual 70%, sisa 30% moonbag sampai 4× (SL sisa dinaikkan ke BEP)
  //   C = "langsung aped": beli market seketika bila MCAP < apedUnderMcapUsd, exit seperti A
  // (Uji A/B/C paper — tp1Pct/tp1Porsi/moonbagKali/autoSaatUji — DIBUANG 4 Sep 2026 18:00;
  //  yang tersisa: saklar `aktif` = jalur C lajur early (dipakai gerbang persona/syaratPasar/
  //  kandidat/jalurC) beserta syarat & pelonggaran gerbangnya.)
  ujiEarly: z.object({
    aktif: z.boolean().default(true),
    apedUnderMcapUsd: z.number().min(0).default(10_000),
    // Syarat masuk varian C sendiri (arahan user 3 Sep siang): MCAP < apedUnderMcapUsd
    // DAN smart money ≥ minSmartMoneyC (lajur early biasa tetap earlyCall.minSmartMoney).
    // Token yang lolos hanya lewat syarat ini dibuka sebagai C saja (tanpa A/B).
    minSmartMoneyC: z.number().int().min(0).default(3),
    // Lantai pasar khusus jalur C: token < $10k umumnya masih di kurva launchpad
    // (MCAP ~$3k, "likuiditas" ~$6k) — lantai early biasa ($5k/$8k) menahannya semua.
    mcapMinC: z.number().min(0).default(2_000),
    likuiditasMinC: z.number().min(0).default(4_000),
    // Pelonggaran gerbang khusus jalur C (disetujui user 3 Sep 16:20): token < $10k hampir
    // tidak pernah punya 40 holder / skor 70, sehingga varian C tidak pernah terpicu.
    // Hanya berlaku bila syarat C terpenuhi (MCAP < apedUnderMcapUsd & smart ≥ minSmartMoneyC).
    holderMinC: z.number().int().min(0).default(20),
    skorMinC: z.number().min(0).max(100).default(50),
  }).default({ aktif: true, apedUnderMcapUsd: 10_000, minSmartMoneyC: 3, mcapMinC: 2_000, likuiditasMinC: 4_000, holderMinC: 20, skorMinC: 50 }),
  // Pembaca narasi SOSIAL (user 3 Sep 2026 sore; blok `narasi` lama = boost narasi berita): bahan untuk Dewan AI belakangan —
  // profil DexScreener (gratis), website token, X via twitterapi.io (opsional, bayar per
  // permintaan ±$0,006/proposal, TANPA akun X; kunci dipasang lewat scripts/pasang-kunci-x.cjs).
  narasiSosial: z.object({
    aktif: z.boolean().default(true),
    bacaWebsite: z.boolean().default(true),
    xApiKey: z.string().nullable().default(null),
    maksTweet: z.number().int().min(5).max(50).default(20),
  }).default({ aktif: true, bacaWebsite: true, xApiKey: null, maksTweet: 20 }),
  // HOOD INTEL (hood.vantis.sh, arahan user 3 Sep 2026 malam): intelijen chain Robinhood —
  // skor runner/coil/mindshare/legit, forensik kontrak & sosial (honeypot/open-source/
  // renounced/pajak — GoPlus tidak mendukung RH; duplikat X/website/gambar, dev serial),
  // smart-feed (whale/smart buy), wallet pintar turunan on-chain. API JSON internal tanpa
  // kunci (nginx menolak UA curl → UA browser), diambil sopan tiap beberapa menit.
  hoodIntel: z.object({
    aktif: z.boolean().default(true),
    intervalMenit: z.number().min(1).default(3),
    intervalForensikMenit: z.number().min(5).default(15),
    intervalWalletMenit: z.number().min(10).default(60),
    runnerMin: z.number().min(0).max(100).default(70),
    legitMin: z.number().min(0).max(100).default(30),
    whaleMinUsd: z.number().min(0).default(2000),
    smartWalletSkorMin: z.number().min(0).max(100).default(50),
    smartMinUsd: z.number().min(0).default(100),
    alertTelegram: z.boolean().default(true),
    // Jendela buruan khusus token bersinyal HOOD (user 3 Sep malam: "longgarkan 96 jam
    // untuk runner HOOD") — runner/coil HOOD sering berumur berhari-hari. 720 jam = 30 hari.
    umurMaksJamSinyal: z.number().min(1).default(720),
    // Wallet "pintar" HOOD ke daftar pantau — false sejak 4 Sep 2026 (bot noise & riwayat kosong)
    walletKePantauan: z.boolean().default(false),
    // UJI VARIAN H (user 3 Sep malam: "trial auto ambil posisi"): proposal yang lahir dari
    // sinyal HOOD jenis autoJenis (sinyal ke-≤ maksSinyalKe; HOOD: "3rd+ signals measured no
    // added lift") dibuka otomatis di mode AUTO sebagai posisi market. Exit mengikuti
    // statistik HOOD sendiri: runner peak median 1.42x, 36% sentuh 2x, hold 24 jam median
    // 0.98x ("every fixed hold lost in backtest; take profit on the way up").
    autoUji: z.boolean().default(true),
    autoJenis: z.array(z.string()).default(["kol-converge", "runner", "coil-breakout", "launch-momentum"]),
    maksSinyalKe: z.number().int().min(1).default(2),
    tp1Pct: z.number().min(5).default(40),
    tp1Porsi: z.number().min(0.1).max(0.95).default(0.5),
    tp2Pct: z.number().min(10).default(100),
    tp2Porsi: z.number().min(0.1).max(0.95).default(0.3),
    moonbagKali: z.number().min(1.5).default(4),
    slPct: z.number().min(5).max(80).default(30),
    timeStopJam: z.number().min(1).default(12),
    timeStopMinNaikPct: z.number().default(10),
  }).default({ aktif: true, intervalMenit: 3, intervalForensikMenit: 15, intervalWalletMenit: 60, runnerMin: 70, legitMin: 30, whaleMinUsd: 2000, smartWalletSkorMin: 50, smartMinUsd: 100, alertTelegram: true, umurMaksJamSinyal: 720, walletKePantauan: false, autoUji: true, autoJenis: ["kol-converge", "runner", "coil-breakout", "launch-momentum"], maksSinyalKe: 2, tp1Pct: 40, tp1Porsi: 0.5, tp2Pct: 100, tp2Porsi: 0.3, moonbagKali: 4, slPct: 30, timeStopJam: 12, timeStopMinNaikPct: 10 }),
  // (Blok runner, walletRunner, walletFomo, gelombang, genuineFlow, walletPemenang DIBUANG 4 Sep 2026
  //  18:00 bersama varian R/Y/F2/V/Q/X — arahan user "tidak efektif"; data diarsipkan.)
  // UJI VARIAN LANGSUNG (user 3 Sep 2026 malam): dagang/ujiVarian.ts membuka posisi paper langsung
  // tanpa gerbang penuh — K meta kucing/anjing, W bandarmology (≥2 wallet dikenal masuk dalam 60 mnt);
  // F/F4 dari alert copyfomo (belajar/alertFomo.ts).
  uji: z.object({
    aktif: z.boolean().default(true),
    // Chain tempat varian UJI boleh membuka posisi paper (user 4 Sep 2026 17:45: "yang jalan test
    // hanya bsc"). Tidak berlaku untuk varian pemandu live (F4 mengikuti gmgnTrade.chains).
    chains: z.array(z.enum(["solana", "bsc", "base", "robinhood", "arc"])).default(["solana", "bsc", "base", "robinhood"]),
    maksPosisiUji: z.number().int().min(1).default(15),
    maksBukaPerTick: z.number().int().min(1).default(3),
    maksPerVarian: z.number().int().min(1).default(6),
    kucingAnjing: z.boolean().default(true),
    konvergensiWallet: z.boolean().default(true),
    // Varian F: pembelian trader terpantau copyfomo (alert), cukup besar, token kecil & muda
    alertFomo: z.boolean().default(true),
    // 500 → 450 (user 14 Sep 2026, $TOOLS: ogle beli pertama $499,07 dilewati, lalu bot masuk di beli ke-2 pada 1,9× — "disengaja ini")
    alertFomoMinUsd: z.number().min(0).default(450),
    alertFomoMcapMaksUsd: z.number().min(10_000).default(3_000_000),
    alertFomoUmurMaksJam: z.number().min(1).default(48),
    // Varian F4 (user 4 Sep 2026 15:00, untuk LIVE): sinyal persis F,
    // +43% jual 40%, +130% jual 30%, sisa 30% moonbag TRAILING 35% dari puncak (aktif setelah 2 TP,
    // lantai BEP+12%). Replay 56 posisi F: per $1 → F 1,28, F3 1,77, moonbag trailing 2,02.
    alertFomoTrailing: z.boolean().default(true),
    firstSignal: z.boolean().default(true), // varian FF: satu posisi per token dari sinyal yang lebih dulu (FW atau alert)
    // Varian F5 (user 5 Sep 2026 13:30): alert copyfomo di BSC pada token MATANG (di luar batas F) —
    // umur ≤ alertFomoBscUmurMaksJam, MCAP ≤ alertFomoBscMcapMaksUsd; saringan & exit seperti F4; paper saja
    alertFomoBsc: z.boolean().default(true),
    alertFomoSolana: z.boolean().default(false),
    // VARIAN F4A — ARC PAPER (rencana Arc 15 Sep 2026): alert copyfomo chain arc; exit v2 Robinhood; umur token & MC dibatasi
    alertFomoArc: z.boolean().default(true),
    arcF4a: z.object({
      umurMaksJam: z.number().min(0.1).default(6),
      mcapMaksUsd: z.number().min(0).default(500_000),
      liqMinUsd: z.number().min(0).default(10_000),
      // token bonding curve launchpad (Gecko: likuiditas tak diketahui) → syarat volume 24 jam sebagai ganti likuiditas
      volMinTanpaLiqUsd: z.number().min(0).default(20_000),
      slPct: z.number().min(5).max(95).default(30),
      tp1Pct: z.number().min(5).default(43),
      tp1Porsi: z.number().min(0.05).max(1).default(0.5),
      trailingPct: z.number().min(5).max(90).default(40),
      timeStopMenit: z.number().int().min(5).default(60),
    }).default({ umurMaksJam: 6, mcapMaksUsd: 500_000, liqMinUsd: 10_000, volMinTanpaLiqUsd: 20_000, slPct: 30, tp1Pct: 43, tp1Porsi: 0.5, trailingPct: 40, timeStopMenit: 60 }),
    // DAFTAR BLOKIR TRADER (user 7 Sep 2026, "buang dari semua daftar, wallet sampah ini"): handle di sini
    // diabaikan TOTAL — alertnya disimpan untuk riwayat tapi tidak membuka varian apa pun, walletnya tidak
    // dipantau on-chain (FW) dan tidak dipelajari lagi. rodotfun: 56 beli, median −85% s/d −96% di semua chain,
    // 20 posisi paper −$21,90 (10 posisi F4 −$11,86).
    handleBlokir: z.array(z.string()).default(["rodotfun"]),
    // BLOKIR PER CHAIN (user 14 Sep 2026: picadura Robinhood 1 menang dari 6 hari itu, −$60,47 live; di Solana tetap bagus) —
    // alert handle ini di chain itu disimpan untuk riset tapi tidak membuka varian apa pun (F/F4/F4R/FF/AB → tidak ada live).
    handleBlokirChain: z.record(z.string(), z.array(z.string())).default({ robinhood: ["picadura"] }),
    // VARIAN INSIDER "I" (user 8 Sep 2026 02:20 WIB "buat varian insider"): wallet on-chain pilihan (bukan copyfomo)
    // dipantau langsung di chain lewat pemantau FW; belinya membuka paper varian I dengan exit F4. Awal: 0x0d7e3aeb…
    // Robinhood — 4 dari 4 token yang disentuh lari ≥ 3×, selalu masuk ≤ 60 mnt, aktif baru 2 hari (insider atau kebetulan).
    walletInsider: z.record(z.string(), z.array(z.string())).default({ robinhood: ["0x0d7e3aeb39fc341806d7fe46e4491e4575189d5b"] }),
    minBeliInsiderUsd: z.number().min(0).default(50), // beli insider bisa kecil; ambang FW ($500) tidak dipakai
    // VARIAN A — pengikut wallet "afeng" di BSC (permintaan user 10 Sep 2026). Paper saja.
    // Exit meniru cara dia: TP BERTAHAP, sisakan 20% moonbag, dan ikut keluar begitu dia menjual.
    // Angka dari simulasi 106 token afeng: stop ketat & time stop pendek lebih baik. Uji belah dua
    // memberi -5,8% vs +13,0%, jadi ini ALAT UKUR, bukan strategi yang sudah terbukti.
    afeng: z.object({
      aktif: z.boolean().default(false),
      wallet: z.string().default("0xbf004bff64725914ee36d03b87d6965b0ced4903"),
      chain: z.string().default("bsc"),
      modalUsd: z.number().min(0.5).default(2.5),
      minBeliUsd: z.number().min(0).default(100),
      slPct: z.number().min(1).max(90).default(20),
      timeStopMenit: z.number().int().min(1).default(30),
      trailingMoonPct: z.number().min(1).max(90).default(40),
      maksPosisi: z.number().int().min(1).default(4),
      maksPerHari: z.number().int().min(1).default(12),
      ikutKeluarSaatDiaJual: z.boolean().default(true),
      // jualPorsi = bagian dari SISA (seperti varian lain): 0,30 / 0,4286 / 0,50 = 30%/30%/20% dari modal awal, sisa 20% moonbag.
      tp: z.array(z.object({ naikPct: z.number(), jualPorsi: z.number() })).default([{ naikPct: 40, jualPorsi: 0.30 }, { naikPct: 100, jualPorsi: 0.4286 }, { naikPct: 200, jualPorsi: 0.50 }]),
    }).default({ aktif: false, wallet: "0xbf004bff64725914ee36d03b87d6965b0ced4903", chain: "bsc", modalUsd: 2.5, minBeliUsd: 100, slPct: 20, timeStopMenit: 30, trailingMoonPct: 40, maksPosisi: 4, maksPerHari: 12, ikutKeluarSaatDiaJual: true, tp: [{ naikPct: 40, jualPorsi: 0.30 }, { naikPct: 100, jualPorsi: 0.4286 }, { naikPct: 200, jualPorsi: 0.50 }] }),
    // PERPUTARAN BOT (user 8 Sep 2026 05:00 WIB, ELEPHANT: 555 tx/mnt vs median 14 token lain, volume 129% likuiditas per
    // menit vs 5%, pembeli ulang 25%): token yang aliran transaksinya jauh melampaui jumlah holder ditopang bot yang bisa
    // hilang serentak → begitu untung ≥ jualDiUntungPct, jual SEMUA, jangan tunggu TP bertahap. Data pengumpul mikro.
    perputaranBot: z.object({
      aktif: z.boolean().default(true),
      varian: z.array(z.string()).default([]), // kosong = SEMUA varian (user 9 Sep 2026)
      txPer100Holder: z.number().default(20), // median 40 token: 5
      volLiqPct: z.number().default(50), // volume per menit ≥ 50% likuiditas (median 5%)
      jualDiUntungPct: z.number().default(20),
      // Syarat ketiga (9 Sep 2026, kalibrasi TOPBLAST vs GME20): 50 wallet tersibuk harus menguasai ≥ X% transaksi.
      // Bot sungguhan: GME20 56%, MONEROCHAN 54%. Kerumunan nyata: TOPBLAST 19%, ELEPHANT 17%, O1BOT 15%.
      konsentrasiTop50Pct: z.number().min(0).max(100).default(45),
      // Ukuran "50 wallet tersibuk" tidak berarti apa-apa bila wallet tercatat ≤ 50 (otomatis 100%).
      // Butuh minimal sekian wallet sebelum ukuran itu boleh dipakai (BUDDY 9 Sep: baru 21 wallet).
      minWalletKonsentrasi: z.number().int().min(50).default(150),
      menit: z.number().int().min(1).default(3),
    }).default({ aktif: true, varian: [], txPer100Holder: 20, volLiqPct: 50, jualDiUntungPct: 20, konsentrasiTop50Pct: 45, minWalletKonsentrasi: 150, menit: 3 }),
    pajakMaksPct: z.number().min(0).default(2), // user 7 Sep 2026 ($HEYI pajak 92%): pajak beli/jual > ini → semua varian & live lewati // F4S: F4 paper untuk Solana (trader inti, aturan & exit persis F4)
    alertFomoBscUmurMaksJam: z.number().min(1).default(168),
    alertFomoBscMcapMaksUsd: z.number().min(100_000).default(20_000_000),
    // VARIAN F4R — RUNNER ENGINE (10 Sep 2026, docs/RENCANA-RUNNER-ENGINE.md A, PDF Mage "Runner Detection"). Paper saja.
    // Entry PERSIS F4 (posisi kembar dibuka tepat saat F4 membuka, harga masuk sama); hanya EXIT yang berbeda:
    // state machine dari mikrostruktur (src2/runner/*). Ambang di bawah = TITIK AWAL walk-forward, bukan final.
    // EXIT F4S (Profit v1, PM 15 Sep 2026; grid 70 posisi F4S + 135 posisi F4* Solana 10 hari, jalur harga per menit): aktif = rencana
    // posisi F4S/F4Sb memakai angka ini alih-alih tangga baku. Server: SL 30, TP1 +80 jual 50, TP2 +150 jual 50 sisa, trailing 40 sesudah TP2.
    f4sExit: z.object({
      aktif: z.boolean().default(false),
      slPct: z.number().min(5).max(95).default(30),
      tp1Pct: z.number().min(5).default(80),
      tp1Porsi: z.number().min(0.05).max(1).default(0.5),
      tp2Pct: z.number().min(10).nullable().default(150),
      tp2Porsi: z.number().min(0.05).max(1).default(0.5),
      trailingPct: z.number().min(5).max(90).default(40),
      trailingSetelahTp: z.number().int().min(0).max(2).default(2),
      timeStopMenit: z.number().int().min(10).default(240),
    }).default({ aktif: false, slPct: 30, tp1Pct: 80, tp1Porsi: 0.5, tp2Pct: 150, tp2Porsi: 0.5, trailingPct: 40, trailingSetelahTp: 2, timeStopMenit: 240 }),
    f4r: z.object({
      aktif: z.boolean().default(false),
      ikutTraderBaru: z.boolean().default(false), // true = F4b (trader baru) juga dikembari (kode tetap F4R)
      jendelaPendekMenit: z.number().int().min(2).default(5),
      jendelaPanjangMenit: z.number().int().min(5).default(15),
      lihatMundurMenit: z.number().int().min(0).default(20), // deret harga sebelum masuk ikut dibaca (struktur swing low pra-entry)
      minMenitData: z.number().int().min(1).default(5), // baris mikro minimal dalam jendela panjang sebelum state dipercaya
      minMenitState: z.number().int().min(0).default(4), // umur posisi minimal sebelum state boleh menjual
      halusMenit: z.number().int().min(1).default(3), // skor state = rata-rata skor sesaat N menit terakhir (anti kedip)
      kedalamanSwingPct: z.number().min(1).default(8), // swing low bermakna: turun ≥ ini dari puncak lokal sebelumnya
      bufferSwingPct: z.number().min(0).default(3), // SL = swing low × (1 − ini%)
      lantaiKerasPct: z.number().min(5).max(95).default(50), // SL keras sebelum TP1 saat data runner cukup
      lantaiTanpaDataPct: z.number().min(5).max(95).default(35), // SL keras saat data runner belum cukup (= SL F4; tanpa bukti absorpsi jangan tahan lebih dalam)
      lantaiSetelahTp1Pct: z.number().default(-30), // lantai sisa sesudah TP1 relatif harga masuk saat data cukup (riset 69 F4: 0 moonbag ke bawah −30%)
      lantaiSetelahTp1TanpaDataPct: z.number().default(12), // lantai sisa sesudah TP1 saat data belum cukup (= BEP+12% F4)
      skorTahan: z.number().min(0).max(100).default(65), // jebol swing low ditahan bila skor ≥ ini (REACCUMULATION ke atas)
      keluarDistribusiHanyaSaatRugi: z.boolean().default(true),
      tp1Pct: z.number().min(1).default(43),
      tp1Porsi: z.number().min(0.05).max(1).default(0.4),
      // TP2 + MOONBAG TANPA SL (user 14 Sep 2026: "robinhood banyak kena balik arah malah rugi.. setelah TP1, jika mencapai 170%
      // segera TP2 50%-nya dan sisakan moonbag tanpa SL setelah TP2"). tp2Pct null = mati; porsi = dari sisa saat itu (60% × 50% =
      // 30% posisi awal); hanya chain di tp2Chains. Sesudah TP2: tanpa lantai/TSL/state/time stop/thesis stop, order cadangan GMGN
      // dibatalkan; hanya rug (likuiditas runtuh) & jual manual/darurat yang menjual moonbag.
      tp2Pct: z.number().min(1).nullable().default(150), // 170 → 150 (user 14 Sep 2026 malam: "TP 2 di 150 persen saja")
      tp2Porsi: z.number().min(0.05).max(1).default(0.5),
      tp2Chains: z.array(z.string()).default(["robinhood"]),
      moonbagTanpaSlSetelahTp2: z.boolean().default(true),
      // Profit v1 (PM 15 Sep 2026): sesudah TP1 SL ≥ puncak × (1 − N%). null = mati (perilaku lama). Server: 40.
      trailingSetelahTp1Pct: z.number().min(5).max(90).nullable().default(null),
      timeStopMenit: z.number().int().min(1).default(240),
      minNaikPct: z.number().default(10),
      batasState: z.object({
        dead: z.number().default(40), distribusi: z.number().default(55), recovery: z.number().default(65), reakumulasi: z.number().default(75), ekspansi: z.number().default(85),
      }).default({ dead: 40, distribusi: 55, recovery: 65, reakumulasi: 75, ekspansi: 85 }),
      catatVarian: z.array(z.string()).default([]), // varian lain yang state-nya ikut dicatat ke runner_state (tanpa aksi, tanpa Telegram), mis. ["F4"]
    }).default({ aktif: false, ikutTraderBaru: false, jendelaPendekMenit: 5, jendelaPanjangMenit: 15, lihatMundurMenit: 20, minMenitData: 5, minMenitState: 4, halusMenit: 3, kedalamanSwingPct: 8, bufferSwingPct: 3, lantaiKerasPct: 50, lantaiTanpaDataPct: 35, lantaiSetelahTp1Pct: -30, lantaiSetelahTp1TanpaDataPct: 12, skorTahan: 65, keluarDistribusiHanyaSaatRugi: true, tp1Pct: 43, tp1Porsi: 0.4, tp2Pct: 150, tp2Porsi: 0.5, tp2Chains: ["robinhood"], moonbagTanpaSlSetelahTp2: true, trailingSetelahTp1Pct: null, timeStopMenit: 240, minNaikPct: 10, batasState: { dead: 40, distribusi: 55, recovery: 65, reakumulasi: 75, ekspansi: 85 }, catatVarian: [] }),
  }).default({ aktif: true, chains: ["solana", "bsc", "base", "robinhood"], maksPosisiUji: 15, maksBukaPerTick: 3, maksPerVarian: 6, kucingAnjing: true, konvergensiWallet: true, alertFomo: true, alertFomoMinUsd: 450, alertFomoMcapMaksUsd: 3_000_000, alertFomoUmurMaksJam: 48, alertFomoTrailing: true, firstSignal: true, alertFomoBsc: true, alertFomoSolana: false, alertFomoArc: true, arcF4a: { umurMaksJam: 6, mcapMaksUsd: 500_000, liqMinUsd: 10_000, volMinTanpaLiqUsd: 20_000, slPct: 30, tp1Pct: 43, tp1Porsi: 0.5, trailingPct: 40, timeStopMenit: 60 }, pajakMaksPct: 2, handleBlokir: ["rodotfun"], handleBlokirChain: { robinhood: ["picadura"] }, walletInsider: { robinhood: ["0x0d7e3aeb39fc341806d7fe46e4491e4575189d5b"] }, minBeliInsiderUsd: 50, afeng: { aktif: false, wallet: "0xbf004bff64725914ee36d03b87d6965b0ced4903", chain: "bsc", modalUsd: 2.5, minBeliUsd: 100, slPct: 20, timeStopMenit: 30, trailingMoonPct: 40, maksPosisi: 4, maksPerHari: 12, ikutKeluarSaatDiaJual: true, tp: [{ naikPct: 40, jualPorsi: 0.30 }, { naikPct: 100, jualPorsi: 0.4286 }, { naikPct: 200, jualPorsi: 0.50 }] }, perputaranBot: { aktif: true, varian: [], txPer100Holder: 20, volLiqPct: 50, jualDiUntungPct: 20, konsentrasiTop50Pct: 45, minWalletKonsentrasi: 150, menit: 3 }, alertFomoBscUmurMaksJam: 168, alertFomoBscMcapMaksUsd: 20_000_000, f4sExit: { aktif: false, slPct: 30, tp1Pct: 80, tp1Porsi: 0.5, tp2Pct: 150, tp2Porsi: 0.5, trailingPct: 40, trailingSetelahTp: 2, timeStopMenit: 240 }, f4r: { aktif: false, ikutTraderBaru: false, jendelaPendekMenit: 5, jendelaPanjangMenit: 15, lihatMundurMenit: 20, minMenitData: 5, minMenitState: 4, halusMenit: 3, kedalamanSwingPct: 8, bufferSwingPct: 3, lantaiKerasPct: 50, lantaiTanpaDataPct: 35, lantaiSetelahTp1Pct: -30, lantaiSetelahTp1TanpaDataPct: 12, skorTahan: 65, keluarDistribusiHanyaSaatRugi: true, tp1Pct: 43, tp1Porsi: 0.4, tp2Pct: 150, tp2Porsi: 0.5, tp2Chains: ["robinhood"], moonbagTanpaSlSetelahTp2: true, trailingSetelahTp1Pct: null, timeStopMenit: 240, minNaikPct: 10, batasState: { dead: 40, distribusi: 55, recovery: 65, reakumulasi: 75, ekspansi: 85 }, catatVarian: [] } }),
  // KOL Fomo (arahan user 3 Sep 2026): wallet yang banyak diikuti di app Fomo, lewat
  // tape fomoscope.xyz (reseller independen; paket gratis per IP 30 req/menit).
  kolFomo: z.object({
    aktif: z.boolean().default(true),
    dasarUrl: z.string().default("https://api.fomoscope.xyz"),
    apiKey: z.string().nullable().default(null), // fsk_… bila berlangganan
    intervalLeaderboardMenit: z.number().min(5).default(60),
    intervalTapeMenit: z.number().min(1).default(3),
    minFollowerPantau: z.number().int().min(0).default(10_000), // masuk wallet pantauan
    maksWalletPantau: z.number().int().min(1).default(80),
    minFollowerAlert: z.number().int().min(0).default(50_000), // beli → alert Telegram + call
    alertTelegram: z.boolean().default(true),
    minUsdAlert: z.number().min(0).default(500), // beli di bawah ini diabaikan (dust/uji)
    // Tape sumber bisa tertinggal berjam-jam: pembelian lebih tua dari ini tetap disimpan
    // tetapi TIDAK dijadikan alert/call (tick pertama 3 Sep mengirim 14 alert berumur 9 jam).
    maksUmurAlertMenit: z.number().min(1).default(30),
  }).default({
    aktif: true, dasarUrl: "https://api.fomoscope.xyz", apiKey: null, intervalLeaderboardMenit: 60,
    intervalTapeMenit: 3, minFollowerPantau: 10_000, maksWalletPantau: 80, minFollowerAlert: 50_000,
    alertTelegram: true, minUsdAlert: 500, maksUmurAlertMenit: 30,
  }),
  // DAGANG LIVE via GMGN OpenAPI (keputusan user 4 Sep 2026: "mulai besok … sedikit uang untuk
  // trial di bsc / rh"). Cermin posisi paper varian whitelist dengan ukuran kecil tetap.
  // apiKey = kunci API akun dagang GMGN (dipasang lewat scripts/pasang-gmgn-trade.cjs, tidak lewat
  // chat); kunciTandaTangan = kunci PERMINTAAN Ed25519 di server (bukan kunci wallet; kunci wallet
  // tidak pernah ada di sisi kita). aktif hanya diubah user lewat /live_on & /live_off.
  gmgnTrade: z.object({
    aktif: z.boolean().default(false),
    apiKey: z.string().nullable().default(null),
    kunciTandaTangan: z.string().default("config/gmgn-signing.key"),
    walletEvm: z.string().nullable().default(null),
    walletSolana: z.string().nullable().default(null),
    chains: z.array(z.enum(["solana", "bsc", "base", "robinhood", "arc"])).default(["robinhood"]),
    varian: z.array(z.string()).default(["F"]),
    // Daftar varian live PER CHAIN (mengalahkan `varian` untuk chain itu). User 9 Sep 2026: BSC = F4, F, F5b.
    varianChain: z.record(z.string(), z.array(z.string())).default({}),
    // Varian yang ditunda 10 dtk sebelum dicerminkan: bila paper F4 token yang sama ikut terbuka, F4-lah yang dicerminkan
    // (F4 punya aturan perputaran bot & exit yang dipantau; F beku). F membuka 1 dtk lebih dulu dari F4.
    varianTunggu: z.array(z.string()).default(["F"]),
    modalPerPosisiUsd: z.number().min(1).default(10),
    // Modal PER CHAIN (mengalahkan modalPerPosisiUsd untuk chain itu). User 9 Sep 2026: robinhood $30.
    modalChainUsd: z.record(z.string(), z.number().min(1)).default({}),
    // Modal PER VARIAN (mengalahkan modalChainUsd & modalPerPosisiUsd). User 10 Sep 2026: varian A diuji live $2,50.
    modalVarianUsd: z.record(z.string(), z.number().min(0.5)).default({}),
    // UKURAN = % SALDO WALLET (17 Sep 2026, modal $40: satu posisi $40 dengan SL 35–50 % = separuh modal hilang sekali salah).
    // varian → persen saldo native chain saat beli; hasilnya dibatasi modalVarianUsd/modalChainUsd (atas) & modalMinUsd (bawah).
    // Simulasi rugdalio 14 hari dari $40: 25 % saldo → $167 (terendah $35,7); 100 % → $682 tapi terendah $28 & rugi beruntun 9×.
    modalPctSaldo: z.record(z.string(), z.number().min(1).max(100)).default({}),
    modalMinUsd: z.number().min(1).default(6),
    maksPosisiLive: z.number().int().min(1).default(5),
    maksBeliPerJam: z.number().int().min(1).default(6),
    maksRugiHarianUsd: z.number().min(1).default(30),
    // PROFIT v1 (PM 15 Sep 2026) — batas & rem PER CHAIN (Solana tidak boleh memakan jatah Robinhood dan sebaliknya).
    maksPosisiChain: z.record(z.string(), z.number().int().min(1)).default({ solana: 4, robinhood: 4, bsc: 4 }),
    maksBeliPerJamChain: z.record(z.string(), z.number().int().min(1)).default({ solana: 4, robinhood: 4, bsc: 4 }),
    maksBeliPerTokenPerHari: z.number().int().min(1).default(1),
    // Rem: rugi tertutup hari ini (WIB) ≥ N → beli chain itu berhenti sampai besok; rugi 7 hari ≥ N → chain dikeluarkan dari `chains`
    // (kembali paper, perlu dinyalakan manusia). Hanya posisi yang DIBUKA sesudah remSejakMs yang dihitung (riwayat lama tidak memicu rem).
    maksRugiHarianChainUsd: z.record(z.string(), z.number().min(1)).default({ solana: 12, robinhood: 12, bsc: 12 }),
    maksRugi7HariChainUsd: z.record(z.string(), z.number().min(1)).default({ solana: 24, robinhood: 24, bsc: 24 }),
    remSejakMs: z.number().min(0).default(0),
    // GERBANG LIVE v2 (Profit v1 A3, PM 15 Sep 2026): syarat tambahan sebelum beli live; setiap penolakan dicatat ke gerbang_bayangan
    // (posisi paper tetap berjalan → hasil "seandainya dibeli" terukur). Data live 105 posisi: MC alert < $100k +$216 (61 % menang),
    // $100–300k −$27; beli trader $1–3k +$112, ≥ $3k −$123; >1,4× harga trader rugi bersih. Solana paper 14 hari 300–500k tetap untung.
    gerbangV2: z.object({
      aktif: z.boolean().default(false),
      chains: z.array(z.string()).default(["solana", "robinhood"]),
      daftarHijauAwal: z.record(z.string(), z.array(z.string())).default({
        solana: ["binkieee", "rugdalio", "corleonefnf", "resellcalendar", "picadura", "frankdegods", "solswizzle"],
        robinhood: ["frankdegods", "rugdalio", "corleonefnf", "degentodisciple", "binkieee", "0xavast"],
      }),
      daftarHijauTambah: z.record(z.string(), z.array(z.string())).default({}),
      daftarHijauBuang: z.record(z.string(), z.array(z.string())).default({ robinhood: ["picadura", "rowdy", "loganlim_x"] }),
      ukuranTraderMinUsd: z.number().min(0).default(450),
      // Replay 15 Sep (84 live RH + 151 paper): ukuran ≤ $3k hanya membantu di Robinhood; di Solana beli besar trader tetap untung.
      ukuranTraderMaksChainUsd: z.record(z.string(), z.number().min(0)).default({ robinhood: 3000 }),
      // hijau = hanya trader di daftar hijau; merah = semua trader KECUALI daftar merah (terbukti rugi dengan exit kita / diblokir).
      // Replay: mode hijau membuang untung (Solana 35/70 posisi $76 vs merah 56/70 $160; RH live merah 14/84 $196 vs hijau 6/84 $88).
      modeDaftarChain: z.record(z.string(), z.enum(["hijau", "merah"])).default({ solana: "merah", robinhood: "merah" }),
      mcapMaksChainUsd: z.record(z.string(), z.number().min(0)).default({ solana: 500_000, robinhood: 500_000, bsc: 250_000 }),
      kelipatanBeliLanjutanMaks: z.number().min(1).default(1.5),
      skorRugMaks: z.number().min(0).max(100).default(55),
      liqMinChainUsd: z.record(z.string(), z.number().min(0)).default({ solana: 15_000, robinhood: 10_000, bsc: 10_000 }),
      // Tahap B0 (16 Sep 2026): masuk saat token > 24 jam rugi di kedua chain (RH −$18,8/3, Solana −$31,9/4); Dune user: 87,8 % profit
      // RH terjadi ≤ 2 jam umur token. Tanpa umur MINIMUM: <10 mnt untung untuk trader inti (+$161/7 hari), yang rugi = trader baru.
      umurMaksJamChain: z.record(z.string(), z.number().min(0)).default({ solana: 24, robinhood: 24 }),
      // varian yang edge-nya diukur pada aliran mentah (PT = alert copyfomo, AP = post pertama grup alpha) → gerbang v2
      // dilewati agar sebaran uji = sebaran live (AP juga tidak punya baris kol_alert pemicu sama sekali)
      varianBebas: z.array(z.string()).default(["PT", "AP", "MK"]),
      hijauJendelaHari: z.number().int().min(3).default(14),
      hijauMinAlert: z.number().int().min(1).default(8),
      hijauMinHit18: z.number().min(0).max(1).default(0.5),
      hijauMinPaper: z.number().int().min(1).default(5),
    }).default({
      aktif: false, chains: ["solana", "robinhood"],
      daftarHijauAwal: { solana: ["binkieee", "rugdalio", "corleonefnf", "resellcalendar", "picadura", "frankdegods", "solswizzle"], robinhood: ["frankdegods", "rugdalio", "corleonefnf", "degentodisciple", "binkieee", "0xavast"] },
      daftarHijauTambah: {}, daftarHijauBuang: { robinhood: ["picadura", "rowdy", "loganlim_x"] },
      ukuranTraderMinUsd: 450, ukuranTraderMaksChainUsd: { robinhood: 3000 }, modeDaftarChain: { solana: "merah", robinhood: "merah" }, mcapMaksChainUsd: { solana: 500_000, robinhood: 500_000, bsc: 250_000 },
      kelipatanBeliLanjutanMaks: 1.5, skorRugMaks: 55, liqMinChainUsd: { solana: 15_000, robinhood: 10_000, bsc: 10_000 },
      umurMaksJamChain: { solana: 24, robinhood: 24 }, varianBebas: ["PT", "AP", "MK"], hijauJendelaHari: 14, hijauMinAlert: 8, hijauMinHit18: 0.5, hijauMinPaper: 5,
    }),
    likuiditasMinUsd: z.number().min(0).default(5_000),
    slippageBeliPct: z.number().min(1).max(90).default(20),
    slippageJualPct: z.number().min(1).max(90).default(30),
    antiMev: z.boolean().default(true),
    // Solana: GMGN MENOLAK swap ber-condition_orders tanpa priority_fee + tip_fee (400 "priority_fee is required", COINCAT BP
    // 19 Sep 2026 20:51 WIB — beli live gagal). Satuan SOL, minimum GMGN 0.00001. Dipasang di SEMUA swap Solana.
    priorityFeeSol: z.number().min(0.00001).max(0.01).default(0.0005),
    tipFeeSol: z.number().min(0.00001).max(0.01).default(0.0002),
    // Tingkat gas EVM dari /v1/trade/gas_price: "rendah" = tier low (user: "termurah yang masih
    // jalan"; di Robinhood low & average sama-sama ±6 dtk), "normal" = average, "cepat" = high
    gasTingkat: z.enum(["rendah", "normal", "cepat"]).default("rendah"),
    // Pra-cek quote sebelum beli live (4 Sep 2026 15:05, $CRCL gas $2,94 dari $13): rute ≥ maksHopRute
    // hop = gas mahal & pool tipis → lewati; nilai keluar quote < (100 − maksRugiQuotePct)% → lewati.
    maksHopRute: z.number().int().min(2).default(3),
    maksRugiQuotePct: z.number().min(1).max(50).default(12),
    // Taksiran gas dari gas_limit quote (× harga gas × 0,6) melebihi % ini dari posisi → lewati
    maksGasPct: z.number().min(1).max(50).default(8),
    // JARING PENGAMAN KEDUA (user 5 Sep 2026 22:30): order kondisi di sisi server GMGN yang ditempelkan ke
    // tiap beli live — tetap tereksekusi walau bot mati/umpan harga rusak. SL cadangan sedikit di bawah SL
    // bot (bot bertindak dulu bila hidup); trailing 100% sisa setelah +trailingSetelahPct dengan drawdown.
    // ANTI-KEJAR LIVE (user 6 Sep 2026 00:40): beli live dilewati bila harga pool saat quote sudah > X% di
    // atas harga DexScreener saat sinyal ($Ponsan: +96% → beli di puncak lonjakan lalu SL). Lebih rendah = beli.
    antiKejarPct: z.number().min(0).default(40),
    // ANTI-KEJAR DARI HARGA TRADER (user 14 Sep 2026): beli live dilewati bila harga quote > N × harga beli trader pemicu.
    // Anti-kejar di atas memakai harga pool saat sinyal yang sering sudah ikut terbang (TWIN: live 1,55× harga picadura).
    // Data 91 posisi live tutup: ≤1,2× +$161 · 1,2–1,4× +$37 · >1,4× −$27. null = mati.
    antiKejarTraderKali: z.number().min(1).nullable().default(1.3),
    // 7 Sep 2026 ($1000000, $豹拉): saringan tambahan sebelum beli live
    maksKelipatanDariTrader: z.number().min(1).default(2.5), // harga pool saat sinyal ≥ 2,5× harga beli trader → terlambat, lewati
    bscHanyaLaunchpad: z.boolean().default(true), // BSC: hanya token lahir dari launchpad (four.meme/flap dll.) …
    bscLiqMinNonLaunchpadUsd: z.number().min(0).default(100_000), // … kecuali likuiditasnya ≥ ini (BREW $934k lolos, 豹拉 $57k tidak)
    top10MaksPct: z.number().min(0).default(35), // top-10 holder saat masuk di atas ini → lewati
    // Chain yang dicek top-10 holder & likuiditas sebelum beli live (11 Sep 2026: Solana ikut — bundler/sniper pump.fun).
    top10CekChains: z.array(z.string()).default(["bsc", "solana"]),
    // Lantai likuiditas per chain sebelum beli live (0/absen = tidak dicek). Solana: pool pump.fun tipis sulit dijual.
    liqMinMasukChainUsd: z.record(z.string(), z.number().min(0)).default({ solana: 15_000 }),
    // BATAS MCAP MASUK LIVE (user 11 Sep 2026 "di atas 1 juta tidak usah diambil"; uji paper 14 hari: <300k +0,58/$,
    // 300k–1jt +0,04/$, >1jt negatif). Live 4 hari (43 posisi): <300k +15 %, 300–500k +17 %, 500k–1jt −7 %, >1jt −49 % →
    // user 11 Sep malam: $500k. Hanya jalur live — saringan paper F4 (alertFomoMcapMaksUsd) tidak diubah. 0 = mati.
    mcapMaksMasukUsd: z.number().min(0).default(500_000),
    top10NaikMaksPoin: z.number().min(0).default(15), // top-10 naik > N poin sejak masuk → jual (umpan/konsentrasi)
    minVolumeBeli5mVsAlertPct: z.number().min(0).default(30), // BSC: volume DEX 5 mnt < N% ukuran alert → pembelian trader tidak terlihat
    pengamanServer: z.object({
      aktif: z.boolean().default(true),
      slTambahanPct: z.number().min(0).max(50).default(5), // SL server = SL rencana + ini (mis. 35 → 40)
      trailingSetelahPct: z.number().min(10).default(80), // trailing server aktif setelah naik sekian % (11 Sep malam: 80 = langsung setelah TP1)
      trailingDrawdownPct: z.number().min(5).max(90).default(51), // 11 Sep malam: 51 (35 di live terlalu ketat — puncak tick)
      // UJI TANPA SL (user 6 Sep 2026 01:10 "hapus SL dulu sementara kita coba"): order loss_stop tidak
      // dipasang; live hanya keluar lewat TP/trailing GMGN, thesis stop/rug/time stop bot
      tanpaSl: z.boolean().default(false),
      // EXIT DIPEGANG BOT (user 12 Sep 2026: "jalankan F4R saja, samakan aturan F4R ke live"): untuk varian ini GMGN hanya
      // memasang loss_stop + trailing bencana (tanpa TP), semua jual paper (TP1 runner, SL struktural, state DEAD/DISTRIBUSI,
      // TSL, time stop) dicerminkan ke live, dan stop dasar sesudah TP1 tidak dipasang (lantai diputuskan mesin runner).
      hanyaCadanganVarian: z.array(z.string()).default(["F4R"]),
      // SL DASAR setelah TP2 (user 7 Sep 2026, "BSC kejam turunnya"): setelah TP1+TP2 terjual, loss_stop GMGN untuk
      // seluruh sisa di lantai beli×(1+lantai%) — dipasang lewat beli jangkar kecil karena order kondisi hanya bisa
      // ditempel ke swap. Berlaku meski tanpaSl (ini pelindung untung, bukan SL awal).
      slDasarSetelahTp2Chains: z.array(z.string()).default(["bsc"]),
      // LANTAI SETELAH TP1 (user 7 Sep 2026, riset 69 posisi F4 on-chain: sesudah TP1 token entah lanjut TP2 atau ambruk
      // >30%; 7 dari 29 moonbag turun dulu ke bawah +12%, 0 ke bawah −30%) → lantai −30% dari beli: total posisi ≈ impas,
      // moonbag tidak terbunuh. Dipasang lewat jangkar seperti lantai TP2.
      slDasarSetelahTp1Chains: z.array(z.string()).default(["robinhood", "bsc"]),
      // 11 Sep 2026 (user, kasus FLYBRAIN): lantai TP1 dinaikkan −30 → +5 %. Backtest 822 posisi: ekspektasi semua lantai
      // −40…+20 % sama (≈1,88/$), impas+ hanya menukar 7 % pemenang terbunuh dengan "tidak pernah rugi setelah TP1".
      slDasarTp1LantaiPct: z.number().default(0), // 11 Sep: +5 % → impas (uji lantai: impas 1,316 vs +5 % 1,298)
      slDasarLantaiPct: z.number().min(0).default(12),
      slDasarJangkarUsd: z.number().min(1).default(2),
    }).default({ aktif: true, slTambahanPct: 5, trailingSetelahPct: 80, trailingDrawdownPct: 51, tanpaSl: false, hanyaCadanganVarian: ["F4R"], slDasarSetelahTp2Chains: ["bsc"], slDasarLantaiPct: 12, slDasarJangkarUsd: 2, slDasarSetelahTp1Chains: ["robinhood", "bsc"], slDasarTp1LantaiPct: 0 }),
    // VARIAN LIVE CV — kartu CONVICTION Solana (24 Sep 2026; backtest docs/riset/skrip/konviksi-bt/HASIL*.md: masuk di harga
    // kartu, tahan tanpa stop sampai 3×; stop/potong cepat/ikut jual KOL semuanya memperburuk). Kembar paper = ujiKertas
    // grup "conv_kartu3x". Modul src2/dagang/liveCv.ts; uji src2/alat/uji-live-cv.ts. BAKU MATI — hanya pemilik yang menyalakan.
    // Beli hanya bila cv.aktif && !hanyaData.aktif && gmgnTrade.aktif (tidak dijeda) && chain di cv.chains DAN gmgnTrade.chains.
    // Exit: jual 1/tpModalX posisi (= modal) di tpModalX × harga isi nyata, sisa = moonbag dijual di moonbagX grup kembar (14×)
    // atau hari ke-7. TANPA loss_stop. Rem: rugi CV (terealisasi + belum) ≤ −batasRugiTotalUsd → cv.aktif dimatikan otomatis.
    cv: z.object({
      aktif: z.boolean().default(false),
      chains: z.array(z.enum(["solana", "bsc", "base", "robinhood", "arc"])).default(["solana"]),
      modalUsd: z.number().min(1).default(10),
      maksPosisi: z.number().int().min(1).default(5),
      batasRugiTotalUsd: z.number().min(1).default(30),
      tpModalX: z.number().min(1.1).default(3),
      // null = moonbag tanpa trailing (kembar paper); angka = trailing sisa sesudah TP modal (GMGN + cadangan bot)
      moonbagTrailingPct: z.number().min(5).max(95).nullable().default(null),
      // null = ikut gmgnTrade.mcapMaksMasukUsd ($500k); 0 = tanpa batas. Backtest: 236/281 kartu matang MC > $1 jt.
      mcapMaksMasukUsd: z.number().min(0).nullable().default(null),
      // JAM WIB (24 Sep, docs/riset/skrip/konviksi-bt/HASIL-JAM-TAMBAH.md): jendela WIB [dari, sampai) untuk beli live CV
      // (melewati tengah malam bila dari > sampai, mis. 21→7 = 21:00–06:59). null = semua jam (baku, perilaku tidak berubah).
      jamWib: z.object({ dari: z.number().int().min(0).max(23), sampai: z.number().int().min(0).max(23) }).nullable().default(null),
      // EKSEKUTOR (24 Sep 2026, izin pemilik): "gmgn" = jalur lama (swap + order TP di server GMGN, fee GMGN 1 %/kaki);
      // "jupiter" = swap Jupiter dari wallet SENDIRI (src2/dagang/eksekutorJupiter.ts; hanya fee AMM + jaringan/prioritas; TANPA
      // order di server → exit 3× & hari ke-7 oleh job live-cv); "jupiter-simulasi" = bangun + simulateTransaction, TIDAK mengirim.
      eksekutor: z.enum(["gmgn", "jupiter", "jupiter-simulasi"]).default("gmgn"),
      jupiter: z.object({
        // file kunci format solana-keygen (array JSON 64 byte), DITARUH PEMILIK; izin file wajib 600 di Linux. Kode tidak membuat kunci.
        fileKunci: z.string().default("config/solana-kunci.json"),
        // khusus "jupiter-simulasi": pubkey (base58) untuk simulasi tanpa file kunci; null = pubkey dari file kunci
        pubkeySimulasi: z.string().nullable().default(null),
        slippageBps: z.number().int().min(10).max(5_000).default(300),
        maksPrioritasLamports: z.number().int().min(0).max(5_000_000).default(200_000),
        batasWaktuKonfirmasiDetik: z.number().min(10).max(300).default(60),
      }).default({ fileKunci: "config/solana-kunci.json", pubkeySimulasi: null, slippageBps: 300, maksPrioritasLamports: 200_000, batasWaktuKonfirmasiDetik: 60 }),
    }).default({ aktif: false, chains: ["solana"], modalUsd: 10, maksPosisi: 5, batasRugiTotalUsd: 30, tpModalX: 3, moonbagTrailingPct: null, mcapMaksMasukUsd: null, jamWib: null, eksekutor: "gmgn", jupiter: { fileKunci: "config/solana-kunci.json", pubkeySimulasi: null, slippageBps: 300, maksPrioritasLamports: 200_000, batasWaktuKonfirmasiDetik: 60 } }),
    // true = setiap beli live minta tombol konfirmasi di Telegram (3 menit); false = otomatis
    konfirmasi: z.boolean().default(false),
    pollDetik: z.number().min(1).default(3),
    pollMaksDetik: z.number().min(5).default(90),
    // Alamat "mata uang chain" versi GMGN; EVM belum pasti (0x000… atau 0xeee…) → dicoba otomatis
    tokenNative: z.record(z.string(), z.string()).default({
      solana: "So11111111111111111111111111111111111111112",
      bsc: "0x0000000000000000000000000000000000000000",
      base: "0x0000000000000000000000000000000000000000",
      robinhood: "0x0000000000000000000000000000000000000000",
    }),
  }).default({
    aktif: false, apiKey: null, kunciTandaTangan: "config/gmgn-signing.key", walletEvm: null, walletSolana: null,
    chains: ["robinhood"], varian: ["F"], varianChain: {}, varianTunggu: ["F"], modalPerPosisiUsd: 10, modalChainUsd: {}, modalVarianUsd: {}, modalPctSaldo: {}, modalMinUsd: 6, maksPosisiLive: 5, maksBeliPerJam: 6, maksRugiHarianUsd: 30,
    maksPosisiChain: { solana: 4, robinhood: 4, bsc: 4 }, maksBeliPerJamChain: { solana: 4, robinhood: 4, bsc: 4 }, maksBeliPerTokenPerHari: 1,
    maksRugiHarianChainUsd: { solana: 12, robinhood: 12, bsc: 12 }, maksRugi7HariChainUsd: { solana: 24, robinhood: 24, bsc: 24 }, remSejakMs: 0,
    gerbangV2: {
      aktif: false, chains: ["solana", "robinhood"],
      daftarHijauAwal: { solana: ["binkieee", "rugdalio", "corleonefnf", "resellcalendar", "picadura", "frankdegods", "solswizzle"], robinhood: ["frankdegods", "rugdalio", "corleonefnf", "degentodisciple", "binkieee", "0xavast"] },
      daftarHijauTambah: {}, daftarHijauBuang: { robinhood: ["picadura", "rowdy", "loganlim_x"] },
      ukuranTraderMinUsd: 450, ukuranTraderMaksChainUsd: { robinhood: 3000 }, modeDaftarChain: { solana: "merah", robinhood: "merah" }, mcapMaksChainUsd: { solana: 500_000, robinhood: 500_000, bsc: 250_000 },
      kelipatanBeliLanjutanMaks: 1.5, skorRugMaks: 55, liqMinChainUsd: { solana: 15_000, robinhood: 10_000, bsc: 10_000 },
      umurMaksJamChain: { solana: 24, robinhood: 24 }, varianBebas: ["PT", "AP", "MK"], hijauJendelaHari: 14, hijauMinAlert: 8, hijauMinHit18: 0.5, hijauMinPaper: 5,
    },
    likuiditasMinUsd: 5_000, slippageBeliPct: 20, slippageJualPct: 30, antiMev: true, priorityFeeSol: 0.0005, tipFeeSol: 0.0002, gasTingkat: "rendah", maksHopRute: 3, maksRugiQuotePct: 12, maksGasPct: 8, konfirmasi: false, pollDetik: 3, pollMaksDetik: 90,
    cv: { aktif: false, chains: ["solana"], modalUsd: 10, maksPosisi: 5, batasRugiTotalUsd: 30, tpModalX: 3, moonbagTrailingPct: null, mcapMaksMasukUsd: null, jamWib: null, eksekutor: "gmgn", jupiter: { fileKunci: "config/solana-kunci.json", pubkeySimulasi: null, slippageBps: 300, maksPrioritasLamports: 200_000, batasWaktuKonfirmasiDetik: 60 } },
    antiKejarPct: 40, antiKejarTraderKali: 1.3, maksKelipatanDariTrader: 2.5, bscHanyaLaunchpad: true, bscLiqMinNonLaunchpadUsd: 100_000, top10MaksPct: 35, top10CekChains: ["bsc", "solana"], liqMinMasukChainUsd: { solana: 15_000 }, top10NaikMaksPoin: 15, minVolumeBeli5mVsAlertPct: 30, mcapMaksMasukUsd: 500_000,
    pengamanServer: { aktif: true, slTambahanPct: 5, trailingSetelahPct: 80, trailingDrawdownPct: 51, tanpaSl: false, hanyaCadanganVarian: ["F4R"], slDasarSetelahTp2Chains: ["bsc"], slDasarLantaiPct: 12, slDasarJangkarUsd: 2, slDasarSetelahTp1Chains: ["robinhood", "bsc"], slDasarTp1LantaiPct: 0 },
    tokenNative: {
      solana: "So11111111111111111111111111111111111111112",
      bsc: "0x0000000000000000000000000000000000000000",
      base: "0x0000000000000000000000000000000000000000",
      robinhood: "0x0000000000000000000000000000000000000000",
    },
  }),
  // WALLET BAGUS NON-BOT per chain (user 4 Sep 2026 malam) — belajar/walletSmart.ts
  walletSmart: z.object({
    aktif: z.boolean().default(true),
    intervalMenit: z.number().min(15).default(120),
    chains: z.array(z.enum(["solana", "bsc", "base", "robinhood", "arc"])).default(["bsc"]),
    maksNilaiPerJalan: z.number().int().min(5).default(100),
    botMaksTxPerHari: z.number().min(1).default(30),
    minBeli: z.number().int().min(1).default(10),
    minJual: z.number().int().min(1).default(5),
    minRealizedUsd: z.number().min(0).default(500),
    intiMaksTxPerHari: z.number().min(1).default(15),
    intiMinRealizedUsd: z.number().min(0).default(1000),
    runnerKali: z.number().min(1.5).default(3),
    runnerHari: z.number().min(1).default(3),
    runnerLiqMinUsd: z.number().min(0).default(10_000),
    maksTokenRunner: z.number().int().min(1).default(12),
    // Proyek bagus (user 4 Sep 19:40): puncak MCAP ≥ proyekMcapMinUsd, masih ≥ proyekRetensi × puncak,
    // liq & holder cukup, umur ≥ 12 jam → top trader untung ≥ $1k yang masuk ≤ 6 jam = pemenang proyek
    proyekMcapMinUsd: z.number().min(0).default(500_000),
    proyekRetensi: z.number().min(0).max(1).default(0.4),
    proyekLiqMinUsd: z.number().min(0).default(30_000),
    proyekHolderMin: z.number().int().min(0).default(300),
    maksProyek: z.number().int().min(1).default(10),
  }).default({
    aktif: true, intervalMenit: 120, chains: ["bsc"], maksNilaiPerJalan: 100, botMaksTxPerHari: 30, minBeli: 10, minJual: 5,
    minRealizedUsd: 500, intiMaksTxPerHari: 15, intiMinRealizedUsd: 1000, runnerKali: 3, runnerHari: 3, runnerLiqMinUsd: 10_000, maksTokenRunner: 12,
    proyekMcapMinUsd: 500_000, proyekRetensi: 0.4, proyekLiqMinUsd: 30_000, proyekHolderMin: 300, maksProyek: 10,
  }),
  // VARIAN FW (user 5 Sep 2026 14:00): wallet asli trader copyfomo ditemukan dari alert ↔ transaksi,
  // lalu dipantau LANGSUNG di chain (eth_getLogs RPC publik) — tanpa menunggu alert copyfomo
  fomoWallet: z.object({
    aktif: z.boolean().default(true),
    // 12 Sep 2026 (user "FW matikan"): false = tape wallet Fomo tetap direkam (dipakai memori wallet/runner), tapi varian FW
    // tidak membuka posisi paper lagi. Audit 14 hari: jalur wallet on-chain −8 % modal, merusak hasil trader yang sama.
    bukaPosisiFw: z.boolean().default(true),
    // FW TERPILIH (user 12 Sep 2026): handle wallet KOL yang kuat ON-CHAIN tapi tidak diliput copyfomo (fibs 26 token 73 % ≥1,8×).
    // Buka posisi kode "FWT" hanya untuk handle ini, hanya BELI PERTAMA handle×token, ukuran ≥ minBeliUsd — meniru saringan copyfomo.
    // Daftar diperbarui dari laporan wallet hebat (on-chain hit rate + ukuran early), atas persetujuan user.
    fwTerpilih: z.object({
      handles: z.array(z.string()).default([]),
      minBeliUsd: z.number().min(0).default(100),
      hanyaBeliPertama: z.boolean().default(true),
      maksPosisi: z.number().int().min(1).default(6),
    }).default({ handles: [], minBeliUsd: 100, hanyaBeliPertama: true, maksPosisi: 6 }),
    chains: z.array(z.enum(["bsc", "robinhood", "base"])).default(["robinhood", "bsc"]),
    intervalDetik: z.number().min(1).default(2),
    intervalTemuMenit: z.number().min(1).default(5),
    minHits: z.number().int().min(1).default(2),
    jendelaMenit: z.number().min(0.5).default(3), // trader asli beli ≤ 3 mnt SEBELUM alert; beli setelah alert = pengikut
    lihatMundurJam: z.number().min(1).default(24), // alert lama ikut dicocokkan (bootstrap wallet lebih cepat)
    maksAlertPerTick: z.number().int().min(1).default(20),
    maksBlokPerTick: z.number().int().min(1).default(150),
    minBeliUsd: z.number().min(0).default(500), // buka posisi FW/FF (sama dengan uji.alertFomoMinUsd untuk F4)
    minCatatUsd: z.number().min(0).default(250), // ambang pembanding = ambang alert copyfomo ($250); beli di bawah ini tidak dihitung "copyfomo melewatkan"
    umurMaksJam: z.number().min(1).default(168),
    mcapMaksUsd: z.number().min(0).default(20_000_000),
    liqMinUsd: z.number().min(0).default(10_000),
    maksPenerima: z.number().int().min(1).default(3), // token dibagikan ke > n penerima dalam 1 tx = airdrop massal
    // DAFTAR BLOKIR WALLET (user 8 Sep 2026 03:20 WIB, VC18Z): wallet yang terbukti busuk (flipper/bot yang salah dipetakan
    // ke trader) tidak boleh dipantau maupun dipetakan ulang ke handle mana pun, apa pun buktinya nanti.
    walletBlokir: z.array(z.string()).default([]),
    rpc: z.record(z.string(), z.array(z.string())).default({}), // override URL RPC per chain (mis. Alchemy berkunci)
    wss: z.record(z.string(), z.string()).default({}), // override WebSocket per chain
    // KANDIDAT WALLET MODE PANTAU-SAJA (disetujui user 8 Sep 2026 04:20 WIB, dibangun 10 Sep): wallet dengan TEPAT 1 bukti
    // kuat ikut dipantau di chain (handle "KANDIDAT:<handle>") tanpa membuka posisi & tanpa notifikasi. Beli yang disusul
    // alert copyfomo handle itu ≤ jendelaMenit dengan ukuran 0,7–1,3× = bukti kuat ke-2 → otomatis dipercaya. Beli
    // ≥ minCatatUsd (ambang alert copyfomo) yang TIDAK disusul alert dalam jendela = strike; maksStrike → baris dicoret.
    kandidat: z.object({
      aktif: z.boolean().default(true),
      jendelaMenit: z.number().min(1).default(5),
      maksStrike: z.number().int().min(1).default(3),
      maksPerChain: z.number().int().min(0).default(20), // batas wallet kandidat per chain (tiap transfer masuk = 2 panggilan RPC verifikasi)
      umurMaksHari: z.number().min(1).default(14), // kandidat yang buktinya lebih tua dari ini tidak dipantau lagi (tidak dihapus)
    }).default({ aktif: true, jendelaMenit: 5, maksStrike: 3, maksPerChain: 20, umurMaksHari: 14 }),
  }).default({
    aktif: true, bukaPosisiFw: true, fwTerpilih: { handles: [], minBeliUsd: 100, hanyaBeliPertama: true, maksPosisi: 6 }, chains: ["robinhood", "bsc"], intervalDetik: 2, intervalTemuMenit: 5, minHits: 2, jendelaMenit: 3,
    lihatMundurJam: 24, maksAlertPerTick: 20, maksBlokPerTick: 150, minBeliUsd: 500, minCatatUsd: 250, umurMaksJam: 168, mcapMaksUsd: 20_000_000, liqMinUsd: 10_000,
    maksPenerima: 3, walletBlokir: [], rpc: {}, wss: {},
    kandidat: { aktif: true, jendelaMenit: 5, maksStrike: 3, maksPerChain: 20, umurMaksHari: 14 },
  }),
  // PENGUMPUL MIKROSTRUKTUR (7 Sep 2026, user "build pengumpul data"): pasif, per token per menit dari event Transfer
  // di RPC publik → tabel mikro_token / mikro_wallet. Bahan Runner Engine / F4R; tidak dipakai keputusan beli/jual.
  mikro: z.object({
    aktif: z.boolean().default(true),
    chains: z.array(z.string()).default(["robinhood", "bsc"]),
    lanjutMenitSetelahTutup: z.number().min(0).default(60), // tetap dipantau sesudah posisi tutup: apa yang terjadi sesudah kita keluar
    maksToken: z.number().int().min(1).default(30),
    maksBlokPerPanggilan: z.number().int().min(100).default(2000), // batas eth_getLogs RPC publik
    // Watchlist pra-entry (10 Sep 2026): pagu RPC per chain per menit, chunk alamat per getLogs, kejar celah.
    maksRpcPerMenit: z.record(z.string(), z.number()).default({ robinhood: 60, bsc: 60, base: 30 }),
    alamatPerGetLogs: z.record(z.string(), z.number()).default({ robinhood: 10, bsc: 25, base: 25 }),
    maksKejarMenit: z.number().int().min(1).default(30),
  }).default({ aktif: true, chains: ["robinhood", "bsc"], lanjutMenitSetelahTutup: 60, maksToken: 30, maksBlokPerPanggilan: 2000, maksRpcPerMenit: { robinhood: 60, bsc: 60, base: 30 }, alamatPerGetLogs: { robinhood: 10, bsc: 25, base: 25 }, maksKejarMenit: 30 }),
  // VARIAN T — PEMICU TWEET (10 Sep 2026, docs/RENCANA-RUNNER-ENGINE.md bagian B): tweet Elon/Trump/CZ/He Yi
  // dari channel repost Telegram (dibaca lewat sesi akun user, seperti chatCatatSaja) → kata kunci → token
  // narasi on-chain → posisi PAPER kode "T" (exit persis F4). `chats` kosong = modul tidur; pesan dari chat di
  // daftar ini selalu dicatat ke tweet_pemicu (ukur latensi channel) walau aktif=false; posisi hanya bila aktif.
  tweet: z.object({
    aktif: z.boolean().default(false),
    chats: z.array(z.string()).default([]), // username channel repost tweet (tanpa @)
    akun: z.array(z.string()).default(["elonmusk", "realDonaldTrump", "cz_binance", "heyibinance"]),
    chainPrioritas: z.record(z.string(), z.string()).default({ elonmusk: "robinhood", realDonaldTrump: "robinhood", cz_binance: "bsc", heyibinance: "bsc" }),
    chainTambahan: z.array(z.string()).default([]), // chain lain yang ikut dicoba (satu entry per tweet per chain)
    jendelaBaruMenit: z.number().min(1).default(15), // mode b: pantau token baru 0–N mnt sesudah tweet
    tungguMenitBaru: z.number().min(0).default(2), // mode b: beri waktu cluster terbentuk sebelum memilih pemimpin
    holderMinBaru: z.number().int().min(0).default(30), // mode b: pemimpin minimal punya holder sebanyak ini
    liqMinUsd: z.number().min(0).default(5_000),
    pajakMaksPct: z.number().min(0).default(2),
    bundleMaksPct: z.number().min(0).max(100).default(30),
    cariDexScreener: z.boolean().default(true), // pencarian /latest/dex/search (HTTP, bukan RPC) untuk kata kunci utama
    maksPosisi: z.number().int().min(1).default(4),
    nilaiSetelahMenit: z.number().min(5).default(60), // penilaian pemimpin (siapa yang sebenarnya lari)
  }).default({ aktif: false, chats: [], akun: ["elonmusk", "realDonaldTrump", "cz_binance", "heyibinance"], chainPrioritas: { elonmusk: "robinhood", realDonaldTrump: "robinhood", cz_binance: "bsc", heyibinance: "bsc" }, chainTambahan: [], jendelaBaruMenit: 15, tungguMenitBaru: 2, holderMinBaru: 30, liqMinUsd: 5_000, pajakMaksPct: 2, bundleMaksPct: 30, cariDexScreener: true, maksPosisi: 4, nilaiSetelahMenit: 60 }),
  // PEMBACA GRUP ALPHA & NARASI TELEGRAM (10 Sep 2026, rencana bagian C butir 1): pesan dm_pantau dari
  // chat alpha (nama chat tanpa @, harus juga ada di telegram.chatCatatSaja/chatPantau agar terekam)
  // dibaca model NVIDIA ringan tiap beberapa menit → narasi_pesan, caller_ca, caller_stat.
  // Kunci API dipakai dari dewanAi.nvidiaApiKey. copyfomo_bot (DM alert) tidak dibaca di sini.
  pembacaAlpha: z.object({
    aktif: z.boolean().default(false),
    chats: z.array(z.string()).default([]),
    // Uji 10 Sep 2026 di server: nemotron-3.5-lightning 51 dtk untuk 147 token (20 pesan timeout 170 dtk),
    // nemotron-3-super-120b 1,1 dtk untuk hal yang sama & JSON rapi → super utama, lightning cadangan.
    model: z.string().default("nvidia/nemotron-3-super-120b-a12b"),
    modelCadangan: z.string().nullable().default("nvidia/nemotron-3.5-lightning-30b-a3b"),
    maksPesanPerBatch: z.number().int().min(1).max(100).default(40),
    maksBatchPerTick: z.number().int().min(1).default(2), // batas biaya per tick (satu batch per chat)
    intervalMenit: z.number().min(1).default(5),
    mundurJamAwal: z.number().min(0).default(6), // saat pertama nyala: hanya pesan sejauh ini ke belakang
    ambangLari: z.number().min(1).default(2), // puncak 60 mnt / harga post >= ini = "lari"
    timeoutDetik: z.number().min(10).default(150),
    matiPikir: z.boolean().default(true), // kirim chat_template_kwargs.enable_thinking=false (Nemotron reasoning)
  }).default({
    aktif: false, chats: [], model: "nvidia/nemotron-3-super-120b-a12b", modelCadangan: "nvidia/nemotron-3.5-lightning-30b-a3b", maksPesanPerBatch: 40,
    maksBatchPerTick: 2, intervalMenit: 5, mundurJamAwal: 6, ambangLari: 2, timeoutDetik: 150, matiPikir: true,
  }),
  // SUMBER CHINA (10 Sep 2026, riset docs/SUMBER-CHINA.md): kolektor PASIF — leaderboard & feed event fomo.family
  // dari 985monitor.xyz (cermin publik feed 听风) + daftar trader beralamat dari rhtrenches.com (Robinhood) →
  // tabel sumber_china. Hanya GET publik tanpa login, tanpa RPC; tidak memicu posisi. Mati default.
  sumberChina: z.object({
    aktif: z.boolean().default(false),
    intervalMenit: z.number().min(1).default(10),
    chains: z.array(z.string()).default(["bsc", "robinhood"]), // event yang disimpan; "robinhood" juga menyalakan rhtrenches
    leaderboard: z.boolean().default(true), // /fomo-leaderboards.json (handle + pnl, tanpa wallet; diperbarui jarang)
    events: z.boolean().default(true), // /fomo-events.json (±800 event terakhir, ~0,9 MB per tarikan)
    rhtrenches: z.boolean().default(true), // /api/traders (147 trader + alamat EVM = kandidat wallet FW)
    jendelaRh: z.string().default("7d"), // 1h | 24h | 7d | 30d | all
    maksEventPerTick: z.number().int().min(1).default(800),
  }).default({
    aktif: false, intervalMenit: 10, chains: ["bsc", "robinhood"], leaderboard: true, events: true, rhtrenches: true,
    jendelaRh: "7d", maksEventPerTick: 800,
  }),
  // KOLEKTOR PASIF rhtrenches.com (10 Sep 2026): tape trader fomo.family chain Robinhood lewat WebSocket (satu koneksi)
  // + polling cadangan → tabel rh_tape / rh_trader (collectors/rhtrenches.ts). Tidak membuka posisi, tidak menulis
  // fomo_wallet, tidak notify. Mati default sampai alat/uji-rhtrenches.ts membuktikan alamatnya cocok dengan fomoscan.
  rhtrenches: z.object({
    aktif: z.boolean().default(false),
    wsAktif: z.boolean().default(true),
    pollDetik: z.number().min(5).default(10), // polling /api/tape hanya bila WS mati
    simpanTraderJam: z.number().min(1).default(6), // sinkron /api/traders → rh_trader
  }).default({ aktif: false, wsAktif: true, pollDetik: 10, simpanTraderJam: 6 }),
  // KOLEKTOR PASIF TAPE TRENCHES (17 Sep 2026, docs/riset/trenches-arc-bsc.md): circletrenches.com (Arc, chain_id
  // 5042) & bsctrenches.com (BSC, 56) — kembar rhtrenches, 147 wallet KOL fomo.family yang sama di kedua chain.
  // WS wss://<host>/ws + cadangan GET /api/tape → tabel arc_tape / bsc_tape (collectors/trenchesTape.ts).
  // Tidak membuka posisi dan tidak menulis fomo_wallet (impor identitas = alat/impor-trenches.ts, sekali jalan).
  // Satu-satunya keluaran ke pengguna: kartu 👑 ELIT GLOBAL (pengamatan, maks 1 per token per jam).
  trenches: z.object({
    aktif: z.boolean().default(true),
    wsAktif: z.boolean().default(true),
    pollDetik: z.number().min(10).default(20), // polling /api/tape hanya bila WS mati
    kartuElit: z.boolean().default(true),
    kartuMinUsd: z.number().min(0).default(100), // debu tidak layak kartu
    arc: z.object({ aktif: z.boolean().default(true), url: z.string().default("https://circletrenches.com") })
      .default({ aktif: true, url: "https://circletrenches.com" }),
    bsc: z.object({ aktif: z.boolean().default(true), url: z.string().default("https://bsctrenches.com") })
      .default({ aktif: true, url: "https://bsctrenches.com" }),
  }).default({
    aktif: true, wsAktif: true, pollDetik: 20, kartuElit: true, kartuMinUsd: 100,
    arc: { aktif: true, url: "https://circletrenches.com" },
    bsc: { aktif: true, url: "https://bsctrenches.com" },
  }),
  // Kolektor PASIF whobought.xyz (10 Sep 2026, docs/WHOBOUGHT.md): tape swap trader fomo.family/pump.fun via
  // /api/v2/wallets/feed (JSON, ±4 KB per tarikan) → tabel wb_tape. Mati default; tidak memicu posisi/notify.
  whobought: z.object({
    aktif: z.boolean().default(false),
    pollDetik: z.number().min(10).default(20), // scheduler bertick 5 dtk; API tanpa header rate-limit, tetap sopan
    chains: z.array(z.string()).default(["solana", "bsc", "robinhood"]), // "robinhood": API belum mendukung (UI "soon") → dilewati
    minUsd: z.number().min(0).default(100), // filter server (parameter minUsd)
    sumber: z.array(z.string()).default(["FOMO"]), // FOMO | PUMPFUN | KOL (parameter sources)
  }).default({ aktif: false, pollDetik: 20, chains: ["solana", "bsc", "robinhood"], minUsd: 100, sumber: ["FOMO"] }),
  // VARIAN M — "McLAREN ENTRY" (10 Sep 2026, dikonfirmasi user dari tweet Ariesman/SMI soal $ASTEROID; belajar/mclaren.ts):
  // second-wave entry pada token yang PERNAH lari besar lalu turun 80–90% berhari-hari (candle 4 jam) dan kembali ke
  // ZONA DASAR pra-lari yang sudah diuji beberapa kali sebagai support; masuk di zona, SL di bawah garis terbawah
  // (bufferSlPct), target pemulihan ≈ 2× (TP +50%/40%, +100%/50% sisa, sisa trailing 30%). Bukan sniper token baru.
  // Pemindai DB saja (tokens + token_snapshots, tanpa RPC). `pindai` = hanya memindai & mencatat mclaren_kandidat
  // (audit) tanpa posisi; `aktif` = pindai + buka posisi PAPER kode "M". Keduanya mati default.
  mclaren: z.object({
    aktif: z.boolean().default(false),
    pindai: z.boolean().default(false),
    intervalMenit: z.number().min(1).default(15),
    chains: z.array(z.enum(["solana", "bsc", "base", "robinhood", "arc"])).default(["robinhood", "bsc", "solana"]),
    umurMinHari: z.number().min(0).default(3), // umur pool minimal
    rasioAthMin: z.number().min(1).default(4), // ATH mcap ≥ rasio × mcap kini (drawdown ≥ 75%)
    mcapMinUsd: z.number().min(0).default(200_000),
    liqMinUsd: z.number().min(0).default(20_000),
    holderMinRasio: z.number().min(0).max(1).default(0.5), // holder kini ≥ rasio × holder puncak
    sentuhanMin: z.number().int().min(1).default(2), // berapa kali harga 4h kembali ke band sejak ATH
    toleransiZonaPct: z.number().min(0).default(10), // band = [zona_bawah × (1−tol), zona_atas × (1+tol)]
    hariSejakAthMin: z.number().min(0).default(1), // turunnya harus berhari-hari, bukan dump 2 jam
    candlePraLariMin: z.number().int().min(1).default(2), // jendela pra-lari minimal N candle 4 jam (8 jam)
    bufferSlPct: z.number().min(0).default(8), // SL = zona_bawah × (1 − buffer)
    // MODE CADANGAN (temuan 10 Sep 2026: rekaman snapshot hampir selalu mulai saat token sudah lari, jadi jendela
    // pra-lari jarang terekam): bila pra-lari tak terekam, zona = dasar PASCA-ATH (low terendah sejak ATH × (1+lebar))
    // yang diuji ≥ sentuhanMin kali. Lebih lemah dari definisi asli (skor −10, zonaMode "pasca"). Mati default.
    zonaPascaAth: z.boolean().default(false),
    lebarZonaPascaPct: z.number().min(1).default(40),
    skorMasuk: z.number().min(0).max(100).default(65),
    timeStopJam: z.number().min(1).default(72),
    maksPosisi: z.number().int().min(1).default(3),
    maksTokenPerTick: z.number().int().min(10).default(1500), // batas prasaring SQL per tick (urut vol1h); 400 melewatkan token sepi (tinjauan 10 Sep)
  }).default({
    aktif: false, pindai: false, intervalMenit: 15, chains: ["robinhood", "bsc", "solana"], umurMinHari: 3, rasioAthMin: 4,
    mcapMinUsd: 200_000, liqMinUsd: 20_000, holderMinRasio: 0.5, sentuhanMin: 2, toleransiZonaPct: 10, hariSejakAthMin: 1,
    candlePraLariMin: 2, bufferSlPct: 8, zonaPascaAth: false, lebarZonaPascaPct: 40, skorMasuk: 65, timeStopJam: 72, maksPosisi: 3, maksTokenPerTick: 400,
  }),
  // SECOND WAVE (SW) — pipeline PDF `mage-cli_Solana_Second_Wave_Hunter.pdf` (17 Sep 2026).
  // Uji setia `src2/alat/bt-sw.ts` → `docs/riset/hasil-sw.md`: TIDAK LOLOS (n 89, menang 7 %, total −$96,7 @ $8).
  // Karena itu `aktif` BAWAAN FALSE (hanya pindai + kartu + rekam jalur berhari-hari untuk uji ulang 7 hari lagi).
  // SW sengaja TIDAK dimasukkan ke `pt.varianGerbang` → tidak bisa naik ke live otomatis.
  sw: z.object({
    aktif: z.boolean().default(false),           // buka posisi paper SW — JANGAN dinyalakan sebelum uji ulang positif
    pindai: z.boolean().default(true),           // nilai pipeline + kirim kartu 🌊 SECOND WAVE, tanpa posisi
    chains: z.array(z.string()).default(["solana"]),   // PDF: "PASS CHAIN = Solana" (hal. 1)
    jendelaJam: z.number().min(6).default(72),   // panjang jalur harga yang dibaca per token
    // ── angka PDF (hal. 1–5), jangan diubah tanpa uji ulang ──
    mcapMin: z.number().default(80_000),
    mcapMaks: z.number().default(3_000_000),
    liqMin: z.number().default(25_000),
    umurJamMin: z.number().default(24),
    ddMin: z.number().default(50),               // %
    ddMaks: z.number().default(85),              // %
    ddSehatAtas: z.number().default(70),         // %
    skorMin: z.number().int().default(8),        // dari 12
    maksKandidat: z.number().int().default(8),   // hal. 5: "Return maximum 5–8 candidates"
    // ── angka kami (PDF tidak memberi) ──
    runNone: z.number().default(1.5), runModerat: z.number().default(2), runJelas: z.number().default(3),
    top10Maks: z.number().default(60), bundleMaks: z.number().default(60),
    basisMenit: z.number().default(60), kompresiMaks: z.number().default(15), // %
    volKeringMaks: z.number().default(60), volKembaliMin: z.number().default(1.3), // % dan kali
    holderJatuhPct: z.number().default(90), dipAtasPct: z.number().default(15),
    bufferSlPct: z.number().default(3), lantaiKerasPct: z.number().default(50),
    tp1Porsi: z.number().default(0.5), timeStopMenit: z.number().int().default(1440),
    maksPosisi: z.number().int().default(3), kartuThrottleJam: z.number().default(6),
    // Keputusan direktur 17 Sep 2026: POSISI tetap ketat (hanya status 'lulus'), tetapi KARTU berstatus
    // 'observasi' boleh dikirim ke pemilik dengan label UNKNOWN eksplisit di baris pertama (maks 4/jam).
    kartuObservasi: z.boolean().default(true),
  }).default({
    aktif: false, pindai: true, chains: ["solana"], jendelaJam: 72,
    mcapMin: 80_000, mcapMaks: 3_000_000, liqMin: 25_000, umurJamMin: 24,
    ddMin: 50, ddMaks: 85, ddSehatAtas: 70, skorMin: 8, maksKandidat: 8,
    runNone: 1.5, runModerat: 2, runJelas: 3, top10Maks: 60, bundleMaks: 60,
    basisMenit: 60, kompresiMaks: 15, volKeringMaks: 60, volKembaliMin: 1.3,
    holderJatuhPct: 90, dipAtasPct: 15, bufferSlPct: 3, lantaiKerasPct: 50,
    tp1Porsi: 0.5, timeStopMenit: 1440, maksPosisi: 3, kartuThrottleJam: 6, kartuObservasi: true,
  }),
  // REKENING PAPER $40 PER KEBIJAKAN (18 Sep 2026, Astra P2) — pembatas kas & slot yang membuat hasil eksperimen
  // punya arti bagi modal pemilik. Kunci kebijakan = varian:lengan:exit (mis. KW:BUY:X1, TS:B:struktural, DL:E3).
  // Tiap kebijakan rekening TERPISAH: kas awal $40, cadangan biaya $2, TANPA top-up, maks `maksSlot` posisi.
  // Ukuran = min(aturan lengan, `pctSaldo` % kas, kas tersedia); di bawah `minPosisiUsd` → ditolak `modal_habis`.
  // ⚠ Angka di sini mengubah ARTI seluruh hasil rekening — ubah hanya lewat keputusan tertulis, bukan untuk
  // mengejar hasil yang lebih bagus.
  rekeningPaper: z.object({
    aktif: z.boolean().default(true),
    saldoAwalUsd: z.number().default(40),
    cadanganUsd: z.number().default(2),
    pctSaldo: z.number().default(25),
    minPosisiUsd: z.number().default(2),
    maksSlot: z.number().int().default(3),
    /** Batas slot khusus per kebijakan (kunci = kunci kebijakan); tidak ada → `maksSlot`. */
    maksSlotKebijakan: z.record(z.string(), z.number()).default({}),
    /** Ember token-episode: entry berulang pada token yang sama dalam jendela ini = SATU unit independen. */
    emberJam: z.number().default(6),
    /** Batch tulis + penilaian tanda (mark) — beban CPU dijaga: hitung di memori, tulis tiap interval ini. */
    tulisDetik: z.number().int().min(15).default(60),
    /** Harga posisi terbuka lebih basi dari ini → posisi ditandai `unresolved` (cabang stres menghapusnya). */
    basiMenit: z.number().default(45),
    /** Umpan tanpa denyut selama ini → outage dicatat & eligible_from ditunda. */
    outageMenit: z.number().default(20),
  }).default({
    aktif: true, saldoAwalUsd: 40, cadanganUsd: 2, pctSaldo: 25, minPosisiUsd: 2, maksSlot: 3,
    maksSlotKebijakan: {}, emberJam: 6, tulisDetik: 60, basiMenit: 45, outageMenit: 20,
  }),
  // DIPLIQ (DL) — sel BEKU dari docs/riset/hasil-dipliq.md §8.2: Solana · DIP ≥ 40 % dari puncak sejak alert KOL
  // (jendela 6 j) · tier likuiditas $150–500k saat sinyal · konfirmasi 2 bacaan tanpa low baru · TTL masuk 120 dtk ·
  // exit E3 (TP +30 jual 50 %, sisa keluar saat volume 5 mnt turun 2 interval < 60 % puncak volume sejak masuk,
  // SL −35 diisi di harga terburuk, time-stop KERAS 60 mnt, lantai impas sesudah TP1). Ukuran $38 dan $8.
  // ⚠ SATU PUN ANGKA DI SINI TIDAK BOLEH DIUBAH — kalau diubah, ia bukan lagi sel yang dibekukan dan hitungan
  // 30 token unik baru dimulai dari nol. Shadow prospektif TANPA kartu; DL sengaja TIDAK ada di pt.varianGerbang.
  dipliq: z.object({
    aktif: z.boolean().default(true),
    chains: z.array(z.string()).default(["solana"]),
    dipPct: z.number().default(40),                 // ≥ 40 % di bawah puncak berjalan sejak alert
    jendelaJam: z.number().default(6),
    umurMinMenit: z.number().default(30),
    liqMin: z.number().default(150_000),            // tier $150–500k pada snapshot KONFIRMASI
    liqMaks: z.number().default(500_000),
    konfirmasiBacaan: z.number().int().default(2),  // 2 bacaan berurutan tanpa low baru
    ttlDetik: z.number().default(120),              // TTL masuk: konfirmasi lebih tua dari ini → tidak masuk
    tp1Pct: z.number().default(30), tp1Porsi: z.number().default(0.5),
    volJendelaMenit: z.number().default(5), volKeringPct: z.number().default(60), volBerturut: z.number().int().default(2),
    slPct: z.number().default(35), timeStopMenit: z.number().int().default(60),
    modalUsd: z.array(z.number()).default([38, 8]),
    maksPosisi: z.number().int().default(8),        // per kolom modal (kendala 1 slot/chain diuji di replay, bukan di sini)
    quoteAktif: z.boolean().default(true), quoteJedaMs: z.number().default(1200), quoteTimeoutMs: z.number().default(8000),
    // Anggaran berhenti (ditulis di kepala src2/belajar/dipliq.ts): hari ke-7 = 24 Sep 2026.
    mulaiIso: z.string().default("2026-09-17T00:00:00Z"),
    targetToken: z.number().int().default(30), hariAnggaran: z.number().int().default(7),
  }).default({
    aktif: true, chains: ["solana"], dipPct: 40, jendelaJam: 6, umurMinMenit: 30,
    liqMin: 150_000, liqMaks: 500_000, konfirmasiBacaan: 2, ttlDetik: 120,
    tp1Pct: 30, tp1Porsi: 0.5, volJendelaMenit: 5, volKeringPct: 60, volBerturut: 2,
    slPct: 35, timeStopMenit: 60, modalUsd: [38, 8], maksPosisi: 8,
    quoteAktif: true, quoteJedaMs: 1200, quoteTimeoutMs: 8000,
    mulaiIso: "2026-09-17T00:00:00Z", targetToken: 30, hariAnggaran: 7,
  }),
  // VARIAN TS — TESIS → SUPPORT → ABSORPSI (17 Sep 2026, alur pemilik + Astra). Pra-registrasi: docs/riset/RANCANGAN-TS.md.
  // Mesin: THESIS_WATCH → SUPPORT_WATCH → ABSORPTION_CANDIDATE → BASE_DIP_ENTRY | RECLAIM_ENTRY →
  // ABSORPTION/REACCUMULATION/EXPANSION/DISTRIBUTION → STRUCTURAL_EXIT; UNKNOWN_DATA di tiap tahap.
  // Lengan entry BEKU & dievaluasi TERPISAH: A (support+tesis dasar) · B (BASE_DIP+flow) · C (RECLAIM+flow) ·
  // U (tesis UNKNOWN, kontrol) · TS0 (entry saat ditemukan). Dua kebijakan exit (dasar & struktural) diuji pada
  // ENTRY YANG SAMA. Paper saja: TS sengaja TIDAK ada di pt.varianGerbang.
  // ⚠ SATU PUN ANGKA DI SINI TIDAK BOLEH DIUBAH sesudah kandidat pertama — hitungan 30 token unik mulai nol lagi.
  ts: z.object({
    aktif: z.boolean().default(true),
    lenganKontrol: z.boolean().default(true),        // lengan U: token sebanding TANPA tesis (tesis UNKNOWN)
    intervalDetik: z.number().int().min(15).default(60),
    kepercayaanMin: z.string().default("sedang"),    // rendah | sedang | tinggi
    nSumberMin: z.number().int().default(2),
    umurMaksHari: z.number().default(7),
    liqMinUsd: z.number().default(15_000),
    supportMinSkor: z.number().default(40),          // skor minimum zona (deteksiSupport 0–100)
    minKeluarga: z.number().int().default(2),        // ≥ 2 KELUARGA bukti independen (dua turunan harga sama = satu)
    zonaTolPct: z.number().default(1.5),
    konfirmasiBacaan: z.number().int().default(2),   // lengan A: bacaan tanpa low baru
    invalidasiPct: z.number().default(2.5),          // harga < dasar zona − ini % = support pecah
    invalidasiBacaan: z.number().int().default(2),
    // SELL_DECAY (lengan B) — satu definisi diuji lebih dulu; 50 % TIDAK boleh disetel ulang sesudah hasil terlihat
    decayAmbangPct: z.number().default(50),
    decayBaselineBin: z.number().int().default(8),
    decayBinTerbaru: z.number().int().default(2),
    decayMinSwap: z.number().int().default(30),
    reclaimMedianBin: z.number().int().default(8),   // lengan C: buyUSD bin reclaim > median 8 bin sebelumnya
    retestTolPct: z.number().default(1),
    ttlDetik: z.number().default(120),
    tp1Pct: z.number().default(30), tp1Porsi: z.number().default(0.5),
    trailingPct: z.number().default(25),             // kebijakan dasar: sisa sesudah TP1 trailing dari PUNCAK
    modalUsd: z.array(z.number()).default([8, 38]),  // [utama, kembar]
    // Horizon per JENIS narasi (jam), ditetapkan sebelum hasil — RANCANGAN-TS §1.4.
    horizonJam: z.record(z.string(), z.number()).default({
      "launchpad-backed": 48, "komunitas-internal": 48, "pendapatan-fee/buyback": 48,
      "meta-tema": 12, "KOL-hype": 3, "tanpa-tesis": 3, lainnya: 12,
    }),
    barJam: z.number().default(4),
    evalMenit: z.number().default(5),
    maksEvalPerTick: z.number().int().default(6),    // jaga beban server 1 core
    maksKandidatBaruPerTick: z.number().int().default(3),
    maksKontrolPerTick: z.number().int().default(2),
    maksAktif: z.number().int().default(25),
    maksPosisiTerbuka: z.number().int().default(12), // total posisi paper TS* terbuka (3 lengan × 2 ukuran)
    maksKartuPerJam: z.number().int().default(6),
    maksPosisiChainReplay: z.number().int().default(4),  // slot rekening $40 pada replay ($8 × 4 = $32)
    episodeJam: z.number().default(6),               // label diagnostik runner: jendela 6 jam
    episodeKali: z.number().default(2),              // ≥ 2× harga acuan keputusan
    // Anggaran berhenti (ditulis di kepala src2/belajar/ts.ts): 25 September 2026.
    mulaiIso: z.string().default("2026-09-17T00:00:00Z"),
    targetToken: z.number().int().default(30), targetEpisode: z.number().int().default(20),
    hariAnggaran: z.number().int().default(8),
  }).default({
    aktif: true, lenganKontrol: true, intervalDetik: 60, kepercayaanMin: "sedang", nSumberMin: 2, umurMaksHari: 7,
    liqMinUsd: 15_000, supportMinSkor: 40, minKeluarga: 2, zonaTolPct: 1.5, konfirmasiBacaan: 2,
    invalidasiPct: 2.5, invalidasiBacaan: 2, decayAmbangPct: 50, decayBaselineBin: 8, decayBinTerbaru: 2,
    decayMinSwap: 30, reclaimMedianBin: 8, retestTolPct: 1, ttlDetik: 120, tp1Pct: 30, tp1Porsi: 0.5,
    trailingPct: 25, modalUsd: [8, 38],
    horizonJam: { "launchpad-backed": 48, "komunitas-internal": 48, "pendapatan-fee/buyback": 48, "meta-tema": 12, "KOL-hype": 3, "tanpa-tesis": 3, lainnya: 12 },
    barJam: 4, evalMenit: 5, maksEvalPerTick: 6, maksKandidatBaruPerTick: 3, maksKontrolPerTick: 2, maksAktif: 25,
    maksPosisiTerbuka: 12, maksKartuPerJam: 6, maksPosisiChainReplay: 4, episodeJam: 6, episodeKali: 2,
    mulaiIso: "2026-09-17T00:00:00Z", targetToken: 30, targetEpisode: 20, hariAnggaran: 8,
  }),
  // RUNNER WATCH — Runner State Machine PRE-ENTRY (10 Sep 2026, rencana cari-runner §1–§5). Robinhood dulu.
  // pindai=true: watchlist + skor + kartu tanpa posisi; aktif=true: buka posisi paper varian R.
  runnerWatch: z.object({
    pindai: z.boolean().default(true),
    aktif: z.boolean().default(false),
    chains: z.array(z.string()).default(["robinhood"]),
    maksPerChain: z.number().int().min(10).default(60),
    maksSnapshotPanas: z.number().int().min(30).default(320), // 12 Sep 2026: 180 → 320, token ber-alert KOL 24 jam ikut (deteksi absorpsi)
    maksPosisi: z.number().int().min(1).default(4),
    kartuThrottleJam: z.number().min(0).default(2),
    kartuState: z.array(z.string()).default(["KANDIDAT", "ENTRY"]),
    batas: z.object({ setup: z.number().default(55), setupAksel: z.number().default(48), kandidat: z.number().default(65), entry: z.number().default(75), entryAksel: z.number().default(65) })
      .default({ setup: 55, setupAksel: 48, kandidat: 65, entry: 75, entryAksel: 65 }),
    // Turun seketika dari KANDIDAT/ENTRY saat token didistribusikan dan jualnya TIDAK terserap (user 10 Sep 2026, kasus $HEY).
    distribusi: z.object({ aktif: z.boolean().default(true), netSellPctLiqMin: z.number().default(1), d15TurunPct: z.number().default(3), rasioMin: z.number().default(1) })
      .default({ aktif: true, netSellPctLiqMin: 1, d15TurunPct: 3, rasioMin: 1 }),
    akselD15: z.number().default(12),
    akselNaikBerturut: z.number().int().default(4),
    antiKejarKali: z.number().default(1.5),
    pullback: z.object({ rasioAthMin: z.number().default(3), umurMinJam: z.number().default(6), umurMaksHari: z.number().default(30), liqBertahanPct: z.number().default(50), holderBertahanPct: z.number().default(70) })
      .default({ rasioAthMin: 3, umurMinJam: 6, umurMaksHari: 30, liqBertahanPct: 50, holderBertahanPct: 70 }),
    retensiWatchHari: z.number().default(7),
    retensiKandidatHari: z.number().default(30),
  }).default({ pindai: true, aktif: false, chains: ["robinhood"], maksPerChain: 60, maksSnapshotPanas: 320, maksPosisi: 4, kartuThrottleJam: 2, kartuState: ["KANDIDAT", "ENTRY"], batas: { setup: 55, setupAksel: 48, kandidat: 65, entry: 75, entryAksel: 65 }, distribusi: { aktif: true, netSellPctLiqMin: 1, d15TurunPct: 3, rasioMin: 1 }, akselD15: 12, akselNaikBerturut: 4, antiKejarKali: 1.5, pullback: { rasioAthMin: 3, umurMinJam: 6, umurMaksHari: 30, liqBertahanPct: 50, holderBertahanPct: 70 }, retensiWatchHari: 7, retensiKandidatHari: 30 }),
  // WALLET MEMORY (rencana §6): profil edge per wallet lintas token + validasi trader inti (hanya memberi tahu).
  walletMemori: z.object({
    aktif: z.boolean().default(true),
    intervalMenit: z.number().min(1).default(10),
    runnerKali: z.number().default(3),
    menangKali: z.number().default(1.5),
    jendelaJam: z.number().default(24),
    batasEarlyMenit: z.record(z.string(), z.number()).default({ solana: 30, bsc: 60, robinhood: 60, base: 60 }),
    validasiTraderJam: z.number().default(1),
    hitRunnerAcuan: z.number().min(0.05).max(1).default(0.32), // hit runner yang dianggap penuh (≈3× rata-rata populasi 10,7 %)
  }).default({ aktif: true, intervalMenit: 10, runnerKali: 3, menangKali: 1.5, jendelaJam: 24, batasEarlyMenit: { solana: 30, bsc: 60, robinhood: 60, base: 60 }, validasiTraderJam: 1, hitRunnerAcuan: 0.32 }),
  // AGEN SARAN ALPHA (10 Sep 2026 malam, user): narasi yang sedang jalan → saran ENTRY/PANTAU/HINDARI dari kandidat nyata.
  // ABSORPSI SESUDAH DISTRIBUSI (user 12 Sep 2026, $ALLINU): harga tertahan padahal banyak yang jual → kartu wajib (src2/belajar/absorpsi.ts)
  absorpsi: z.object({
    aktif: z.boolean().default(true),
    intervalMenit: z.number().min(1).default(5),
    turunMinPct: z.number().min(0).default(30),          // harga kini ≥ ini % di bawah puncak 24 jam
    minJual1j: z.number().int().min(1).default(30),       // tekanan jual nyata: jual 1 jam minimal
    rasioJualBeli: z.number().min(0).default(0.8),        // jual1j ≥ rasio × beli1j
    jendelaMenit: z.number().min(15).default(60),         // jendela 'harga bertahan'
    rentangMaksPct: z.number().min(1).default(12),        // rentang harga dalam jendela
    turunJendelaMaksPct: z.number().min(0).default(6),    // harga akhir jendela boleh turun maksimal ini dari awal jendela
    mcapMinUsd: z.number().min(0).default(50_000),
    mcapMaksUsd: z.number().min(0).default(20_000_000),
    jedaJam: z.number().min(0).default(6),                // satu kartu per token per jedaJam
    // Putaran pertama (12 Sep 20:48) menangkap token mati (MISSILE −95 %, rentang 0 %) → syarat 'masih hidup' + 'KOL mulai masuk':
    turunMaksPct: z.number().min(10).max(99).default(85), // turun lebih dari ini = bangkai, bukan absorpsi
    volMin1jUsd: z.number().min(0).default(5_000),        // volume 1 jam minimal (tekanan jual yang nyata, bukan sisa debu)
    liqMinUsd: z.number().min(0).default(10_000),
    butuhKolBeliJam: z.number().min(0).default(6),        // wajib ada alert beli KOL dalam N jam terakhir (0 = tidak wajib)
    // Kartu '🧲 ABSORPSI — KANDIDAT (arus USD: UNKNOWN, dari hitungan saja)' untuk trading manual pemilik.
    // Tidak pernah membuka posisi, maks 4/jam, hanya bila syarat lain yang terukur lulus (direktur 17 Sep 2026).
    kartuObservasi: z.boolean().default(true),
    // VARIAN AB (user 12 Sep 2026: "absorpsi terdeteksi dan akumulasi terkonfirmasi, inilah saatnya bot mengambil posisi") — paper.
    // Akumulasi terkonfirmasi = ≥ minBukti dari: holder naik ≥ holderNaikPct % (2 jam), KOL menambah (≥2 beli 24 jam, terakhir ≤3 jam),
    // wallet dikenal menambah (walletQ repeat), arus berbalik (beli1j ≥ jual1j).
    ab: z.object({
      aktif: z.boolean().default(true),
      maksPosisi: z.number().int().min(1).default(4),
      kunciJam: z.number().min(1).default(12),
      minBukti: z.number().int().min(1).max(4).default(2),
      holderNaikPct: z.number().min(0).default(3),
      slPct: z.number().min(5).max(95).default(35),       // masuk di dasar: batal bila dasar jebol
      timeStopMenit: z.number().int().min(30).default(720),
      chains: z.array(z.string()).default(["robinhood", "bsc", "solana", "base"]),
      // AB v3 (12 Sep 2026 malam, backtest 686 alert): pemicu = ALERT BELI KOL saat holder naik ≥3 %/2 jam (banyak address membeli) →
      // 57 % ≥1,8× / 43 % ≥2×, exit 1,25/$ (mcap ≤ $1 jt) vs semua alert 36 %; 'harga flat + jual banyak' dari snapshot justru negatif
      // (0–9 % ≥1,8×) → job absorpsi hanya kartu, tidak membuka posisi (dariAbsorpsi=false).
      mcapMaksUsd: z.number().min(0).default(1_000_000),
      hanyaInti: z.boolean().default(true),                 // pemicu hanya alert trader inti (bukan Fb/F4b)
      dariAbsorpsi: z.boolean().default(false),             // true = job absorpsi juga boleh membuka (rule lama, terbukti lemah)
    }).default({ aktif: true, maksPosisi: 4, kunciJam: 12, minBukti: 2, holderNaikPct: 3, slPct: 35, timeStopMenit: 720, chains: ["robinhood", "bsc", "solana", "base"], mcapMaksUsd: 1_000_000, hanyaInti: true, dariAbsorpsi: false }),
  }).default({ aktif: true, intervalMenit: 5, turunMinPct: 30, minJual1j: 30, rasioJualBeli: 0.8, jendelaMenit: 60, rentangMaksPct: 12, turunJendelaMaksPct: 6, mcapMinUsd: 50_000, mcapMaksUsd: 20_000_000, jedaJam: 6, turunMaksPct: 85, volMin1jUsd: 5_000, liqMinUsd: 10_000, butuhKolBeliJam: 6, kartuObservasi: true, ab: { aktif: true, maksPosisi: 4, kunciJam: 12, minBukti: 2, holderNaikPct: 3, slPct: 35, timeStopMenit: 720, chains: ["robinhood", "bsc", "solana", "base"], mcapMaksUsd: 1_000_000, hanyaInti: true, dariAbsorpsi: false } }),
  // WALLET HEBAT (user 12 Sep 2026): penilaian on-chain per handle wallet KOL dengan ukuran early (src2/belajar/walletHebat.ts).
  walletHebat: z.object({
    aktif: z.boolean().default(true),
    hari: z.number().int().min(3).default(14),
    intervalJam: z.number().min(1).default(24),
    minBeli: z.number().int().min(3).default(8),        // beli pertama minimal untuk lolos ambang
    minHit18: z.number().min(0).max(1).default(0.6),    // ≥60 % beli naik ≥1,8× dalam 24 jam
    earlyMaks: z.number().min(0).max(1).default(0.6),   // median harga beli ÷ puncak 24 jam ≤ ini = masuk awal
  }).default({ aktif: true, hari: 14, intervalJam: 24, minBeli: 8, minHit18: 0.6, earlyMaks: 0.6 }),
  // LEAK.ME — Crypto KOL Tracker (user 12 Sep 2026): channel @leakmealpha memposting proyek yang di-follow banyak KOL di X
  // (sinyal atensi sebelum alert beli). Pesan tanpa CA → simbol+chain dipetakan ke token; lihat src2/belajar/leakMe.ts.
  leakMe: z.object({
    aktif: z.boolean().default(true),
    chat: z.string().default("leakmealpha"),           // awalan dm_pantau.dari
    minKol: z.number().int().min(1).default(5),          // KOL follow minimal untuk kartu ke chat sinyal
    mcapMaksUsd: z.number().min(0).default(2_000_000),   // kartu hanya bila mcap token ≤ ini (0 = tanpa batas)
    umurMaksHari: z.number().min(1).default(7),          // pemetaan simbol hanya ke token berumur ≤ ini
    chains: z.array(z.string()).default(["robinhood", "bsc", "solana", "base"]),
    labelKirim: z.array(z.string()).default(["NEW PROJECT", "LIVE CAMPAIGN", "PRE-LAUNCH"]),
    pantauWatchlist: z.boolean().default(true),          // token terpetakan masuk mikro_watch tier 1
    intervalDetik: z.number().min(15).default(60),
  }).default({ aktif: true, chat: "leakmealpha", minKol: 5, mcapMaksUsd: 2_000_000, umurMaksHari: 7, chains: ["robinhood", "bsc", "solana", "base"], labelKirim: ["NEW PROJECT", "LIVE CAMPAIGN", "PRE-LAUNCH"], pantauWatchlist: true, intervalDetik: 60 }),
  // META DARI NAMA TOKEN (user 11 Sep 2026 malam, "banyak meta kucing"): hitungan deterministik dari nama token yang dibeli KOL;
  // keluarga kosong = pakai KELUARGA_BAKU di src2/belajar/metaTema.ts. Laporan Telegram saat sebuah meta melonjak.
  metaTema: z.object({
    aktif: z.boolean().default(true),
    keluarga: z.record(z.string(), z.array(z.string())).default({}),
    minAlert6j: z.number().int().min(1).default(8),
    minMomentum: z.number().min(0).default(1.8),
    minToken24j: z.number().int().min(1).default(4),
    jedaLaporJam: z.number().min(0).default(6),
    mcapKecilUsd: z.number().min(0).default(1_000_000),
    intervalMenit: z.number().min(1).default(15),
  }).default({ aktif: true, keluarga: {}, minAlert6j: 8, minMomentum: 1.8, minToken24j: 4, jedaLaporJam: 6, mcapKecilUsd: 1_000_000, intervalMenit: 15 }),
  // VARIAN KOLplus (user 11 Sep 2026 malam): ikut KOL akumulatif (sedikit aped, sering menambah) — masuk di beli pertama,
  // jual bertahap saat dia menambah, keluar bila dia menjual. Paper saja, kode "KP". Riset: src2/alat/kol-akumulatif.cjs.
  kolplus: z.object({
    aktif: z.boolean().default(true),
    handles: z.array(z.string()).default(["quanterty", "bluntz_capital"]), // + kv kolplus_handles_tambahan
    chains: z.array(z.string()).default(["robinhood", "bsc"]),
    mcapMaksUsd: z.number().min(0).default(500_000),
    minBeliUsd: z.number().min(0).default(500),
    slPct: z.number().min(5).max(95).default(50),
    timeStopMenit: z.number().int().min(10).default(720),
    minNaikPct: z.number().default(10),
    maksPosisi: z.number().int().min(1).default(4),
    maksPerHari: z.number().int().min(1).default(8),
    porsiTambah1: z.number().min(0).max(1).default(0.5),  // dari SISA saat dia menambah #1 (= 50 % modal)
    porsiTambah2: z.number().min(0).max(1).default(0.6),  // dari SISA saat #2 (= 30 % modal; sisa 20 % moonbag)
    minUntungTambahPct: z.number().default(15),           // tambah di bawah ini dari harga masuk kita → tidak dijual
    ikutKeluarSaatDiaJual: z.boolean().default(true),
    intervalDetik: z.number().min(10).default(30),
    maksUmurEventMenit: z.number().min(1).default(20),
    chatLeaderboardId: z.string().default("-1004489332637"), // @fomoleaderboardfeed (dm_pantau.chat_id)
  }).default({ aktif: true, handles: ["quanterty", "bluntz_capital"], chains: ["robinhood", "bsc"], mcapMaksUsd: 500_000, minBeliUsd: 500, slPct: 50, timeStopMenit: 720, minNaikPct: 10, maksPosisi: 4, maksPerHari: 8, porsiTambah1: 0.5, porsiTambah2: 0.6, minUntungTambahPct: 15, ikutKeluarSaatDiaJual: true, intervalDetik: 30, maksUmurEventMenit: 20, chatLeaderboardId: "-1004489332637" }),
  // VARIAN KE — KLAN ELIT (pemilik 17 Sep 2026): konfluensi beli beberapa anggota satu klan fomo.family pada token
  // yang sama dalam jendela pendek. PAPER saja (kode "KE"), TIDAK pernah masuk pt.varianGerbang.
  // `namaKlan` kosong → klan ber-PnL tertinggi dipakai. Riset: docs/riset/hasil-klan.md.
  // Pra-registrasi mengunci: TIDAK ada sel (k, W) yang lolos uji -> `aktif` default FALSE.
  // Nyalakan dengan sadar: klanElit.aktif = true (dan k=3/W=60 menghasilkan NOL sinyal di data 14 hari).
  klanElit: z.object({
    aktif: z.boolean().default(false),
    namaKlan: z.string().default("Fantom Troupe"),        // kosong → klan ber-PnL tertinggi di sumber_china
    handleTambahan: z.array(z.string()).default(["unipcs", "0xcryptosaiyan", "bjornXBT", "Hands", "itszerocap", "AFoolOne"]),
    k: z.number().int().min(2).max(10).default(3),        // anggota berbeda yang harus membeli
    jendelaMenit: z.number().min(1).default(60),
    umurMaksJam: z.number().min(1).default(48),
    chains: z.array(z.string()).default(["robinhood", "bsc", "solana"]),
    mcapMaksUsd: z.number().min(0).default(1_000_000),
    slPct: z.number().min(5).max(95).default(30),
    tp1Pct: z.number().min(5).default(50),
    porsiTp1: z.number().min(0).max(1).default(0.5),
    timeStopMenit: z.number().int().min(10).default(360),
    minNaikPct: z.number().default(10),
    maksPosisi: z.number().int().min(1).default(4),
    ikutKeluar: z.boolean().default(true),
    minJualSideUsd: z.number().min(0).default(300),
    jedaUlangJam: z.number().min(1).default(6),
    maksUmurEventMenit: z.number().min(1).default(20),
    intervalDetik: z.number().min(30).default(300),       // job 5 menit
    /** true hanya bila ada sel (k, W) yang LOLOS uji di hasil-klan.md — mengatur tanda peringatan di kartu. */
    lolosUji: z.boolean().default(false),
  }).default({ aktif: false, namaKlan: "Fantom Troupe", handleTambahan: ["unipcs", "0xcryptosaiyan", "bjornXBT", "Hands", "itszerocap", "AFoolOne"], k: 3, jendelaMenit: 60, umurMaksJam: 48, chains: ["robinhood", "bsc", "solana"], mcapMaksUsd: 1_000_000, slPct: 30, tp1Pct: 50, porsiTp1: 0.5, timeStopMenit: 360, minNaikPct: 10, maksPosisi: 4, ikutKeluar: true, minJualSideUsd: 300, jedaUlangJam: 6, maksUmurEventMenit: 20, intervalDetik: 300, lolosUji: false }),
  // VARIAN WP — WALLET PROFIT (pemilik 17 Sep 2026: "Elit Global kalau pusing dibuang saja; cari yang memang
  // profit trade-nya, tidak harus mereka"). Papan harian per chain berisi wallet yang PnL terealisasinya (FIFO
  // per token dari tape) positif DAN tidak bergantung satu token; lengan paper WP mengikuti beli mereka KE DEPAN
  // memakai kohort BEKU dari papan D−1. Pra-registrasi: docs/riset/RANCANGAN-WALLET-PROFIT.md.
  // ⚠ ANGKA EXIT X1 (tp1Pct/tp1Porsi/trailingPct/slPct/timeStopMenit), saringan, dan modalUsd DIBEKUKAN sampai
  // vonis 24 Sep 2026. Mengubahnya membuat hitungan 30 token unik mulai dari nol.
  // WP/WPJ/WPK sengaja TIDAK ada di pt.varianGerbang → tidak bisa naik live otomatis.
  walletProfit: z.object({
    aktif: z.boolean().default(true),            // hitung papan + kirim kartu
    shadow: z.boolean().default(true),           // buka posisi paper WP/WPJ/WPK
    chains: z.array(z.string()).default(["robinhood", "solana", "bsc", "arc"]),
    jendelaHari: z.number().min(1).default(7),
    jamPapanWib: z.number().int().min(0).max(23).default(6),
    // Papan dari sumber terlalu tipis TIDAK diterbitkan — lebih baik kosong daripada peringkat karangan.
    minBarisSumber: z.number().int().min(0).default(200),
    kohortN: z.number().int().min(1).default(20),
    // ── saringan papan (rancangan §2.3) ──
    minTradeTutup: z.number().int().min(1).default(5),
    minTokenUntung: z.number().int().min(1).default(3),
    minHariAktif: z.number().int().min(1).default(3),
    minMenangPct: z.number().min(0).default(50),
    ukuranMinUsd: z.number().min(0).default(50),
    ukuranMaksUsd: z.number().min(0).default(5_000),
    botMaksTxPer5m: z.number().int().min(1).default(25),
    botMinDetikBalik: z.number().min(0).default(10),
    sniperMs: z.number().min(0).default(0),      // beli ≤ ini sesudah pool lahir = sniper (chain tanpa blok)
    // ── gerbang entry shadow (rancangan §3) ──
    umurMaksJam: z.number().min(1).default(48),
    liqMinUsd: z.number().min(0).default(10_000),
    liqMinSolanaUsd: z.number().min(0).default(15_000),
    ttlDetik: z.number().min(10).default(120),   // lewat = no-fill, TETAP masuk ledger sebagai penyebut
    maksUmurBeliMenit: z.number().min(1).default(10),
    modalUsd: z.number().min(1).default(8),
    maksPosisi: z.number().int().min(1).default(6),
    // ── exit X1 BEKU ──
    tp1Pct: z.number().default(40),
    tp1Porsi: z.number().min(0).max(1).default(0.5),
    trailingPct: z.number().default(25),
    slPct: z.number().default(25),
    timeStopMenit: z.number().int().default(60),
    ikutJualPorsi: z.number().min(0).max(1).default(0.5),  // lengan WPJ keluar saat dia jual ≥ ini
    maksKartuPerJam: z.number().int().min(0).default(8),
    intervalDetik: z.number().min(15).default(60),
    // Kurs quote rh_swap: USDG = $1. Quote tanpa kurs → trade-nya DIBUANG, tidak pernah ditebak.
    kursQuote: z.record(z.string(), z.number()).default({ "0x5fc5360d0400a0fd4f2af552add042d716f1d168": 1e-6 }),
  }).default({
    aktif: true, shadow: true, chains: ["robinhood", "solana", "bsc", "arc"], jendelaHari: 7, jamPapanWib: 6,
    minBarisSumber: 200, kohortN: 20, minTradeTutup: 5, minTokenUntung: 3, minHariAktif: 3, minMenangPct: 50,
    ukuranMinUsd: 50, ukuranMaksUsd: 5_000, botMaksTxPer5m: 25, botMinDetikBalik: 10, sniperMs: 0,
    umurMaksJam: 48, liqMinUsd: 10_000, liqMinSolanaUsd: 15_000, ttlDetik: 120, maksUmurBeliMenit: 10,
    modalUsd: 8, maksPosisi: 6, tp1Pct: 40, tp1Porsi: 0.5, trailingPct: 25, slPct: 25, timeStopMenit: 60,
    ikutJualPorsi: 0.5, maksKartuPerJam: 8, intervalDetik: 60,
    kursQuote: { "0x5fc5360d0400a0fd4f2af552add042d716f1d168": 1e-6 },
  }),
  saranAlpha: z.object({
    aktif: z.boolean().default(true),
    intervalMenit: z.number().min(5).default(30),
    maksSaran: z.number().int().min(1).max(10).default(5),
    maksKandidat: z.number().int().min(5).max(40).default(20),
    liqMinUsd: z.number().min(0).default(5_000),
    jendelaDedupJam: z.number().min(0).default(2), // CA yang sama tidak dikirim ulang dalam jendela ini
    kirimTelegram: z.boolean().default(true),
    timeoutDetik: z.number().min(10).default(120),
    model: z.string().nullable().default(null), // null = pakai pembacaAlpha.model
    // chat umpan alert bot: temanya generik ("alert beli wallet fomo"), tidak dihitung sebagai narasi pasar
    chatUmpanAlert: z.array(z.string()).default(["copyfomo_bot", "fomomulti", "fomomultievm", "fomomultirobinhood", "topfomoalerts"]),
  }).default({ aktif: true, intervalMenit: 30, maksSaran: 5, maksKandidat: 20, liqMinUsd: 5_000, jendelaDedupJam: 2, kirimTelegram: true, timeoutDetik: 120, model: null, chatUmpanAlert: ["copyfomo_bot", "fomomulti", "fomomultievm", "fomomultirobinhood", "topfomoalerts"] }),
  // PAPAN FEE CLAWRENA/CLAWPUMP (17 Sep 2026, tweet @Andri_Snnn & @yizhuosol yang ditunjukkan pemilik): proyek
  // diperingkat menurut fee 24 jam + buyback SOL. Halaman publik /analytics memuat data lengkap di payload SSR
  // (diuji: HTTP 200 tanpa login; endpoint /api/* 404). Pengumpul murni → tabel clawrena_fee.
  clawrena: z.object({
    aktif: z.boolean().default(true),
    intervalMenit: z.number().min(5).default(60),
    url: z.string().default("https://clawpump.tech/analytics"),
    timeoutDetik: z.number().min(5).default(25),
  }).default({ aktif: true, intervalMenit: 60, url: "https://clawpump.tech/analytics", timeoutDetik: 25 }),
  // LEDGER TESIS (17 Sep 2026, contoh pemilik $MI di Arc + usul partner Astra): narasi = SHORTLIST + ledger
  // tesis BERTIMESTAMP, bukan grid varian baru. Tiap `intervalMenit` token dengan sebutan baru (x_sebut /
  // posting grup alpha / alert KOL) dan umur <= `umurMaksHari` dirangkum modelnya menjadi tesis <=3 kalimat
  // dari BUKTI saja + jenis narasi + kepercayaan BUKTI (bukan skor profit). Tidak membuka posisi.
  tesisLedger: z.object({
    aktif: z.boolean().default(true),
    intervalMenit: z.number().min(1).default(10),
    umurMaksHari: z.number().min(0.5).default(7),
    maksTokenPerTick: z.number().int().min(1).max(20).default(6),  // batas panggilan model per tick
    jedaBarisMenit: z.number().min(0).default(30),                 // jeda minimum antar baris untuk token yang sama
    timeoutDetik: z.number().min(10).default(90),
    model: z.string().nullable().default(null),                    // null = pakai pembacaAlpha.model
    kirimTelegram: z.boolean().default(true),
    maksKartuPerJam: z.number().int().min(0).max(30).default(6),
    mcapMaksKartuUsd: z.number().min(0).default(1_000_000),
  }).default({ aktif: true, intervalMenit: 10, umurMaksHari: 7, maksTokenPerTick: 6, jedaBarisMenit: 30, timeoutDetik: 90, model: null, kirimTelegram: true, maksKartuPerJam: 6, mcapMaksKartuUsd: 1_000_000 }),
  // THESIS KOL (rencana §7): parser thesis copyfomo, akumulasi beli ke-N lintas hari, conviction, konfluensi.
  // SKOR RUG (Profit v1 A4): job skor-rug menilai tiap token baru ≥ tundaMenit setelah terlihat + label hasil 24 jam (tabel skor_rug)
  skorRug: z.object({
    aktif: z.boolean().default(true),
    maksPerTick: z.number().int().min(100).default(3000),
    tundaMenit: z.number().min(0).default(10),
  }).default({ aktif: true, maksPerTick: 3000, tundaMenit: 10 }),
  // ARC SIAP LIVE (rencana Arc 15 Sep 2026): job arc-siap memeriksa tiap 30 mnt apakah Arc boleh live — quote GMGN arc berhasil DAN
  // ≥ minTutup posisi paper F4A tutup dengan PnL > 0 dan menang ≥ minMenang. Hanya MEMBERI TAHU; live Arc dinyalakan setelah jalur
  // eksekusi (USDC native 18 desimal vs ERC-20 6 desimal, saldo, rekonsiliasi) diuji dengan satu beli kecil.
  arcSiap: z.object({
    aktif: z.boolean().default(true),
    minTutup: z.number().int().min(1).default(15),
    minMenang: z.number().min(0).max(1).default(0.5),
  }).default({ aktif: true, minTutup: 15, minMenang: 0.5 }),
  // PEMINDAI TRADER ARC (user 16 Sep 2026: "scan ARC chain siapa trader bagusnya"): log swap PoolManager V4 Arc
  // → siapa beli/jual berapa USD; papan 24 jam dipakai untuk kartu & sinyal "wallet bagus beli" ke grup ARC.
  arcTrader: z.object({
    aktif: z.boolean().default(true),
    tokenTeratas: z.number().int().min(1).max(20).default(6),
    blokMundur: z.number().int().min(1000).max(60_000).default(7200), // blok 0,5 dtk → ±60 menit
    minUsdTx: z.number().min(0).default(200),                          // tx di bawah ini tidak dicari pemiliknya (hemat RPC)
    maksTxResolve: z.number().int().min(10).max(2000).default(150),
    minVol24hTokenUsd: z.number().min(0).default(5000),
    jedaRpcMs: z.number().int().min(50).max(5000).default(600),
    minNetBoardUsd: z.number().min(0).default(500),                    // ambang untung 24 jam agar wallet disebut "pemenang"
    botMaksTxJendela: z.number().int().min(2).default(25),              // tx sebanyak ini dalam 1 jendela = mesin, bukan trader
    minBeliSinyalUsd: z.number().min(0).default(300),
    kartuTiapTick: z.boolean().default(true),
  }).default({ aktif: true, tokenTeratas: 6, blokMundur: 7200, minUsdTx: 200, maksTxResolve: 150, minVol24hTokenUsd: 5000, jedaRpcMs: 600, minNetBoardUsd: 500, botMaksTxJendela: 25, minBeliSinyalUsd: 300, kartuTiapTick: true }),
  // JALUR CEPAT TRADER INTI DI ARC (user 16 Sep 2026: "beri tahu tokennya SECEPATNYA di grup ARC"):
  // pindaian ringan tiap beberapa menit, daftar token dari DB (tanpa GeckoTerminal), jendela blok pendek.
  arcInti: z.object({
    aktif: z.boolean().default(true),
    intervalMenit: z.number().int().min(1).max(60).default(5),
    blokMundur: z.number().int().min(200).max(20000).default(900),
    minUsdTx: z.number().min(0).default(100),
    maksTxResolve: z.number().int().min(5).max(500).default(60),
  }).default({ aktif: true, intervalMenit: 5, blokMundur: 900, minUsdTx: 100, maksTxResolve: 60 }),
  // PANTAU NAMA TOKEN BARU DI ARC (user 16 Sep 2026: "kalau ada token bernama aka/akafun/aka.fun beri tahu
  // SECEPAT MUNGKIN"): event Initialize PoolManager V4 → simbol/nama token baru → cocokkan kata di bawah.
  arcNama: z.object({
    aktif: z.boolean().default(true),
    kata: z.array(z.string()).default(["aka", "akafun", "aka.fun"]),
    intervalDetik: z.number().int().min(15).max(900).default(60),
    blokMaksMundur: z.number().int().min(100).max(20000).default(2400),
    maksTokenPerTick: z.number().int().min(10).max(2000).default(500),
  }).default({ aktif: true, kata: ["aka", "akafun", "aka.fun"], intervalDetik: 60, blokMaksMundur: 2400, maksTokenPerTick: 500 }),
  // RADAR ARC (user 16 Sep 2026: "kenapa koin bagus sebanyak ini tidak ada yang kamu track?"): semua swap V4/V3/V2
  // berpasangan USDC dibaca dari rantai tiap `intervalDetik`, diringkas per 5 menit, kartu RUNNER/RAMAI ke grup ARC.
  arcRadar: z.object({
    aktif: z.boolean().default(true),
    intervalDetik: z.number().int().min(20).max(600).default(60),
    jedaRpcMs: z.number().int().min(50).max(3000).default(350),
    maksBlokPerTick: z.number().int().min(120).max(6000).default(1200),
    backfillJam: z.number().min(0).max(168).default(48),
    backfillPotongPerTick: z.number().int().min(0).max(50).default(6),
    simpanJam: z.number().min(6).max(168).default(48),
    minVol15mUsd: z.number().min(0).default(8000),
    minVol60mUsd: z.number().min(0).default(25_000),
    naik15mPct: z.number().default(35),
    naik60mPct: z.number().default(80),
    minSwap15m: z.number().int().min(0).default(25),
    ramaiVol60mUsd: z.number().min(0).default(60_000),
    ramaiUmurMaksJam: z.number().min(0).default(12),
    eskalasiKali: z.number().min(1.1).default(2),
  }).default({ aktif: true, intervalDetik: 60, jedaRpcMs: 350, maksBlokPerTick: 1200, backfillJam: 48, backfillPotongPerTick: 6, simpanJam: 48, minVol15mUsd: 8000, minVol60mUsd: 25_000, naik15mPct: 35, naik60mPct: 80, minSwap15m: 25, ramaiVol60mUsd: 60_000, ramaiUmurMaksJam: 12, eskalasiKali: 2 }),
  // VARIAN PT — "per-trader terbukti" (17 Sep 2026, direktur: "goal PROFIT, test termasuk fee"). Mesin edge (belajar/edgeTrader.ts)
  // menguji ulang tiap trader tiap intervalJam dengan fee nyata & pecah-waktu; PT hanya ikut trader yang lolos, dengan exit
  // hasil ujinya. Live mengikuti PT (varianChain) dengan modal per posisi modalVarianUsd.PT.
  pt: z.object({
    aktif: z.boolean().default(true),
    chains: z.array(z.string()).default(["solana", "robinhood"]),
    hari: z.number().int().min(4).max(60).default(14),
    modalUji: z.number().min(1).default(40),
    jedaDetik: z.number().int().min(0).default(45),
    minN: z.number().int().min(10).default(30),
    intervalJam: z.number().min(1).default(6),
    maksPosisiChain: z.number().int().min(1).default(1),
    // SL maksimum yang boleh dipilih mesin edge (17 Sep 2026, user: "sekali entry gagal mati kau" — modal $40):
    // rugdalio SL35 vs SL50 hanya beda 10 % total, tapi rugi terburuk per trade −43 % vs −56 % dari posisi
    slMaksPct: z.number().min(10).max(90).default(35),
    // Gerbang paper → live otomatis (user 17 Sep 2026: "coba di paper, kalau yakin baru live"): syarat nyala & mati di edgeTrader.ptSiapTick
    siapLive: z.object({
      aktif: z.boolean().default(true),
      minTutup: z.number().int().min(1).default(8),
      minMenang: z.number().min(0).max(1).default(0.35),
    }).default({ aktif: true, minTutup: 8, minMenang: 0.35 }),
    // Varian paper yang ikut gerbang otomatis itu (17 Sep 2026): PT (per-trader terbukti) & AP (post pertama grup alpha).
    // Syaratnya sama untuk semua; hanya PT yang juga wajib punya ≥ 1 trader lolos mesin edge.
    varianGerbang: z.array(z.string()).default(["PT", "AP", "MK"]),
  }).default({ aktif: true, chains: ["solana", "robinhood"], hari: 14, modalUji: 40, jedaDetik: 45, minN: 30, intervalJam: 6, maksPosisiChain: 1, slMaksPct: 35, siapLive: { aktif: true, minTutup: 8, minMenang: 0.35 }, varianGerbang: ["PT", "AP", "MK"] }),
  // VARIAN AP — POST PERTAMA GRUP ALPHA (17 Sep 2026, riset docs/riset/hasil-b.md keluarga B). Satu-satunya aturan masuk
  // yang lolos uji 14 hari dengan fee nyata: masuk pada POST PERTAMA sebuah token di grup fomomulti (Solana), hanya token
  // yang sudah ada di tabel tokens sebelum post. n 116, menang 32,8 %, total +1046.3, tanpa terbaik +866.8, paruh
  // +688.2/+49.8, 4/4 exit tetangga positif (modal $40, jeda 45 dtk). Edge habis ±3 mnt → jalur cepat regex di
  // sesiPengguna.ts (tanpa LLM/tick) dan posisi hanya dibuka bila latensi ≤ maksLatensiDetik.
  ap: z.object({
    aktif: z.boolean().default(true),
    chats: z.array(z.string()).default(["fomomulti"]), // nama chat alpha (tanpa @) atau label telegram.chatIdAlias
    chains: z.array(z.string()).default(["solana"]),   // Robinhood diuji & RUGI (n 29, tanpa terbaik −63.0, 0/36 exit positif)
    maksPosisiChain: z.number().int().min(1).default(1),
    maksLatensiDetik: z.number().int().min(5).default(60), // uji jeda masuk: 45 dtk LOLOS, 2–3 mnt paruh 2 negatif, 10 mnt rugi
    // Exit terbaik dengan SL ≤ pt.slMaksPct (35) dari grid 24 exit: SL25 TP150/50 tr30 ts60 (tanpa terbaik +866.8,
    // paruh +688.2/+49.8, tetangga [+1030.1 +1136.2 +846.2 +1297.4], DD −178.6). Semua varian SL35 gagal paruh 2.
    exit: z.object({
      sl: z.number().min(5).max(90).default(25),
      tp1: z.number().min(10).default(150),
      porsi: z.number().min(0.1).max(1).default(0.5),
      trail: z.number().min(5).max(90).default(30),
      ts: z.number().int().min(5).default(60),
    }).default({ sl: 25, tp1: 150, porsi: 0.5, trail: 30, ts: 60 }),
  }).default({ aktif: true, chats: ["fomomulti"], chains: ["solana"], maksPosisiChain: 1, maksLatensiDetik: 60, exit: { sl: 25, tp1: 150, porsi: 0.5, trail: 30, ts: 60 } }),
  // SUMBER BADI — grup Telegram MEMEBADI (18 Sep 2026, pemilik: "kita bisa pelajari ini"). Grup berisi bot sinyal
  // buatan orang lain (TokenScan, BADIDOG) dengan topik forum: CA grade A, CA DARI MEMBER, TOKEN HOT DI X,
  // RINGKASAN HARIAN, INFO PENTING, BADI ALPHA, PNL. STATUS catat-saja: pesan hanya DICATAT ke badi_pesan/badi_call
  // (migrasi 086) untuk diukur; tidak ada posisi, tidak ada kartu, tidak masuk antrean call. Naik status hanya setelah
  // >= 20 call terukur DAN ambang BD-1 di keputusan/aturanVersi.ts terpenuhi (docs/riset/sumber-badi.md).
  badi: z.object({
    aktif: z.boolean().default(true),
    status: z.enum(["catat-saja", "kartu", "paper"]).default("catat-saja"),
    // label chat (telegram.chatIdAlias) yang isinya diurai sumberBadi; harus juga ada di telegram.chatCatatSaja
    chats: z.array(z.string()).default(["memebadi"]),
    // id topik forum -> nama kanal yang dipakai di laporan. Diisi setelah topik terbaca dari sesi.
    topik: z.record(z.string(), z.string()).default({}),
    minCallTerukur: z.number().int().min(1).default(20),
  }).default({ aktif: true, status: "catat-saja", chats: ["memebadi"], topik: {}, minCallTerukur: 20 }),
  // VARIAN BP ("Badi Plan", 18 Sep 2026) — MENGIKUTI CALL GRUP MEMEBADI atas perintah pemilik: "ikuti saran dia
  // gunakan saldo yang ada per posisi 20 dolar test. ikuti tp dan SL yang dikasi dan ambil di yang scenario B yang
  // agak dalam". Satuan sinyalnya CALL PEMILIK GRUP di topik "CA grade A" + kalimat instruksinya, BUKAN kartu bot
  // dan BUKAN alert BADI ALPHA. Mesin: src2/belajar/mesinBp.ts; parser: src2/belajar/badiPlan.ts.
  //
  // LIVE BAKU MATI. Uang nyata hanya mengalir bila SEMUA ini benar: badiPlan.live = true DAN "BP" ada di
  // gmgnTrade.varianChain.solana DAN gmgnTrade.modalVarianUsd.BP = 20 DAN gmgnTrade.aktif. Ketiganya dipasang
  // sekaligus oleh `node scripts/pasang-badi-plan.cjs --live=ya`, yang DIJALANKAN PEMILIK SENDIRI.
  badiPlan: z.object({
    aktif: z.boolean().default(true),        // paper + antre + kartu
    live: z.boolean().default(false),        // saklar uang nyata — hanya pemilik yang menyalakan
    chain: z.string().default("solana"),
    modalUsd: z.number().default(20),
    maksPosisi: z.number().int().default(2),
    cadanganFeeUsd: z.number().default(3),
    kedaluwarsaJam: z.number().default(24),
    remRugiTotalUsd: z.number().default(20),
    remRugiHarianUsd: z.number().default(20),
    /** pengirim yang SAH sebagai sumber instruksi. `mrbadidoyo` tidak cocok dengan HANDLE_PUBLIK di
     *  sumberBadi.ts sehingga tersimpan sebagai hash `anggota#ba34f5` (949 pesan, penulis semua RINGKASAN
     *  HARIAN & 121 pesan CA grade A). Keduanya didaftarkan supaya identitasnya tidak putus. */
    pemilikGrup: z.array(z.string()).default(["anggota#ba34f5", "mrbadidoyo", "badidoyo"]),
    kanalCall: z.array(z.string()).default(["CA grade A"]),
    kanalInstruksi: z.array(z.string()).default(["CA grade A", "TOKEN HOT DI X", "General"]),
    jendelaInstruksiMenit: z.number().default(90),   // call -> kalimat instruksi menyusul (LCAT: 1 & 37 mnt)
    umurKartuJam: z.number().default(12),            // umur maksimum kartu TRADING PLAN yang boleh dipakai
    intervalDetik: z.number().default(15),
    maksPantau: z.number().int().default(8),         // rencana ANTRE yang dipantau per tick (server 1 core)
    toleransiZonaPct: z.number().default(1),         // isi hanya bila harga <= batas atas zona + 1 %
    tolakBedaHargaKali: z.number().default(2),       // last look: umpan vs pool beda >= 2x -> tunda isi
    gasTanpaZonaPaper: z.boolean().default(true),    // call "Gas" tanpa zona -> posisi PAPER BPg (tidak pernah live)
    konfirmasiCandle: z.boolean().default(true),     // hormati syarat "candle 15m close di atas $X"
    tfKonfirmasi: z.string().default("15m"),
    /** ANGKA KAMI, bukan angka mereka: rencana mereka tidak pernah mengatur sisa sesudah TP terakhir. */
    trailingMoonbagPct: z.number().default(40),
    fibLabel: z.boolean().default(true),             // LABEL fib di kartu; tidak pernah mengubah keputusan
    fibJendelaJam: z.number().default(24),
    fibTolPct: z.number().default(3),
  }).default({
    aktif: true, live: false, chain: "solana", modalUsd: 20, maksPosisi: 2, cadanganFeeUsd: 3,
    kedaluwarsaJam: 24, remRugiTotalUsd: 20, remRugiHarianUsd: 20,
    pemilikGrup: ["anggota#ba34f5", "mrbadidoyo", "badidoyo"],
    kanalCall: ["CA grade A"], kanalInstruksi: ["CA grade A", "TOKEN HOT DI X", "General"],
    jendelaInstruksiMenit: 90, umurKartuJam: 12, intervalDetik: 15, maksPantau: 8,
    toleransiZonaPct: 1, tolakBedaHargaKali: 2, gasTanpaZonaPaper: true,
    konfirmasiCandle: true, tfKonfirmasi: "15m", trailingMoonbagPct: 40,
    fibLabel: true, fibJendelaJam: 24, fibTolPct: 3,
  }),
  // GRUP SCAN (18 Sep 2026) — SATU-SATUNYA jalur MENULIS ke Telegram lewat sesi akun pemilik. Pemilik membuat grup
  // khusus ("Scan Group": akun pemilik + bot Rick + bot TokenScan) dan mengizinkan bot mengirim CA ke sana supaya
  // kartu data tokennya bisa dibaca. Pagar keras & alasannya ada di `src2/belajar/scanGrup.ts`.
  //
  // BAKU MATI. Dinyalakan hanya lewat `scripts/pasang-scan-grup.cjs --judul="Scan Group"` sesudah pemilik memberi
  // judul grup PERSIS; kalau judul tidak ketemu di dialog akun (= akun sesi belum diundang) atau ambigu, atau
  // komposisi anggotanya tidak cocok, fitur MATI SENDIRI dengan log warn. Bot tidak pernah join lewat undangan.
  scanGrup: z.object({
    aktif: z.boolean().default(false),
    judul: z.string().default(""),                 // judul grup PERSIS; kosong = fitur mati
    chatId: z.string().nullable().default(null),   // menang atas judul bila diisi
    // Username bot yang WAJIB hadir di grup (verifikasi anti-salah-grup). Kosong = jangan ditebak: username
    // sebenarnya dibaca dari daftar peserta saat resolve, dan balasan diterima dari bot mana pun di grup itu.
    bot: z.array(z.string()).default([]),
    // Bentuk kiriman per bot, mis. {"tokenscan":"{ca}","rick":"/x {ca}"} — Rick bermode privasi hanya melihat
    // perintah/mention. Dua format yang menghasilkan teks SAMA dikirim SEKALI. Kosong = CA polos sekali.
    formatPerBot: z.record(z.string(), z.string()).default({}),
    maksAnggota: z.number().int().min(2).default(8), // grup berjudul sama tapi ramai = grup yang salah → mati
    jedaDetik: z.number().int().min(5).default(20),
    maksHarian: z.number().int().min(1).default(150),
    dedupMenit: z.number().int().min(1).default(30),
    tungguBalasDetik: z.number().int().min(5).default(25),
  }).default({ aktif: false, judul: "", chatId: null, bot: [], formatPerBot: {}, maksAnggota: 8, jedaDetik: 20, maksHarian: 150, dedupMenit: 30, tungguBalasDetik: 25 }),
  // VARIAN MK — KAPITULASI / "McLAREN ENTRY" (17 Sep 2026, riset docs/riset/hasil-g.md; user: "masuk di dasar range
  // terkuat yang bakal memantul"). Satu-satunya daerah keluarga G yang membayar: token umur ≥ 24 j, MC ≥ $1 jt, atensi
  // BERTAHAN (≥ 3 handle berbeda tersebar ≥ 2 hari), holder tidak turun & likuiditas ≥ 0,7× 24 j lalu, harga ≤ 0,60 ×
  // tinggi 6 jam TAPI sudah ≥ terendah 30 mnt × 1,03; $40 sekali, tanpa tangga. n 35, +$120,6, tanpa terbaik +$104,5,
  // 20/20 kontrol acak kalah — TAPI paruh 2 tanpa-terbaik −$5,8 dan 2 token = 74 % net → BELUM LOLOS. Karena itu MK
  // hanya PAPER + kartu sinyal ke penerima sinyal (trading manual user); live tidak dinyalakan sebelum papernya cukup.
  // SL dibatasi pt.slMaksPct (35 %) walau riset memakai −50 % — dicatat di kartu & catatan posisi.
  mk: z.object({
    aktif: z.boolean().default(true),
    chains: z.array(z.string()).default(["solana", "robinhood"]),
    mcMinUsd: z.number().min(0).default(1_000_000),     // MC ≥ $1 jt (G1); $500k (G2) lebih lemah
    koreksiPct: z.number().min(5).max(95).default(40),  // harga ≤ tinggi 6 jam × (1 − 40 %); 20/30 % RUGI besar
    umurMinJam: z.number().min(0).default(24),
    minHandle: z.number().int().min(1).default(3),      // atensi bertahan: ≥ 3 handle KOL berbeda
    minHariAtensi: z.number().min(0).default(2),        // alert pertama → alert terakhir ≥ 2 hari
    maksPosisiChain: z.number().int().min(1).default(2),
    // Exit riset G1: SL −50, TP +50 jual 100 %, trailing 30 sesudah puncak, time stop 3 hari bila < +10 %.
    exit: z.object({
      sl: z.number().min(5).max(90).default(50),
      tp1: z.number().min(10).default(50),
      porsi: z.number().min(0.1).max(1).default(1),
      trail: z.number().min(5).max(90).default(30),
      ts: z.number().int().min(5).default(4320),
    }).default({ sl: 50, tp1: 50, porsi: 1, trail: 30, ts: 4320 }),
  }).default({
    aktif: true, chains: ["solana", "robinhood"], mcMinUsd: 1_000_000, koreksiPct: 40, umurMinJam: 24,
    minHandle: 3, minHariAtensi: 2, maksPosisiChain: 2, exit: { sl: 50, tp1: 50, porsi: 1, trail: 30, ts: 4320 },
  }),
  // VARIAN MP — "MANUAL PEMILIK" (17 Sep 2026). Kalimat pemilik dikodekan APA ADANYA:
  //   "cek narasi. cek holder, cari support buy, sell jika sudah naik dan volume berkurang, holder berkurang semua exit."
  // Universe = NARASI (≥ 2 sumber atensi independen dalam 6 jam: handle KOL / caller grup alpha / handle tape / x_sebut),
  // bukan satu alert KOL. Masuk = holder naik ≥ 10 %/30 mnt DAN harga menyentuh zona support VALID (keputusan/support.ts,
  // ≥ 2 komponen independen — bukan "% dari ATH"). Keluar = (a) naik ≥ 20 % & volume 5 mnt turun 2 interval berturut
  // < 60 % puncak, (b) holder turun ≥ 2 % dari puncak, (c) SL di bawah zona support (maks −25 %), (d) hard exit 6 jam.
  //
  // VONIS BACKTEST (docs/riset/hasil-mp.md, pra-registrasi docs/riset/RANCANGAN-MP.md): **TIDAK LOLOS**. 15 hari,
  // fee nyata: n 59 (59 token), menang 17 %, total −$299,6 pada $38/posisi, kedua paruh negatif, 0/4 exit tetangga
  // positif, dan MP hanya mengalahkan 21/200 seed masuk-acak (lebih buruk daripada acak). Tanpa fee pun −$127,5.
  // Yang membayar hanya bagian EXIT pemilik: 9 posisi keluar lewat "naik + volume kering" (+$109,7) sementara 50 posisi
  // keluar di SL (−$409,3). Exit "holder turun" tidak pernah memicu (holder jarang turun di 6 jam pertama).
  //
  // TETAP DIPASANG sebagai PAPER + KARTU SINYAL karena ini cara pemilik dan dia ingin mengikutinya manual. MP sengaja
  // TIDAK dimasukkan ke pt.varianGerbang → tidak bisa naik ke live otomatis. Kartu pertama memuat vonis di atas.
  mp: z.object({
    aktif: z.boolean().default(true),
    chains: z.array(z.string()).default(["solana", "robinhood", "bsc", "base"]),
    intervalDetik: z.number().int().min(30).max(600).default(60),
    atensiJendelaJam: z.number().min(1).max(48).default(6),
    minSumber: z.number().int().min(2).default(2),      // ≥ 2 sumber INDEPENDEN (identitas berbeda)
    umurMaksJam: z.number().min(1).default(48),
    liqMinUsd: z.number().min(0).default(15_000),
    holderNaikPct: z.number().min(0).default(10),       // +10 % dalam 30 menit
    holderJendelaMenit: z.number().min(5).default(30),
    supportMinSkor: z.number().min(0).max(100).default(40),
    supportTolPct: z.number().min(0).default(2),
    maksPosisiChain: z.number().int().min(1).default(1),
    dedupJam: z.number().min(1).default(6),
    exit: z.object({
      naikMinPct: z.number().min(1).default(20),        // (a) syarat "sudah naik"
      volTurunPct: z.number().min(1).max(100).default(60),
      volBerturut: z.number().int().min(1).default(2),
      holderTurunPct: z.number().min(0.1).default(2),   // (b) holder berkurang
      slPct: z.number().min(5).max(90).default(25),     // (c) paling dalam −25 %
      hardExitMenit: z.number().int().min(10).default(360),
    }).default({ naikMinPct: 20, volTurunPct: 60, volBerturut: 2, holderTurunPct: 2, slPct: 25, hardExitMenit: 360 }),
  }).default({
    aktif: true, chains: ["solana", "robinhood", "bsc", "base"], intervalDetik: 60, atensiJendelaJam: 6, minSumber: 2,
    umurMaksJam: 48, liqMinUsd: 15_000, holderNaikPct: 10, holderJendelaMenit: 30, supportMinSkor: 40, supportTolPct: 2,
    maksPosisiChain: 1, dedupJam: 6,
    exit: { naikMinPct: 20, volTurunPct: 60, volBerturut: 2, holderTurunPct: 2, slPct: 25, hardExitMenit: 360 },
  }),
  // VARIAN BD — alur MEMEBADI dikodekan APA ADANYA (18 Sep 2026). Ambang di bawah adalah ANGKA MEREKA yang
  // tersurat di docs/riset/memebadi-cara-kerja.md §2/§3/§6; yang tidak mereka sebut ditandai "angka kami" di
  // docs/riset/RANCANGAN-BD.md dan dibekukan sebagai BD-2 (keputusan/aturanVersi.ts). Mengubah salah satu angka
  // di sini = VERSI BARU (BD-3), bukan penyetelan ulang. BD tidak ada di pt.varianGerbang → paper saja.
  bd: z.object({
    aktif: z.boolean().default(true),
    intervalDetik: z.number().int().min(30).max(600).default(60),
    chains: z.array(z.string()).default(["solana"]),
    umurMaksJam: z.number().min(1).default(72),
    mcapMinUsd: z.number().min(0).default(40_000),
    mcapMaksUsd: z.number().min(0).default(500_000),
    liqHardUsd: z.number().min(0).default(10_000),      // kartu 15 Sep; versi 6 Sep $6k = lengan sensitivitas backtest
    liqSoftUsd: z.number().min(0).default(20_000),
    liqMcMinPct: z.number().min(0).default(3),
    top10WarnPct: z.number().min(0).default(30),        // WARN saja — tidak pernah menolak
    churnSwapPerHolderJam: z.number().min(0).default(5),
    churnVolMcKali: z.number().min(0).default(10),
    rugSkorMaks: z.number().min(0).max(100).default(60), // angka kami (padanan "rugcheck" mereka)
    xSebutMinAkun: z.number().int().min(1).default(3),
    xSebutJendelaJam: z.number().min(1).default(72),
    dipMinPct: z.number().min(0).max(100).default(50),
    dipMaksPct: z.number().min(0).max(100).default(80),
    vol1jHidupPct: z.number().min(0).max(100).default(25),   // angka kami
    pantulPct: z.number().min(0).default(3),
    jebolPct: z.number().min(0).default(3),
    konfirmasiBar: z.number().int().min(1).default(2),
    konfirmasiBarMenit: z.number().int().min(1).default(5),
    konfirmasiBaselineMenit: z.number().int().min(5).default(60),
    sentuhKadaluarsaJam: z.number().min(0.5).default(6),     // angka kami
    ttlDetik: z.number().int().min(10).default(120),
    isiMaksDiAtasPemicuPct: z.number().min(0).default(1),    // tiruan limit order "kejemput"
    supportMinSkor: z.number().min(0).max(100).default(40),
    supportTolPct: z.number().min(0).default(2),
    barJam: z.number().min(1).default(6),
    exit: z.object({
      tpKali: z.number().min(1).default(2),
      tpPorsi: z.number().min(0).max(1).default(0.75),
      moonbagTrailPct: z.number().min(1).max(100).default(40),   // angka kami
      clPct: z.number().min(1).max(95).default(50),
      clBacaan: z.number().int().min(1).default(2),
      churnExitVolMcKali: z.number().min(1).default(20),
      liqDitarikPct: z.number().min(1).max(100).default(50),     // angka kami
      horizonHari: z.number().min(1).default(7),
    }).default({ tpKali: 2, tpPorsi: 0.75, moonbagTrailPct: 40, clPct: 50, clBacaan: 2, churnExitVolMcKali: 20, liqDitarikPct: 50, horizonHari: 7 }),
    modalUsd: z.number().min(1).default(38),
    maksPosisiTerbuka: z.number().int().min(1).default(1),
    dedupJam: z.number().min(1).default(6),
    maksKandidatBaruPerTick: z.number().int().min(1).default(25),
    maksEvalPerTick: z.number().int().min(1).default(60),
    maksAktif: z.number().int().min(1).default(400),
    maksKartuPerJam: z.number().int().min(0).default(6),
  }).default({
    aktif: true, intervalDetik: 60, chains: ["solana"], umurMaksJam: 72, mcapMinUsd: 40_000, mcapMaksUsd: 500_000,
    liqHardUsd: 10_000, liqSoftUsd: 20_000, liqMcMinPct: 3, top10WarnPct: 30, churnSwapPerHolderJam: 5,
    churnVolMcKali: 10, rugSkorMaks: 60, xSebutMinAkun: 3, xSebutJendelaJam: 72, dipMinPct: 50, dipMaksPct: 80,
    vol1jHidupPct: 25, pantulPct: 3, jebolPct: 3, konfirmasiBar: 2, konfirmasiBarMenit: 5, konfirmasiBaselineMenit: 60,
    sentuhKadaluarsaJam: 6, ttlDetik: 120, isiMaksDiAtasPemicuPct: 1, supportMinSkor: 40, supportTolPct: 2, barJam: 6,
    exit: { tpKali: 2, tpPorsi: 0.75, moonbagTrailPct: 40, clPct: 50, clBacaan: 2, churnExitVolMcKali: 20, liqDitarikPct: 50, horizonHari: 7 },
    modalUsd: 38, maksPosisiTerbuka: 1, dedupJam: 6, maksKandidatBaruPerTick: 25, maksEvalPerTick: 60,
    maksAktif: 400, maksKartuPerJam: 6,
  }),
  // PENULIS RENCANA (PR-1, 19 Sep 2026) — bot meniru cara grup MEMEBADI sendiri: alpha dari sumber KITA →
  // forensik (gerbang cepat BD) → rencana level support + Fibonacci dalam satuan market cap → kartu.
  // PAPER & KARTU SAJA: tidak pernah membuka posisi, tidak ada di pt.varianGerbang.
  penulisRencana: z.object({
    aktif: z.boolean().default(true),
    intervalDetik: z.number().int().min(60).max(1800).default(300),
    chains: z.array(z.string()).default(["solana"]),
    jamSumber: z.number().min(1).max(72).default(24),      // jendela "muncul di sumber alpha kita"
    maksTokenPerTick: z.number().int().min(1).max(24).default(12),
    maksLacakPerTick: z.number().int().min(0).max(12).default(4),
    maksKartuPerJam: z.number().int().min(0).max(12).default(4),
    dedupJam: z.number().min(1).default(6),
    jedaGmgnMs: z.number().int().min(500).default(1500),   // jeda antar panggilan GMGN (sopan + hemat CPU)
    lilinJumlah: z.number().int().min(48).max(400).default(192),  // 192 × 15 m = 48 jam
    horizonLacakJam: z.number().min(6).max(168).default(48),
    minBar: z.number().int().min(16).max(200).default(32),
    // PR-2 (19 Sep 2026) — POOL MUDA: lilin 15 m < minBar → 5 m (≥ minBar5m) → 1 m (≥ minBar1m). Kasus COINCAT (pool 80 menit).
    minBar5m: z.number().int().min(12).max(200).default(24),
    minBar1m: z.number().int().min(12).max(400).default(30),
    rrMin: z.number().min(1).default(1.5),
    zonaLebarPct: z.number().min(1).max(20).default(5),
    tolFibPct: z.number().min(0.5).max(10).default(3),
  }).default({
    aktif: true, intervalDetik: 300, chains: ["solana"], jamSumber: 24, maksTokenPerTick: 12, maksLacakPerTick: 4,
    maksKartuPerJam: 4, dedupJam: 6, jedaGmgnMs: 1500, lilinJumlah: 192, horizonLacakJam: 48, minBar: 32,
    minBar5m: 24, minBar1m: 30, rrMin: 1.5, zonaLebarPct: 5, tolFibPct: 3,
  }),
  // PIPA TERPADU — FASE 1 (PIPA-1, 19 Sep 2026): lem & grup. ALPHA → T0 cek ringan → T1 forensik → T2 narasi → T3 struktur.
  // TANPA logika strategi baru, TANPA posisi. Angka di sini ikut dibekukan di keputusan/aturanVersi.ts (PIPA-1).
  pipa: z.object({
    aktif: z.boolean().default(true),
    // Pemilik 19 Sep: CORONG hanya Solana + Robinhood. Chain lain tetap DICATAT di pipa_alpha (chainsCatat) → status CHAIN_DITUNDA, tanpa kartu.
    chains: z.array(z.string()).default(["solana", "robinhood"]),
    chainsCatat: z.array(z.string()).default(["solana", "bsc", "robinhood"]),
    // UNKNOWN T0/T1 karena data gagal diambil → antre ulang (menit) lalu FINAL; kandidat lebih tua dari kedaluwarsaMenit → EXPIRED.
    retry: z.object({ jedaMenit: z.array(z.number().min(1)).max(5).default([5, 15, 45]), kedaluwarsaMenit: z.number().min(10).default(120) }).default({ jedaMenit: [5, 15, 45], kedaluwarsaMenit: 120 }),
    valuasiProksiMargin: z.number().min(1).default(2),             // FDV/proksi di [batas, batas×margin) → jalur UNKNOWN berlabel
    scanTidakMemblokir: z.boolean().default(true),                 // T0 hanya memakai scan yang SUDAH ada; permintaan scan baru untuk token LOLOS T0, ditempel belakangan
    maksBatch: z.number().int().min(1).max(4).default(4),          // token per tahap per tick (server 1 core)
    dedupJam: z.number().min(1).default(6),
    klaimBasiMenit: z.number().min(2).default(10),                 // klaim *_JALAN lebih tua dari ini dilepas kembali
    scanBatasAntreMs: z.number().int().min(1000).default(20_000),
    pakaiGerbangDistribusi: z.boolean().default(true),             // T1 memanggil rakitFakta HEMAT + gerbangDistribusi
    newPairJam: z.number().min(0).default(6),                      // USANG sejak 19 Sep (jalur NEW_PAIR kini dari MC); dipertahankan demi config & PIPA-1 beku
    newPairMcUsd: z.number().min(0).default(40_000),               // jalur NEW_PAIR (jurus Ponyin) = MC < $40k — keputusan pemilik 19 Sep
    dayPhaseHari: z.number().min(1).default(3),
    maksKartuPerJam: z.number().int().min(0).max(30).default(6),   // per topik
    // DEEP ANALYSIS (PIPA-DEEP-1, 19 Sep 2026): forensik dalam dihitung sendiri untuk token Solana lolos gerbang cepat T1.
    deep: z.object({
      aktif: z.boolean().default(true),
      maksTokenPerJam: z.number().int().min(0).default(15),   // PIPA-2: 6 → 15 (deep kini hanya untuk token ber-plan; 3–6 panggilan GMGN/token)
      /** T3D: batas tunggu kuota deep sebelum maju bertanda "deep: ❔ kuota". */
      tungguKuotaMenit: z.number().min(0).default(30),
      maksPanggilanPerToken: z.number().int().min(1).max(25).default(25),
      cacheMenit: z.number().min(1).default(30),
      batasDetik: z.number().min(5).max(45).default(45),
      jedaGmgnMs: z.number().int().min(1500).default(1500),
      maksCadanganUmur: z.number().int().min(0).max(12).default(6),   // cadangan RPC umur wallet bila GMGN tak memberi
    }).default({ aktif: true, maksTokenPerJam: 15, tungguKuotaMenit: 30, maksPanggilanPerToken: 25, cacheMenit: 30, batasDetik: 45, jedaGmgnMs: 1500, maksCadanganUmur: 6 }),
    // BANDING MEMEBADI (19 Sep 2026, perintah pemilik): tiap CA baru di grup mereka diuji di cek standar + gerbang + deep KITA lalu
    // disandingkan. BUKAN bagian corong: tidak membuat antre paper, tidak menyentuh pipa_token. Kuota deep TERPISAH & kecil.
    banding: z.object({
      aktif: z.boolean().default(true),
      dedupJam: z.number().min(1).default(6),
      maksPerJam: z.number().int().min(0).max(30).default(10),
      maksDeepPerJam: z.number().int().min(0).max(15).default(4),
      maksKartuPerJam: z.number().int().min(0).max(30).default(6),
      maksPerTick: z.number().int().min(1).max(3).default(2),
      antreKedaluwarsaMenit: z.number().min(5).default(30),      // lewat ini hasil cek kita bukan lagi "as-of pesan mereka"
      klaimBasiMenit: z.number().min(2).default(10),
      /** pengirim (sudah disamarkan) → peran. Pemilik grup diambil dari badiPlan.pemilikGrup. */
      peran: z.record(z.string(), z.string()).default({ memebadi_bot: "TEMON", "anggota#72dfd2": "TEMON", badidogbot: "BADIDOG" }),
      kanal: z.array(z.string()).default(["CA grade A", "CA DARI MEMBER", "TOKEN HOT DI X", "BADI ALPHA"]),
      kanalBotSaja: z.array(z.string()).default(["General"]),   // hanya bila pengirim bot / pemilik grup
    }).default({ aktif: true, dedupJam: 6, maksPerJam: 10, maksDeepPerJam: 4, maksKartuPerJam: 6, maksPerTick: 2, antreKedaluwarsaMenit: 30, klaimBasiMenit: 10, peran: { memebadi_bot: "TEMON", "anggota#72dfd2": "TEMON", badidogbot: "BADIDOG" }, kanal: ["CA grade A", "CA DARI MEMBER", "TOKEN HOT DI X", "BADI ALPHA"], kanalBotSaja: ["General"] }),
    // RUNNER DETECTION (T4, PIPA-RD-2 — RD-1 beku, 19 Sep 2026): 8 cek mikro + skor entry per chain. Bobot = dokumen pemilik (titik awal walk-forward).
    rd: z.object({
      aktif: z.boolean().default(true),
      intervalMenit: z.number().min(1).default(5),                 // evaluasi ulang tiap 5 menit
      jendelaJam: z.number().min(0.5).max(24).default(6),          // token dipantau ≤ 6 jam sejak PLAN
      maksToken: z.number().int().min(1).max(8).default(8),        // ≤ 8 token dipantau sekaligus (server 1 core)
      maksPanggilanPerToken: z.number().int().min(1).max(15).default(15),
      maksKartuPerJam: z.number().int().min(0).max(30).default(6),
      kartuUlangDeltaSkor: z.number().min(1).default(8),           // kirim ulang hanya bila aksi berubah / skor berubah ≥ ini
      batasDetikPerToken: z.number().min(5).max(60).default(25),
      bobot: z.record(z.string(), z.record(z.string(), z.number())),
    }).default({
      aktif: true, intervalMenit: 5, jendelaJam: 6, maksToken: 8, maksPanggilanPerToken: 15, maksKartuPerJam: 6, kartuUlangDeltaSkor: 8, batasDetikPerToken: 25,
      bobot: {
        solana: { liquidity: 15, buySellFlow: 20, walletQuality: 20, holderDistribution: 15, volumeAcceleration: 10, structure: 10, marketMemory: 10 },
        bsc: { liquidityRegime: 25, holderRotation: 20, buySellFlow: 15, volumeExpansion: 15, walletQuality: 10, structure: 10, memory: 5 },
        // PIPA-RD-2 (19 Sep malam): + structure (#2 reclaim, #4 reakumulasi) — cek ★5 harus menentukan; titik awal.
        robinhood: { liquidityMigration: 15, routeConcentration: 10, walletCohorts: 15, volumeTvlEfficiency: 20, newWalletBehavior: 15, structure: 25 },
      },
    }),
    // ARUS-2 (20 Sep 2026): akumulator trade pool Gecko sejak token LOLOS T1 (pipa/arusAkumulasi.ts). Hanya KETERSEDIAAN data.
    // Anggaran: ≤ maksToken aktif, ≤ maksPanggilanPerTick per tick 60 dtk, dan tetap di bawah rem modul 8 req/mnt (dipakai bersama T4/RS).
    arus: z.object({
      aktif: z.boolean().default(true),
      chains: z.array(z.string()).default(["solana", "bsc", "base"]),   // robinhood/arc punya arus on-chain sendiri (rh_swap/arc_swap)
      maksToken: z.number().int().min(1).max(12).default(12),
      maksPanggilanPerTick: z.number().int().min(1).max(6).default(4),
      segarMenit: z.number().min(1).max(10).default(4),                 // pool sepi / batas atas jeda
      segarMinDetik: z.number().min(30).max(300).default(60),           // pool ramai: jeda = ½ rentang 300 trade, tidak lebih rapat dari ini
      siapJam: z.number().min(1).max(72).default(24),                   // token SIAP masih diakumulasi selama ini
      snapshotPanas: z.boolean().default(true),                         // token pipa aktif ikut snapshot per menit `refresh-panas` (deret harga+likuiditas)
    }).default({ aktif: true, chains: ["solana", "bsc", "base"], maksToken: 12, maksPanggilanPerTick: 4, segarMenit: 4, segarMinDetik: 60, siapJam: 24, snapshotPanas: true }),
    // RUNNER STATE (pasca-entry, PIPA-RS-1, 19 Sep 2026): PA paper = aturan diterapkan; BP live & manual = KARTU SARAN saja.
    rs: z.object({
      aktif: z.boolean().default(true),
      terapkanPa: z.boolean().default(true),                       // false = PA kembali ke exit sementara TP1/SL
      maksPosisi: z.number().int().min(1).max(6).default(6),
      intervalEvalMenit: z.number().min(1).default(5),             // evaluasi state penuh; harga/TSL/TP diperiksa tiap tick 60 dtk
      maksPanggilanPerPosisi: z.number().int().min(1).max(15).default(8),
      kartuDeltaSkor: z.number().min(1).default(8),
      tslBufferPct: z.number().min(0).max(20).default(2.5),
      tahanMaksJam: z.number().min(1).default(72),
    }).default({ aktif: true, terapkanPa: true, maksPosisi: 6, intervalEvalMenit: 5, maksPanggilanPerPosisi: 8, kartuDeltaSkor: 8, tslBufferPct: 2.5, tahanMaksJam: 72 }),
    // PAPER PA: SIAP → antre limit tiruan di zona rencana T3. TIDAK PERNAH live (PA tidak boleh ada di gmgnTrade.varian*).
    pa: z.object({
      aktif: z.boolean().default(true),
      modalUsd: z.number().min(1).default(20),
      antreKedaluwarsaJam: z.number().min(1).default(24),
      tahanMaksJam: z.number().min(1).default(72),
      biayaPct: z.number().min(0).default(2),                      // biaya pulang-pergi paper (persen modal)
    }).default({ aktif: true, modalUsd: 20, antreKedaluwarsaJam: 24, tahanMaksJam: 72, biayaPct: 2 }),
    alpha: z.object({
      intervalDetik: z.number().int().min(60).default(300),
      jendelaJam: z.number().min(1).max(72).default(24),
      minKeluarga: z.number().int().min(1).default(2),
      hijauMinUsd: z.number().min(0).default(450),
      konfluensiMinCaller: z.number().int().min(2).default(3),
      handleKuat: z.array(z.string()).default(["jewawut"]),        // + kol_roster.status = 'valid'
      kanalGradeA: z.array(z.string()).default(["CA grade A"]),
      maksAntreBaruPerPutaran: z.number().int().min(1).default(12),
    }).default({
      intervalDetik: 300, jendelaJam: 24, minKeluarga: 2, hijauMinUsd: 450, konfluensiMinCaller: 3,
      handleKuat: ["jewawut"], kanalGradeA: ["CA grade A"], maksAntreBaruPerPutaran: 12,
    }),
  }).default({
    aktif: true, chains: ["solana", "robinhood"], chainsCatat: ["solana", "bsc", "robinhood"], retry: { jedaMenit: [5, 15, 45], kedaluwarsaMenit: 120 }, valuasiProksiMargin: 2, scanTidakMemblokir: true, maksBatch: 4, dedupJam: 6, klaimBasiMenit: 10,
    scanBatasAntreMs: 20_000, pakaiGerbangDistribusi: true, newPairJam: 6, newPairMcUsd: 40_000, dayPhaseHari: 3, maksKartuPerJam: 6,
    deep: { aktif: true, maksTokenPerJam: 15, tungguKuotaMenit: 30, maksPanggilanPerToken: 25, cacheMenit: 30, batasDetik: 45, jedaGmgnMs: 1500, maksCadanganUmur: 6 },
    banding: { aktif: true, dedupJam: 6, maksPerJam: 10, maksDeepPerJam: 4, maksKartuPerJam: 6, maksPerTick: 2, antreKedaluwarsaMenit: 30, klaimBasiMenit: 10, peran: { memebadi_bot: "TEMON", "anggota#72dfd2": "TEMON", badidogbot: "BADIDOG" }, kanal: ["CA grade A", "CA DARI MEMBER", "TOKEN HOT DI X", "BADI ALPHA"], kanalBotSaja: ["General"] },
    rd: {
      aktif: true, intervalMenit: 5, jendelaJam: 6, maksToken: 8, maksPanggilanPerToken: 15, maksKartuPerJam: 6, kartuUlangDeltaSkor: 8, batasDetikPerToken: 25,
      bobot: {
        solana: { liquidity: 15, buySellFlow: 20, walletQuality: 20, holderDistribution: 15, volumeAcceleration: 10, structure: 10, marketMemory: 10 },
        bsc: { liquidityRegime: 25, holderRotation: 20, buySellFlow: 15, volumeExpansion: 15, walletQuality: 10, structure: 10, memory: 5 },
        robinhood: { liquidityMigration: 15, routeConcentration: 10, walletCohorts: 15, volumeTvlEfficiency: 20, newWalletBehavior: 15, structure: 25 },
      },
    },
    arus: { aktif: true, chains: ["solana", "bsc", "base"], maksToken: 12, maksPanggilanPerTick: 4, segarMenit: 4, segarMinDetik: 60, siapJam: 24, snapshotPanas: true },
    rs: { aktif: true, terapkanPa: true, maksPosisi: 6, intervalEvalMenit: 5, maksPanggilanPerPosisi: 8, kartuDeltaSkor: 8, tslBufferPct: 2.5, tahanMaksJam: 72 },
    pa: { aktif: true, modalUsd: 20, antreKedaluwarsaJam: 24, tahanMaksJam: 72, biayaPct: 2 },
    alpha: {
      intervalDetik: 300, jendelaJam: 24, minKeluarga: 2, hijauMinUsd: 450, konfluensiMinCaller: 3,
      handleKuat: ["jewawut"], kanalGradeA: ["CA grade A"], maksAntreBaruPerPutaran: 12,
    },
  }),
  // POSISI PAPER ARC dari sinyal on-chain (Tahap B, 16 Sep 2026): RA = radar runner, AW = wallet terpantau beli; exit = uji.arcF4a
  arcPaper: z.object({
    aktif: z.boolean().default(true),
    maksPosisiPerVarian: z.number().int().min(1).default(6),
    raUmurMaksJam: z.number().min(0).default(3),          // runner hanya bila pool muda
    raNaik15MaksPct: z.number().default(400),             // sudah > 5× dalam 15 mnt = terlambat
    raMinVol15Usd: z.number().min(0).default(8000),
    raMcMaksUsd: z.number().min(0).default(2_000_000),
    awMinBeliUsd: z.number().min(0).default(300),
    awUmurMaksJam: z.number().min(0).default(24),
    awMcMaksUsd: z.number().min(0).default(1_000_000),
    feeMaksPct: z.number().min(0).default(3),          // fee LP pool per swap; Arc punya pool 5–92 %
    wajibFeeDiketahui: z.boolean().default(true),
  }).default({ aktif: true, maksPosisiPerVarian: 6, raUmurMaksJam: 3, raNaik15MaksPct: 400, raMinVol15Usd: 8000, raMcMaksUsd: 2_000_000, awMinBeliUsd: 300, awUmurMaksJam: 24, awMcMaksUsd: 1_000_000, feeMaksPct: 3, wajibFeeDiketahui: true }),
  // KAWAL POSISI MANUAL PEMILIK (17 Sep 2026): pemilik entry sendiri, bot hanya mengawasi & mengirim kartu keluar.
  // Tidak pernah mengeksekusi apa pun. Posisi diisi manual di sini (satu baris per entry manual yang dikawal).
  kawalManual: z.object({
    aktif: z.boolean().default(false),
    intervalDetik: z.number().int().min(15).max(300).default(30),
    scanMenit: z.number().min(1).max(60).default(5),        // jarak minimal pemindaian transfer RPC (hemat CPU)
    arusMenit: z.number().min(5).max(240).default(30),      // jarak kartu arus pada 6 jam pertama
    arusJamCepat: z.number().min(0).max(48).default(6),
    arusMenitLambat: z.number().min(10).max(720).default(120),
    desimalToken: z.number().int().min(0).max(36).default(18),
    posisi: z.array(z.object({
      ca: z.string(),
      chain: z.string().default("arc"),
      pool: z.string(),
      hargaMasuk: z.number().min(0).default(0),             // 0 = diisi dari harga pool saat pengawalan dimulai
      zonaLo: z.number().min(0),
      zonaHi: z.number().min(0),
      symbol: z.string().nullable().default(null),
      posisiId: z.number().nullable().default(null),        // id posisi paper cermin (varian MANUAL)
    })).default([]),
  }).default({ aktif: false, intervalDetik: 30, scanMenit: 5, arusMenit: 30, arusJamCepat: 6, arusMenitLambat: 120, desimalToken: 18, posisi: [] }),
  // KOLEKTOR SWAP ARC (18 Sep 2026, tindak lanjut Riset N): jalur harga PER SWAP + event ModifyLiquidity disimpan
  // terus-menerus ke arc_swap/arc_pool_liq supaya riset "kelahiran pool" bisa diulang di ≥ 72 jam data (syarat uji
  // dua paruh waktu & "satu hari ≤ 60 % untung"). Beban: 4 permintaan RPC per tick (±0,07/dtk pada 60 dtk).
  arcSwap: z.object({
    aktif: z.boolean().default(true),
    intervalDetik: z.number().int().min(15).max(600).default(60),
    jedaRpcMs: z.number().int().min(100).max(5000).default(400),
    maksBlokPerTick: z.number().int().min(120).max(20_000).default(2400),
    simpanJam: z.number().min(24).max(336).default(120), // ≥ 72 jam + cadangan agar riset ulang selalu punya 3 hari
    // keccak(eth_getCode) token baru: separuh kunci peluncur. 4 panggilan/tick 60 dtk ≈ 0,07 req/dtk.
    maksKodePerTick: z.number().int().min(0).max(20).default(4),
    // PEMILIK LP = tx.from ModifyLiquidity (separuh kunci peluncur yang satunya, docs/riset/atribusi-peluncur-arc.md).
    // 1 × eth_getTransactionByHash per pool, sekali seumur hidup. 6/tick 60 dtk ≈ 0,1 req/dtk.
    maksLpOwnerPerTick: z.number().int().min(0).max(30).default(6),
    // PENDANA = pengirim dana native pertama ke pemilik LP. MATI secara baku: ±19 permintaan RPC per dompet, dan
    // pengukuran menunjukkan tidak ada dompet induk (11 dompet segar → 28 pendana berbeda, 4 yang berulang semuanya
    // hot wallet nonce 1.277–1.512). Nyalakan hanya bila ada dugaan konkret; 1/tick 60 dtk ≈ 0,3 req/dtk.
    maksPendanaPerTick: z.number().int().min(0).max(5).default(0),
  }).default({ aktif: true, intervalDetik: 60, jedaRpcMs: 400, maksBlokPerTick: 2400, simpanJam: 120, maksKodePerTick: 4, maksLpOwnerPerTick: 6, maksPendanaPerTick: 0 }),
  // KOLEKTOR SWAP SELURUH-CHAIN ROBINHOOD (17 Sep 2026, riset ST/STAMPEDE, src2/collectors/rhSwap.ts).
  // PENGUMPUL MURNI: tidak ada kartu, tidak ada posisi. 2 permintaan/tick (blockNumber + getLogs gabungan
  // Swap V4 + Transfer) → 1 req/dtk pada intervalDetik default 2. RPC publik Robinhood menghukum BURST, bukan
  // laju (0,5 req/dtk berkelanjutan = 0 × 429) — jangan turunkan intervalDetik di bawah minimum di sini.
  rhSwap: z.object({
    aktif: z.boolean().default(true),
    intervalDetik: z.number().int().min(2).max(60).default(2),
  }).default({ aktif: true, intervalDetik: 2 }),
  // KAWANAN 7 HARI (17 Sep 2026, jalur utama Astra §A, src2/belajar/kawanan.ts, pra-registrasi
  // docs/riset/RANCANGAN-KAWANAN7.md). Job 30 dtk menghitung TIGA LENGAN (BUY / ROT-node / ROT-edge) dari
  // `rh_swap` + lengan ke-4 BUY+SUP (entry teknikal di zona support), mencatat SETIAP peluang & alasan gagal
  // ke `kawanan_peluang`, lalu membuka posisi PAPER varian KW* dengan exit X1/X2 yang DIBEKUKAN sebelum hasil
  // dilihat. KW* TIDAK ada di pt.varianGerbang. Semua ambang di sini TITIK AWAL EKSPLORASI, bukan optimum.
  kawanan: z.object({
    aktif: z.boolean().default(true),
    intervalDetik: z.number().int().min(10).max(300).default(30),
    n: z.number().int().min(2).max(50).default(5),           // N wallet per lengan
    jendelaMenit: z.number().min(1).max(60).default(8),      // dihitung MUNDUR dari sekarang
    rotasiMenit: z.number().min(1).max(60).default(10),      // jual A → beli B maksimal selang ini
    umurMaksJam: z.number().min(1).max(168).default(24),
    momentumMenit: z.number().min(1).max(60).default(15),
    antiPumpPct: z.number().min(0).default(30),              // sudah naik lebih dari ini dalam momentumMenit → gagal
    lengan: z.array(z.string()).default(["BUY", "ROT-node", "ROT-edge", "BUY+SUP"]),
    // LENGAN KE-4 "BUY+SUP" (permintaan pemilik: "gabungkan dengan teknikal untuk ambil posisi").
    // Sinyal BUY memilih TOKEN; entry hanya saat harga menyentuh zona support VALID (≥ 2 komponen independen,
    // src2/keputusan/support.ts) dengan konfirmasi 2 bacaan tanpa low baru. TTL 30 menit sejak sinyal — bukan
    // 120 detik. TTL habis tanpa zona valid = `tanpa_support`, DICATAT sebagai denominator dan dibandingkan
    // BERPASANGAN dengan BUY polos pada token yang sama.
    sup: z.object({
      ttlMenit: z.number().min(1).max(240).default(30),
      konfirmasiBacaan: z.number().int().min(1).max(5).default(2),
      minSkor: z.number().min(0).max(100).default(40),
      tolPct: z.number().min(0).default(2),           // toleransi "menyentuh" zona (%)
      lowBaruTolPct: z.number().min(0).default(1),    // turun lebih dari ini di bawah low bacaan = low BARU
      barJam: z.number().min(0.5).max(24).default(3), // panjang jalur harga 1 menit untuk deteksi struktur
    }).default({ ttlMenit: 30, konfirmasiBacaan: 2, minSkor: 40, tolPct: 2, lowBaruTolPct: 1, barJam: 3 }),
    ukuranUsd: z.number().min(1).default(8),
    saldoVirtualUsd: z.number().min(1).default(40),           // satu rekening virtual per kebijakan exit
    maksPosisi: z.number().int().min(1).default(4),           // per kode varian (lengan × exit)
    jedaUlangMenit: z.number().min(1).default(60),            // satu peluang per token per lengan per jeda ini
    maksKartuPerJam: z.number().int().min(0).default(6),
    feedBasiDetik: z.number().int().min(10).default(120),     // rh_swap lebih tua dari ini → tick dilewati
    walletSibukMinSwapJam: z.number().int().min(10).default(200), // ≥ ini swap/jam = MM/bot, keluar dari hitungan
    x1: z.object({
      tpPct: z.number().default(40), porsiTp1: z.number().min(0).max(1).default(0.5),
      trailingPct: z.number().nullable().default(25), slPct: z.number().default(25),
      timeStopMenit: z.number().int().default(60),
    }).default({ tpPct: 40, porsiTp1: 0.5, trailingPct: 25, slPct: 25, timeStopMenit: 60 }),
    x2: z.object({
      aktif: z.boolean().default(true), tpPct: z.number().default(100),
      porsiTp1: z.number().min(0).max(1).default(1), slPct: z.number().default(25),
      timeStopMenit: z.number().int().default(30),
    }).default({ aktif: true, tpPct: 100, porsiTp1: 1, slPct: 25, timeStopMenit: 30 }),
    // ⚠️ zod di repo ini TIDAK mem-parse ulang nilai `.default()` — setiap field WAJIB ditulis lengkap di sini,
    // kalau tidak `getConfig().kawanan` mengembalikan objek kosong dan job berjalan tanpa ambang.
  }).default({
    aktif: true, intervalDetik: 30, n: 5, jendelaMenit: 8, rotasiMenit: 10, umurMaksJam: 24, momentumMenit: 15,
    antiPumpPct: 30, lengan: ["BUY", "ROT-node", "ROT-edge", "BUY+SUP"],
    sup: { ttlMenit: 30, konfirmasiBacaan: 2, minSkor: 40, tolPct: 2, lowBaruTolPct: 1, barJam: 3 },
    ukuranUsd: 8, saldoVirtualUsd: 40, maksPosisi: 4, jedaUlangMenit: 60, maksKartuPerJam: 6,
    feedBasiDetik: 120, walletSibukMinSwapJam: 200,
    x1: { tpPct: 40, porsiTp1: 0.5, trailingPct: 25, slPct: 25, timeStopMenit: 60 },
    x2: { aktif: true, tpPct: 100, porsiTp1: 1, slPct: 25, timeStopMenit: 30 },
  }),
  // PENGENALAN PELUNCUR ARC (17 Sep 2026, atribusi diperbaiki di docs/riset/atribusi-peluncur-arc.md).
  // Job 5 menit meringkas arc_pool_liq + arc_swap per (PEMILIK LP + hash bytecode token) → arc_peluncur, dibaca
  // lewat /arc peluncur. Tanpa RPC sama sekali (murni SQL lokal).
  //
  // KUNCI PELUNCUR BUKAN position manager. 0x6049c9a0… yang sebelumnya dipakai sebagai "satu peluncur" ternyata
  // PositionManager v4 RESMI Arc (name() = "Uniswap v4 Positions NFT", poolManager() = 0x8366a39c…), yaitu
  // infrastruktur bersama yang dilewati 97,3 % pool chain. Kunci yang benar = tx.from ModifyLiquidity.
  arcPeluncur: z.object({
    aktif: z.boolean().default(true),
    // 17 Sep 2026 (post-mortem NALA): 10 → 5 menit. Kartu Arc muncul untuk pool berumur < 40 menit, jadi ringkasan
    // yang basi 10 menit berarti pool yang baru lahir belum punya baris peluncur saat kartunya dinilai.
    intervalMenit: z.number().min(1).max(120).default(5),
    rugJendelaMenit: z.number().min(1).default(60),     // penarikan dihitung dalam 60 menit pertama pool
    rugTarikPct: z.number().min(1).max(100).default(80), // ≥ 80 % setoran ditarik = rug
    bertahanJam: z.number().min(1).default(6),
    bertahanVolUsd: z.number().min(0).default(1000),
    // GERBANG PELUNCUR (17 Sep 2026, post-mortem docs/riset/postmortem-nala.md). NALA lolos SEMUA saringan anti-rug
    // arcMikro (fee 0,30 %, ada jual sukses, holder puncak wajar, deployer dompet segar) karena semua saringan itu
    // menilai TOKEN; yang busuk adalah PELUNCURNYA. Kartu Arc kini menolak pool dari peluncur hitam.
    gerbangAktif: z.boolean().default(true),
    // Kunci peluncur yang selalu hitam, berapa pun datanya. TIGA bentuk diterima (lihat OpsiGerbang):
    //   "0xabc…"         pemilik LP / pendana induk · "0xabc…|0xkode…" kunci penuh · "*|0xkode…" template bytecode.
    // KOSONG secara baku. Isi sebelumnya ["0x6049c9a0…"] DIBUANG: itu PositionManager v4 resmi Arc, bukan pelaku —
    // memblokirnya menolak 97,3 % pool chain (97.843/100.519 dalam 24 jam) padahal rug-rate chain hanya 2,0 %.
    // Alamat di arcPeluncur.INFRA_ARC diabaikan di sini walau seseorang menuliskannya lagi.
    hitam: z.array(z.string()).default([]),
    hitamMinPool: z.number().int().min(1).default(10),  // "≥ 10 pool matang" sebelum rug-rate boleh memvonis hitam
    hitamRugPct: z.number().min(1).max(100).default(50),
    abuRugPct: z.number().min(0).max(100).default(20),  // 20–50 % = abu; < 20 % atas ≥ 10 pool = putih
    // Penyebut minimum sebuah TEMPLATE (hash bytecode token, bukan identitas) sebelum ia boleh memvonis hitam
    // sendirian. Jauh lebih besar dari hitamMinPool karena satu template dipakai banyak orang berbeda: sampel
    // 24 jam menunjukkan template 0x3684b7d8… 51 pool rug 0 %, sedangkan template sel audit 0xb37bb4c9… rug 93 %.
    templateMinPool: z.number().int().min(1).default(30),
    // Wallet yang ≥ sekian persen pembeliannya di pool peluncur hitam bukan "kelas A/B" melainkan pembeli skrip
    // peluncur (NALA: wallet A/B 0x00d78daf… adalah pembeli pertama skrip, bukan trader).
    walletHitamPct: z.number().min(0).max(100).default(50),
  }).default({
    aktif: true, intervalMenit: 5, rugJendelaMenit: 60, rugTarikPct: 80, bertahanJam: 6, bertahanVolUsd: 1000,
    gerbangAktif: true, hitam: [], hitamMinPool: 10, hitamRugPct: 50,
    abuRugPct: 20, templateMinPool: 30, walletHitamPct: 50,
  }),
  // VARIAN AS — ARC SNIPER (18 Sep 2026). PAPER/BAYANGAN SAJA: sengaja TIDAK dimasukkan ke pt.varianGerbang dan
  // gmgnTrade.varianChain.arc tidak disentuh. Pemicu = satu-satunya sel SAH positif Riset N §3b: pool V4/USDC baru,
  // ModifyLiquidity pertama DUA SISI dengan USDC nyata $5–20k, fee ≤ 1 %, tanpa hook, belum ada satu swap pun.
  // Exit DIBEKUKAN pada baris "+10 dtk" riset (SL −40 / TP +200 jual 100 % / hard exit 5 mnt) — bukan exit terbaik
  // in-sample sel itu; semua exit lain diuji ulang offline dari arc_swap (bt-arc-lahir --dariDb).
  as: z.object({
    // 17 Sep 2026 DIMATIKAN atas hasil audit docs/riset/audit-arc-30.md: "sel sniper" ternyata artefak satu
    // launchpad yang menarik likuiditasnya kembali (93 % rug, median +259 dtk). Kolektor arc-swap tetap hidup;
    // yang berhenti hanya pemicu & kartu "ARC SNIPER". Jangan dinyalakan lagi tanpa bukti baru.
    aktif: z.boolean().default(false),
    usdcMinUsd: z.number().min(0).default(5000),
    usdcMaksUsd: z.number().min(0).default(20_000),
    feeMaksPct: z.number().min(0).default(1),          // fee > 1 % beracun di riset: menang 1 %, −$7,2/posisi
    maksJedaDetik: z.number().min(1).default(120),     // latensi deteksi lebih besar → 'tanpa_quote', dicatat & dilewati
    hookPutih: z.array(z.string()).default([]),        // daftar putih hook launchpad, kosong = hanya pool tanpa hook
    modalUsd: z.array(z.number().min(1)).default([8, 40]),
    tpPct: z.number().min(5).default(200),
    slPct: z.number().min(5).max(95).default(40),
    timeStopMenit: z.number().min(1).default(5),
    keluarJualLikPct: z.number().min(1).max(100).default(20),
    maksPosisi: z.number().int().min(1).default(3),    // pool serentak (dikalikan jumlah modal)
    maksPerJam: z.number().int().min(1).default(10),
  }).default({
    aktif: false, usdcMinUsd: 5000, usdcMaksUsd: 20_000, feeMaksPct: 1, maksJedaDetik: 120, hookPutih: [],
    modalUsd: [8, 40], tpPct: 200, slPct: 40, timeStopMenit: 5, keluarJualLikPct: 20, maksPosisi: 3, maksPerJam: 10,
  }),
  // ARC MIKRO (17 Sep 2026, user: "aku perlu signal chain arc yang di bawah 8k yang masih baru dan tidak rug,
  // dan ada wallet kualitas A atau B di dalamnya, usia masih di bawah 40 menit — kirim ke signal").
  // Kartu saja (paper/live tidak disentuh): pool V4 muda dari radar → saring MC/umur/likuiditas → anti-rug yang
  // benar-benar terukur on-chain (fee pool, ada jual sukses = bukan honeypot, holder puncak, deployer serial) →
  // pembeli di-resolve ke wallet dan dicocokkan dengan kelas A/B (arcKelasWallet.ts).
  // Pagu RPC: maksPoolPerTick × (1 getLogs swap + 1 getLogs transfer + 1 tx deployer + maksTxResolve tx) per tick;
  // default 3 × ≤11 per 45 dtk ≈ 0,7 panggilan/detik — di bawah batas "±1 req/dtk" untuk RPC Arc publik.
  arcMikro: z.object({
    aktif: z.boolean().default(true),
    intervalDetik: z.number().int().min(15).max(600).default(45),
    mcapMaksUsd: z.number().min(0).default(8000),
    umurMaksMenit: z.number().min(1).default(40),
    liqMinUsd: z.number().min(0).default(300),
    feeMaksPct: z.number().min(0).default(3),
    wajibFeeDiketahui: z.boolean().default(true),
    minJualTeramati: z.number().int().min(0).default(1),   // 0 jual sukses = indikasi honeypot
    topHolderMaksPct: z.number().min(0).max(100).default(30),
    deployerMaksTokenPer7Hari: z.number().int().min(1).default(3),
    maksKartuPerToken: z.number().int().min(1).default(2),
    maksKartuPerJam: z.number().int().min(1).default(12),
    // pagu RPC & pemilihan kandidat
    jedaRpcMs: z.number().int().min(100).max(5000).default(700),
    maksPoolPerTick: z.number().int().min(1).max(10).default(3),
    maksTxResolve: z.number().int().min(1).max(50).default(8),
    rescanMenit: z.number().min(1).default(6),             // pool yang sama dipindai ulang paling cepat sekian menit
    minBeliTeramati: z.number().int().min(0).default(3),   // pool sepi tidak layak menghabiskan kuota RPC
    minVolUsd: z.number().min(0).default(250),
    // kelas wallet (kalibrasi DB produksi 17 Sep 2026: A lewat PnL 10 wallet, B lewat PnL 1, B pembeli-awal-runner 83)
    kelasHari: z.number().min(1).max(30).default(7),
    kelasA: z.object({
      netMinUsd: z.number().min(0).default(500),
      minTokenMenang: z.number().int().min(1).default(2),
    }).default({ netMinUsd: 500, minTokenMenang: 2 }),
    kelasB: z.object({
      minTokenMenang: z.number().int().min(1).default(2),
      runnerKaliMin: z.number().min(1.5).default(3),
      runnerKaliMaks: z.number().min(2).default(500),      // di atas ini harga pool rusak, bukan runner
      runnerMinVolUsd: z.number().min(0).default(2000),
      runnerMenitAwal: z.number().min(1).default(10),
      jendelaMaksBlok: z.number().int().min(100).default(2000),
    }).default({ minTokenMenang: 2, runnerKaliMin: 3, runnerKaliMaks: 500, runnerMinVolUsd: 2000, runnerMenitAwal: 10, jendelaMaksBlok: 2000 }),
  }).default({
    aktif: true, intervalDetik: 45, mcapMaksUsd: 8000, umurMaksMenit: 40, liqMinUsd: 300, feeMaksPct: 3,
    wajibFeeDiketahui: true, minJualTeramati: 1, topHolderMaksPct: 30, deployerMaksTokenPer7Hari: 3,
    maksKartuPerToken: 2, maksKartuPerJam: 12, jedaRpcMs: 700, maksPoolPerTick: 3, maksTxResolve: 8,
    rescanMenit: 6, minBeliTeramati: 3, minVolUsd: 250, kelasHari: 7,
    kelasA: { netMinUsd: 500, minTokenMenang: 2 },
    kelasB: { minTokenMenang: 2, runnerKaliMin: 3, runnerKaliMaks: 500, runnerMinVolUsd: 2000, runnerMenitAwal: 10, jendelaMaksBlok: 2000 },
  }),
  // DENYUT PASAR ARC: ringkasan pasar tiap jam + kartu token baru yang ramai (pengganti alert copyfomo yang belum meliput Arc)
  arcPasar: z.object({
    aktif: z.boolean().default(true),
    minVol1hUsd: z.number().min(0).default(10_000),
    minBeli1h: z.number().int().min(0).default(12),
    umurMaksJam: z.number().min(0).default(24),
    kartuTiapJam: z.boolean().default(true),
  }).default({ aktif: true, minVol1hUsd: 10_000, minBeli1h: 12, umurMaksJam: 24, kartuTiapJam: true }),
  // SEMESTA "TRENDING BERSIH" (17 Sep 2026, riset J / kritik direktur): rekam daftar halaman-depan DexScreener +
  // trending GeckoTerminal tiap 15 menit ke tabel `dex_trending`, lengkap dengan angka PADA saat itu, supaya
  // beberapa hari lagi ada semesta historis tanpa look-ahead untuk backtest. Murni pengumpul — tidak membuka posisi.
  // Hemat kuota: ± 17 req/tick; GMGN hanya untuk token BARU, maks `maksSecurityPerTick` panggilan per tick.
  dexTrending: z.object({
    aktif: z.boolean().default(true),
    intervalMenit: z.number().int().min(5).default(15),
    chains: z.array(z.string()).default(["solana", "robinhood", "bsc", "base", "arc"]),
    maksSecurityPerTick: z.number().int().min(0).max(100).default(20),
    cobaLagiJam: z.number().min(1).default(24),   // token yang keamanannya gagal/kosong tidak diminta lagi sebelum ini
    simpanHari: z.number().int().min(7).default(120),
  }).default({ aktif: true, intervalMenit: 15, chains: ["solana", "robinhood", "bsc", "base", "arc"], maksSecurityPerTick: 20, cobaLagiJam: 24, simpanHari: 120 }),
  // DAY PHASE DISCOVERY (18 Sep 2026, PY-DAYPHASE-2) — job READ-ONLY yang menilai kandidat dari data AS-OF dan
  // menulis `dayphase_kandidat`. Tidak ada gerbang, tidak ada kartu, tidak ada posisi: `entryAktif` di bawah
  // adalah PENANDA yang sengaja tidak dibaca kode mana pun — entry Day Phase belum ada jalurnya sama sekali.
  // Batch kecil + yield antar batch supaya server 1 core tidak kelaparan (insiden tick menggantung 18 Sep).
  dayphase: z.object({
    aktif: z.boolean().default(true),
    intervalMenit: z.number().int().min(5).default(15),
    maksPerTick: z.number().int().min(1).max(1000).default(60),
    batch: z.number().int().min(1).max(200).default(20),
    /** Satu token tidak dinilai ulang sebelum jeda ini lewat — antibanjir baris, bukan penyaring hasil. */
    jedaJam: z.number().min(0.5).default(6),
    chains: z.array(z.string()).default(["solana", "robinhood", "bsc", "base"]),
    entryAktif: z.boolean().default(false),
  }).default({ aktif: true, intervalMenit: 15, maksPerTick: 60, batch: 20, jedaJam: 6, chains: ["solana", "robinhood", "bsc", "base"], entryAktif: false }),
  // PANTAU DB (18 Sep 2026, Astra): `journal_size_limit` membatasi file yang DITINGGALKAN sesudah reset, bukan
  // hard cap WAL AKTIF ketika reader menahan checkpoint. Job ini mengukur ukuran WAL, hasil checkpoint PASSIVE,
  // disk free dan kesegaran penulis — lalu memperingatkan ke Telegram SEBELUM disk penuh.
  pantauDb: z.object({
    aktif: z.boolean().default(true),
    intervalDetik: z.number().int().min(15).default(60),
    walPeringatanMb: z.number().int().min(64).default(1024),
    penulisBasiMenit: z.number().min(1).default(5),
    diskMinPersen: z.number().min(1).max(90).default(15),
    /** Jeda minimum antar peringatan Telegram supaya satu insiden tidak menjadi 60 pesan per jam. */
    peringatanJedaMenit: z.number().min(1).default(30),
  }).default({ aktif: true, intervalDetik: 60, walPeringatanMb: 1024, penulisBasiMenit: 5, diskMinPersen: 15, peringatanJedaMenit: 30 }),
  // WALLET PILIHAN BOSS (28 Sep 2026, perintah P2e): kartu ⭐ ke topik conviction bila wallet ini beli ≥ minUsd ATAU
  // bersamaan (≤ jendelaMenit) dengan wallet INSIDER/ALPHA lain. Tambahan tanpa ubah config: kv `dompet_pilihan`
  // (JSON [{chain, wallet, label, minUsd?}]). Pantauan saja — tidak membuka posisi.
  dompetPilihan: z.object({
    aktif: z.boolean().default(true),
    minUsd: z.number().min(0).default(1000),
    jendelaMenit: z.number().min(1).default(60),
    maksKartuPerJam: z.number().int().min(1).default(4),
    wallets: z.array(z.object({ chain: z.string(), wallet: z.string(), label: z.string(), minUsd: z.number().min(0).optional() })).default([
      // @tullytubs — 30 hari +$22,8K, 4.188 beli, winrate 28 %, hit ≥ 5× 18/63 (dompet_skor ALPHA, 28 Sep)
      { chain: "solana", wallet: "BwBsoGeqN2St2vcurGBSUKXbC2WTZ73eKRcfAYhfgQtK", label: "@tullytubs" },
    ]),
    // 3 Okt 2026 (boss: "top tier trader itu wallet bagus kalo beli yang dikirim ke sana"): kv dompet_roster (leaderboard Fomo yang lolos
    // GMGN) ikut direkam & dikartu ⭐ seperti pilihan boss; kartu ⭐ pindah ke topik 🏆 TOP TIER dan lewat saringan pertama conviction.
    sertakanRoster: z.boolean().default(true),
    topik: z.enum(["topTier", "conviction"]).default("topTier"),
    saringan: z.boolean().default(true),
    // 3 Okt 2026 (temuan peninjau): kuota kartu ⭐ leaderboard Fomo TERPISAH dari pilihan boss (maksKartuPerJam) dan beli pilihan boss
    // diproses lebih dulu; maksSaringPerTick = batas saringan GMGN per tick job dompet-sinyal (sisanya tick berikutnya, masih dalam jendela).
    maksKartuRosterPerJam: z.number().int().min(0).default(4),
    maksSaringPerTick: z.number().int().min(1).default(3),
  }).default({ aktif: true, minUsd: 1000, jendelaMenit: 60, maksKartuPerJam: 4,
    wallets: [{ chain: "solana", wallet: "BwBsoGeqN2St2vcurGBSUKXbC2WTZ73eKRcfAYhfgQtK", label: "@tullytubs" }], sertakanRoster: true, topik: "topTier", saringan: true,
    maksKartuRosterPerJam: 4, maksSaringPerTick: 3 }),
  // FITUR TRADE WALLET + SKOR DUMB/SMART (Riset Q, 17 Sep 2026, ide user "exit liquidity score").
  // Pengumpul MURNI dari tape yang sudah masuk (rh_tape/wb_tape) + token_snapshots + zona support struktural
  // (src2/keputusan/support.ts) → tabel `wallet_trade_fitur` & `wallet_skor`. Tanpa API baru, tidak membuka posisi,
  // tidak mengirim kartu. Riset Q tidak menemukan sel yang lolos `evaluasi`, jadi ini merekam dasar ujinya dulu.
  walletFitur: z.object({
    aktif: z.boolean().default(true),
    intervalMenit: z.number().int().min(1).default(10),
    maksPerTick: z.number().int().min(10).max(2000).default(300),
    minTradeSkor: z.number().int().min(1).default(5),      // wallet baru diberi skor setelah sekian beli berfitur
    ambangDumb: z.number().min(0).max(100).default(45),
    ambangSmart: z.number().min(0).max(100).default(50),
    jendelaKerumunanMenit: z.number().int().min(1).default(15),
    simpanHari: z.number().int().min(0).default(120),
  }).default({ aktif: true, intervalMenit: 10, maksPerTick: 300, minTradeSkor: 5, ambangDumb: 45, ambangSmart: 50, jendelaKerumunanMenit: 15, simpanHari: 120 }),
  // ROSTER KOL (17 Sep 2026, perintah pemilik: "influencer-influencer kripto yang valid kamu harus punya
  // Twitter-nya") — tabel `kol_roster`: handle X + handle Fomo + wallet + rekam jejak call di X. Validasi memakai
  // hasil call, BUKAN follower; di bawah `minCall` statusnya "belum dinilai", bukan "jelek". Kolom alert copyfomo
  // dihitung terpisah dan tidak pernah dicampur ke skor call. Pengumpul & penilai murni: tidak membuka posisi,
  // tidak mengirim kartu (kartu 📣 posting baru = modul kolCall). Lihat docs/riset/kol-roster.md.
  kolRoster: z.object({
    aktif: z.boolean().default(true),
    hari: z.number().int().min(3).default(14),          // jendela call & alert yang dinilai
    intervalJam: z.number().min(1).default(24),
    minCall: z.number().int().min(1).default(5),        // di bawah ini: "belum dinilai"
    minHit24: z.number().min(0).max(1).default(0.3),    // ≥30 % call mencapai ≥2× dalam 24 jam
    maksRug7: z.number().min(0).max(1).default(0.5),    // >50 % call rug/−90 % dalam 7 hari = ditolak
    maksFomoscan: z.number().int().min(0).max(120).default(60),  // batas halaman fomoscan per jalan (alat manual)
    // server 1 core: satu pasangan handle×token alert ≈0,6 dtk (ukur 17 Sep 2026), jadi batas ini = batas CPU
    maksAlertPasangan: z.number().int().min(20).max(3000).default(300),
  }).default({ aktif: true, hari: 14, intervalJam: 24, minCall: 5, minHit24: 0.3, maksRug7: 0.5, maksFomoscan: 60, maksAlertPasangan: 300 }),
  // SEBUTAN X (17 Sep 2026, user: "coba cari 3rd party X yang free") — baca timeline handle KOL lewat RSS
  // instance Nitter (gratis, TANPA kunci; satu-satunya jalur tanpa kunci yang masih segar — sindikasi X hidup
  // tapi isinya cache berhari-hari). Riset & bukti uji: docs/riset/sumber-x-gratis.md. Pengumpul murni ke tabel
  // `x_sebut`: tidak membuka posisi, tidak mengirim kartu. BAKU MATI (aktif: false) — direktur yang menyalakan.
  xSebut: z.object({
    aktif: z.boolean().default(false),
    intervalMenit: z.number().int().min(1).default(5),
    handle: z.array(z.string()).default([]),          // kosong → ambil dari kv trader_inti, lalu daftar lolos edge_trader_*
    instance: z.array(z.string()).default(["nitter.netbub.com", "nitter.meowing.monster", "xcancel.com"]),
    // 17 Sep 2026: batas dinaikkan 60 → 200 karena roster KOL (kol_roster) memberi 87 handle sekaligus.
    // Beban Nitter = n handle × 1 permintaan per `intervalMenit` (87 handle / 5 mnt ≈ 17 permintaan/mnt,
    // dibagi rata ke `instance` yang hidup). Jeda `jedaDetik` tetap berlaku antar permintaan.
    maksHandle: z.number().int().min(1).max(200).default(30),
    jedaDetik: z.number().min(1).default(2),          // jeda antar permintaan (sopan ke instance publik)
    timeoutDetik: z.number().int().min(3).default(12),
    umurMaksJam: z.number().min(1).default(24),       // tweet lebih tua dari ini tidak disimpan
    simpanHari: z.number().int().min(0).default(60),
  }).default({ aktif: false, intervalMenit: 5, handle: [], instance: ["nitter.netbub.com", "nitter.meowing.monster", "xcancel.com"], maksHandle: 30, jedaDetik: 2, timeoutDetik: 12, umurMaksJam: 24, simpanHari: 60 }),
  // CALL KOL — REKAM JEJAK YANG BISA DIVERIFIKASI (17 Sep 2026, perintah pemilik soal `lordjewawut`: "bangun
  // rekam jejak yang bisa diverifikasi, lalu pantau posting barunya"). Modul src2/belajar/kolCall.ts membaca
  // timeline handle di `handle` lewat instance Nitter yang sama dengan xSebut, menyimpan posting bersikap ke
  // tabel `kol_call` (waktu posting ASLI + kutipan + zona mcap yang ia sebut), lalu job label mengisi hasilnya
  // dari token_snapshots. Kartu `📣 JEWAWUT` berlabel SUMBER TUNGGAL dan TIDAK membuka posisi apa pun.
  // Rekam jejak & gap data: docs/riset/rekam-jejak-jewawut.md.
  kolCall: z.object({
    aktif: z.boolean().default(true),
    intervalMenit: z.number().int().min(1).default(5),
    handle: z.array(z.string()).default(["lordjewawut"]),
    jedaDetik: z.number().min(1).default(2),           // jeda antar handle (sopan ke instance publik)
    umurMaksJam: z.number().min(1).default(6),         // posting lebih tua dari ini tidak memicu kartu
    maksKartuPerJam: z.number().int().min(0).max(30).default(6),
    simpanHari: z.number().int().min(0).default(0),    // 0 = simpan selamanya (ini rekam jejak, bukan cache)
    // 27 Sep 2026: semua instance Nitter mati (403/451, 0 item sejak 18 Sep). Posting kini dibaca AGEN X (tugas terjadwal
    // riset-call-kol, browser ber-login) → alat/kol-call-masuk.ts → kv kol_call_masuk_* → tick ini. nitter=false = jangan panggil RSS.
    nitter: z.boolean().default(false),
    topik: z.string().default("riset"),                // topik grup pipa untuk kartu call (boss 27 Sep: "topik riset (Med n Big MC)")
    // 3 Okt 2026 (boss: "call TP dari jemawut itu kalau dia bilang TP bukan signal masuk itu signal keluar"): posting TP/jual/exit →
    // kartu 🔴 TP/KELUAR (kuota sendiri), bukan kartu CALL.
    maksKartuKeluarPerJam: z.number().int().min(0).max(30).default(6),
  }).default({ aktif: true, intervalMenit: 5, handle: ["lordjewawut"], jedaDetik: 2, umurMaksJam: 6, maksKartuPerJam: 6, simpanHari: 0, nitter: false, topik: "riset", maksKartuKeluarPerJam: 6 }),
  // JALUR CEPAT — PENGUKUR BAYANGAN (Riset M, 17 Sep 2026, src2/cepat/pantauWalletCepat.ts). WebSocket Helius
  // `logsSubscribe` per wallet KOL Solana → tabel `cepat_deteksi`. TIDAK membuka posisi paper/live dan TIDAK
  // mengirim kartu Telegram; hanya satu baris ringkasan di laporan PM. Tujuannya menjawab dalam 3–5 hari:
  // berapa detik yang dihemat dengan mendengar chain langsung, dan berapa banyak beli KOL yang copyfomo lewatkan.
  cepat: z.object({
    aktif: z.boolean().default(true),
    chains: z.array(z.string()).default(["solana"]),
    maksWallet: z.number().int().min(1).max(200).default(50), // 1 langganan logsSubscribe per wallet, 1 soket
    sambungUlangDetik: z.number().int().min(5).default(15),
    maksTxPerDetik: z.number().min(0.2).max(10).default(2),   // batas laju getTransaction (kuota Helius)
    minUsdCatat: z.number().min(0).default(0),                // 0 = catat semua beli (pengukur, bukan pemicu)
    handleTambahan: z.array(z.string()).default(["rugdalio"]), // di luar trader_inti / edge_trader_solana
    // 7 Okt 2026 (boss: alert wallet tier 1 kotte_memescan_bot di QuickNode): alamat mentah Solana yang didengar JALUR CEPAT (didahulukan, tanpa fomo_wallet)
    walletTambahan: z.array(z.object({ w: z.string(), label: z.string() })).default([]),
    wss: z.record(z.string(), z.string()).default({}),        // URL WebSocket per chain; kosong = turunkan dari fomoWallet.rpc
  }).default({ aktif: true, chains: ["solana"], maksWallet: 50, sambungUlangDetik: 15, maksTxPerDetik: 2, minUsdCatat: 0, handleTambahan: ["rugdalio"], walletTambahan: [], wss: {} }),
  // ARUS DOMPET tahap 2 — STREAM PER TRANSAKSI (25 Sep 2026, src2/cepat/streamPosisi.ts; pemilik: "kalau lonjakan kencang di
  // market kecil ya per detik"). Satu WebSocket Helius `logsSubscribe {mentions:[mint]}` untuk ≤ maksLangganan posisi PANAS
  // Solana; event pump.fun TradeEvent & PumpSwap Buy/SellEvent didekode dari log (TANPA getTransaction) → tas per wallet
  // berjalan → kejadian arus + state per detik → kartu lewat logika arus. Pantauan saja, tidak mengubah exit. Default MATI.
  arusDompet: z.object({
    stream: z.boolean().default(false),
    maksLangganan: z.number().int().min(1).max(3).default(3),
    maksTradePerDetik: z.number().int().min(5).max(500).default(50),
    maksAntrean: z.number().int().min(50).max(20_000).default(2_000),
    tulisDetik: z.number().int().min(1).max(60).default(5),
    lepasSesudahDetik: z.number().int().min(0).max(900).default(60), // turun dari PANAS selama ini → berhenti berlangganan
  }).default({ stream: false, maksLangganan: 3, maksTradePerDetik: 50, maksAntrean: 2_000, tulisDetik: 5, lepasSesudahDetik: 60 }),
  // SEMESTA 30 (17 Sep 2026, kritik user: "proyek bagus itu cuma ada beberapa, paling 30 sehari, bukan beberapa ribu —
  // semestamu ngawur"): daftar ≤ maksToken token yang benar-benar diperhatikan pasar, dari sumber yang sudah ada
  // (dex_trending bersih, alert KOL banyak handle, posting grup alpha, beli wallet terbukti, meta tema, volume 1 jam).
  // Saringan keras: umur ≤ umurMaksJam, liq ≥ liqMinUsd, MC di antara mcapMin/MaksUsd, skor rug ≤ 55, bukan honeypot,
  // pajak ≤ 5 %, bukan copycat, fee pool Arc ≤ 3 %. Modul belajar/semesta30.ts; tidak membuka posisi.
  semesta30: z.object({
    aktif: z.boolean().default(true),
    intervalMenit: z.number().int().min(2).default(10),
    maksToken: z.number().int().min(5).max(200).default(30),
    umurMaksJam: z.number().min(1).default(48),
    liqMinUsd: z.number().min(0).default(15_000),
    mcapMinUsd: z.number().min(0).default(30_000),
    mcapMaksUsd: z.number().min(0).default(10_000_000),
    jamKartuHarian: z.number().int().min(0).max(23).default(8),
  }).default({ aktif: true, intervalMenit: 10, maksToken: 30, umurMaksJam: 48, liqMinUsd: 15_000, mcapMinUsd: 30_000, mcapMaksUsd: 10_000_000, jamKartuHarian: 8 }),
  // VARIAN SC — SCALPING BERPUTAR (17 Sep 2026, user: "$40 bisa jadi $100 sehari karena berkali-kali putaran buy-sell").
  // HANYA token Semesta 30. Masuk: tarikan tarikPctMin–tarikPctMaks % dari puncak 60 mnt + pantulan 3 bacaan +
  // volume 5 mnt ≥ rata 30 mnt. Keluar: TP +tpPct jual 100 %, SL −slPct, time stop timeStopMenit tanpa syarat untung.
  // Posisi kembar untuk tiap nilai modalUsd (SC40 induk, SC8 kembar) supaya pengaruh biaya tetap terlihat.
  //
  // ⚠️ VONIS BACKTEST riset P (docs/riset/hasil-p.md): 0 dari 27 kombinasi exit untung — pada fee nyata MAUPUN
  // fee 3 %/putaran, dan TETAP negatif walau fee dinolkan; hasilnya tidak bisa dibedakan dari beli acak di semesta
  // yang sama. "$40 → $100 sehari" butuh 6 menang beruntun, peluang 0,0093 %. Karena itu SC tetap berjalan PAPER
  // (uji maju) tetapi `kirimSinyal` BAKU FALSE: kartu tidak dikirim ke penerima sinyal, karena kartu di sana
  // ditradingkan manual oleh user. Live tidak pernah dinyalakan (SC tidak ada di pt.varianGerbang).
  sc: z.object({
    aktif: z.boolean().default(true),
    kirimSinyal: z.boolean().default(false),
    chains: z.array(z.string()).default(["solana", "robinhood", "arc"]),
    tarikPctMin: z.number().min(1).max(90).default(10),
    tarikPctMaks: z.number().min(1).max(95).default(20),
    tpPct: z.number().min(2).default(20),
    slPct: z.number().min(2).max(90).default(10),
    timeStopMenit: z.number().int().min(5).default(45),
    maksMasukUlang: z.number().int().min(1).default(3),
    maksPosisiChain: z.number().int().min(1).default(3),
    modalUsd: z.array(z.number().min(1)).default([8, 40]),
    // Skenario biaya pembanding: total % untuk satu putaran penuh beli+jual (user: "kalau fee-nya 3 % saja?").
    // Laporan /pm & PM harian menampilkan PnL konservatif SC dengan fee NYATA dan dengan skenario ini.
    feeSkenarioPct: z.number().min(0).max(50).default(3),
  }).default({ aktif: true, kirimSinyal: false, chains: ["solana", "robinhood", "arc"], tarikPctMin: 10, tarikPctMaks: 20, tpPct: 20, slPct: 10, timeStopMenit: 45, maksMasukUlang: 3, maksPosisiChain: 3, modalUsd: [8, 40], feeSkenarioPct: 3 }),
  // LAPORAN PM (Profit v1 A7): ringkasan harian live/gerbang/bayangan/skor rug/rem ke chat utama pukul `jam` WIB; juga /pm [jam]
  laporanPm: z.object({
    aktif: z.boolean().default(true),
    jam: z.number().int().min(0).max(23).default(8),
  }).default({ aktif: true, jam: 8 }),
  // WALLET EMAS + varian paper WE (Profit v1 A6): PnL terealisasi per wallet dari rh_tape/wb_tape; beli pertama wallet emas → posisi paper WE
  walletEmas: z.object({
    aktif: z.boolean().default(true),
    bukaPaper: z.boolean().default(true),
    chains: z.array(z.string()).default(["robinhood", "solana"]),
    hari: z.number().int().min(3).default(14),
    topN: z.number().int().min(1).default(20),
    minTutup: z.number().int().min(1).default(5),
    minBeliUsd: z.number().min(0).default(300),
    maksPosisi: z.number().int().min(1).default(6),
    mcapMaksUsd: z.number().min(0).default(500_000),
    liqMinChainUsd: z.record(z.string(), z.number().min(0)).default({ solana: 15_000, robinhood: 10_000 }),
    skorRugMaks: z.number().min(0).max(100).default(55),
  }).default({ aktif: true, bukaPaper: true, chains: ["robinhood", "solana"], hari: 14, topN: 20, minTutup: 5, minBeliUsd: 300, maksPosisi: 6, mcapMaksUsd: 500_000, liqMinChainUsd: { solana: 15_000, robinhood: 10_000 }, skorRugMaks: 55 }),
  thesisKol: z.object({
    aktif: z.boolean().default(true),
    beliKeN: z.number().int().default(3),
    thesisJam: z.number().default(48),
    maksKelipatanDariPertama: z.number().default(2.5),
    mundurHari: z.number().default(14),
    kirimSinyal: z.boolean().default(true),
  }).default({ aktif: true, beliKeN: 3, thesisJam: 48, maksKelipatanDariPertama: 2.5, mundurHari: 14, kirimSinyal: true }),
  // BUKU CALL PER CALLER (23 Sep 2026, MODE HANYA DATA): tujuan baru pemilik — "data signal call siapa yang
  // profit per address/caller". Job `buku-call` mengurai dm_pantau/kol_alert → tabel buku_call (ringan, tanpa
  // panggilan jaringan). Job `buku-call-hasil` yang memanggil GMGN (dibatasi jedaGmgnMs & maksCaPerTick).
  bukuCall: z.object({
    aktif: z.boolean().default(true),
    batch: z.number().int().min(1).default(2000),        // baris sumber mentah per tick job buku-call
    maksCaPerTick: z.number().int().min(1).default(20),   // job buku-call-hasil: batas panggilan GMGN per tick
    jedaGmgnMs: z.number().int().min(0).default(1_500),   // jarak minimum antar panggilan GMGN
    nilaiSetelahJam: z.number().min(1).default(1),       // umur minimum call sebelum dinilai
    // 72 → 168 j (23 Sep 2026, jendela ukur 7 hari): pemilik — trader profit memegang berhari-hari (24,5x
    // 1h14j, 7,7x 6h, 154x 32h). "lengkap" (puncak_7h dkk final) baru sesudah 168 j, bukan 72 j lagi.
    perbaruiSetelahJam: z.number().min(1).default(168),    // umur maksimum yang masih diperbarui (puncak_7h)
    // WALLET & LABEL TOKEN (23 Sep 2026, pemilik sesudah rangkuman Space Ponyin) — job buku-call-wallet, lihat
    // src2/belajar/bukuCallWallet.ts. Hanya merekam; tidak memutuskan dagang.
    wallet: z.object({
      aktif: z.boolean().default(true),
      maksPanggilanPerTick: z.number().int().min(1).default(12), // panggilan GMGN per tick (tiap 5 mnt)
      maksTokenPerTick: z.number().int().min(0).default(4),      // dari jatah itu: maksimal token dilabel per tick (sisanya cek wallet)
      newPairJam: z.number().min(0.1).default(6),               // umur token saat call < ini = NEW PAIR, selebihnya LANJUTAN
      feeSolPer10kSehat: z.number().min(0).default(0.8),         // Solana: global fee ≥ 0,8 SOL per MC $10k = "sehat" (Ponyin)
      maksSupplyPct: z.number().min(0).default(2),               // new pair: wallet > 2 % supply = curiga
      minSaldoSeragam: z.number().int().min(2).default(3),       // ≥ 3 holder saldo identik = curiga (satu orang)
      minFunderSama: z.number().int().min(2).default(3),         // ≥ 3 holder didanai alamat sama = curiga (bundle)
      praCallMenit: z.tuple([z.number(), z.number()]).default([10, 1]),   // beli 10..1 mnt SEBELUM call
      jualSesudahMenit: z.number().min(1).default(30),           // jual 0..30 mnt SESUDAH call
      praPumpMenit: z.tuple([z.number(), z.number()]).default([15, 2]),   // beli 15..2 mnt sebelum awal pump
      sswMinRunner: z.number().int().min(1).default(2),          // wallet pra-pump di ≥ 2 runner berbeda → cek statistik
    }).default({ aktif: true, maksPanggilanPerTick: 12, maksTokenPerTick: 4, newPairJam: 6, feeSolPer10kSehat: 0.8, maksSupplyPct: 2, minSaldoSeragam: 3,
      minFunderSama: 3, praCallMenit: [10, 1], jualSesudahMenit: 30, praPumpMenit: [15, 2], sswMinRunner: 2 }),
  }).default({ aktif: true, batch: 2000, maksCaPerTick: 20, jedaGmgnMs: 1_500, nilaiSetelahJam: 1, perbaruiSetelahJam: 168, wallet: { aktif: true, maksPanggilanPerTick: 12, maksTokenPerTick: 4, newPairJam: 6, feeSolPer10kSehat: 0.8, maksSupplyPct: 2, minSaldoSeragam: 3, minFunderSama: 3, praCallMenit: [10, 1], jualSesudahMenit: 30, praPumpMenit: [15, 2], sswMinRunner: 2 } }),
  // KAWANAN DOMPET BAGUS (24 Sep 2026, keputusan PM) — src2/belajar/kawananDompet.ts. dompet = 20 wallet tipe B dari papan
  // 30 hari GMGN (ROI & win rate tinggi, frekuensi sedang — bot HFT seperti decu/trun… sengaja TIDAK dipakai) + pemimpin.
  // Wallet ini juga didengar real-time oleh websocket Helius (cepat.ts). Paper saja.
  kawananDompet: z.object({
    aktif: z.boolean().default(true),
    minDompet: z.number().int().min(2).default(2),
    jendelaMnt: z.number().min(1).default(10),
    maksNilaiPerTick: z.number().int().min(1).default(8),
    aturan: z.object({ slPct: z.number(), tp1Pct: z.number(), tp1Porsi: z.number(), trailPct: z.number(), batasJam: z.number(), biayaPct: z.number() })
      .default({ slPct: 20, tp1Pct: 40, tp1Porsi: 0.5, trailPct: 25, batasJam: 6, biayaPct: 2.5 }),
    dompet: z.array(z.object({ w: z.string(), label: z.string() })).default([{ w: "GUjYXh4aR9tDJ1yU1gsa91LtivS5t84CZF3mP5SBkKhz", label: "GUjY" }, { w: "4BdKaxN8G6ka4GYtQQWk4G4dZRUTX2vQH9GcXdBREFUk", label: "jijo" }, { w: "4fZFcK8ms3bFMpo1ACzEUz8bH741fQW4zhAMGd5yZMHu", label: "Rils" }, { w: "2T5NgDDidkvhJQg8AHDi74uCFwgp25pYFMRZXBaCUNBH", label: "idon" }, { w: "ENkZtLj1onzQRGnEeRkQfFzBeeY2dCeiQMXDzh8XbQbj", label: "Game" }, { w: "2kW5wLFQw1wLuepZTJux1DZsTJSbNi2PGQ1E6hC7xeY8", label: "2kW5" }, { w: "7iPPqPyrqcmfenRs4xZ72ab4pyuUofXB5YaQB83WJmT9", label: "Wood" }, { w: "A73unoJqKuLqfJCHqjvS7SccneuzY8FoXq47x2UwoCKe", label: "Louz" }, { w: "215nhcAHjQQGgwpQSJQ7zR26etbjjtVdW74NLzwEgQjP", label: "OGAntD" }, { w: "3VUNtVtjjx5ckUojT7UocJ5fbuAJRsNUXNfTBnPte9vC", label: "buddhaaaaa" }, { w: "DNsh1UfJdxmze6T6GV9QK5SoFm7HsM5TRNxVuwVgo8Zj", label: "hashbergers" }, { w: "DrJ6SnDXkEsPeGdmSs93v5rwWumv5QMvAGSZjAyWSd5o", label: "icedknife" }, { w: "BQVz7fQ1WsQmSTMY3umdPEPPTm1sdcBcX9sP7o6kPRmB", label: "Limf" }, { w: "8deJ9xeUvXSJwicYptA9mHsU2rN2pDx37KWzkDkEXhU6", label: "Cook" }, { w: "BtMBMPkoNbnLF9Xn552guQq528KKXcsNBNNBre3oaQtr", label: "lett" }, { w: "E7gozEiAPNhpJsdS52amhhN2XCAqLZa7WPrhyR6C8o4S", label: "even" }, { w: "AcKpsk3AKJR8YiTrHr2XCFZ2WV8gcM3zjgcr4P1MjHD1", label: "Wuko" }, { w: "CFkdHRybyzwFffHcjMAkzZmWBtxV5PjwofDNWge8tjG3", label: "CFkd" }, { w: "7tkPWE2cZ3uQncuiF9DzpAdR7YLSG2Q14M8cjZMCaAqr", label: "7tkP" }, { w: "FAicXNV5FVqtfbpn4Zccs71XcfGeyxBSGbqLDyDJZjke", label: "radi" }]),
  }).default({ aktif: true, minDompet: 2, jendelaMnt: 10, maksNilaiPerTick: 8, aturan: { slPct: 20, tp1Pct: 40, tp1Porsi: 0.5, trailPct: 25, batasJam: 6, biayaPct: 2.5 }, dompet: [{ w: "GUjYXh4aR9tDJ1yU1gsa91LtivS5t84CZF3mP5SBkKhz", label: "GUjY" }, { w: "4BdKaxN8G6ka4GYtQQWk4G4dZRUTX2vQH9GcXdBREFUk", label: "jijo" }, { w: "4fZFcK8ms3bFMpo1ACzEUz8bH741fQW4zhAMGd5yZMHu", label: "Rils" }, { w: "2T5NgDDidkvhJQg8AHDi74uCFwgp25pYFMRZXBaCUNBH", label: "idon" }, { w: "ENkZtLj1onzQRGnEeRkQfFzBeeY2dCeiQMXDzh8XbQbj", label: "Game" }, { w: "2kW5wLFQw1wLuepZTJux1DZsTJSbNi2PGQ1E6hC7xeY8", label: "2kW5" }, { w: "7iPPqPyrqcmfenRs4xZ72ab4pyuUofXB5YaQB83WJmT9", label: "Wood" }, { w: "A73unoJqKuLqfJCHqjvS7SccneuzY8FoXq47x2UwoCKe", label: "Louz" }, { w: "215nhcAHjQQGgwpQSJQ7zR26etbjjtVdW74NLzwEgQjP", label: "OGAntD" }, { w: "3VUNtVtjjx5ckUojT7UocJ5fbuAJRsNUXNfTBnPte9vC", label: "buddhaaaaa" }, { w: "DNsh1UfJdxmze6T6GV9QK5SoFm7HsM5TRNxVuwVgo8Zj", label: "hashbergers" }, { w: "DrJ6SnDXkEsPeGdmSs93v5rwWumv5QMvAGSZjAyWSd5o", label: "icedknife" }, { w: "BQVz7fQ1WsQmSTMY3umdPEPPTm1sdcBcX9sP7o6kPRmB", label: "Limf" }, { w: "8deJ9xeUvXSJwicYptA9mHsU2rN2pDx37KWzkDkEXhU6", label: "Cook" }, { w: "BtMBMPkoNbnLF9Xn552guQq528KKXcsNBNNBre3oaQtr", label: "lett" }, { w: "E7gozEiAPNhpJsdS52amhhN2XCAqLZa7WPrhyR6C8o4S", label: "even" }, { w: "AcKpsk3AKJR8YiTrHr2XCFZ2WV8gcM3zjgcr4P1MjHD1", label: "Wuko" }, { w: "CFkdHRybyzwFffHcjMAkzZmWBtxV5PjwofDNWge8tjG3", label: "CFkd" }, { w: "7tkPWE2cZ3uQncuiF9DzpAdR7YLSG2Q14M8cjZMCaAqr", label: "7tkP" }, { w: "FAicXNV5FVqtfbpn4Zccs71XcfGeyxBSGbqLDyDJZjke", label: "radi" }] }),
  // WALLET PEMIMPIN (24 Sep 2026, pemilik: "cek tiap jam") — src2/belajar/pemimpin.ts; paper "ikut pemimpin" di ujiKertas.
  pemimpin: z.object({
    aktif: z.boolean().default(true),
    jendelaHari: z.number().min(1).default(5),          // tape degentape yang dipakai menghitung pemimpin
    mcMaksUsd: z.number().min(0).default(1_000_000),     // paper hanya mengikuti beli pertama di token MC ≤ ini
    laporanJam: z.boolean().default(true),               // ringkasan tiap jam ke chat utama bot (bukan grup GanCrypto)
  }).default({ aktif: true, jendelaHari: 5, mcMaksUsd: 1_000_000, laporanJam: true }),
  // PEMBACA WHATSAPP (23 Sep 2026): hanya membaca grup untuk uji kertas; login QR oleh pemilik (src2/alat/wa-login.ts).
  wa: z.object({
    aktif: z.boolean().default(false),
    grup: z.array(z.string()).default(["moonchad", "bot scan"]), // potongan nama grup/komunitas yang dibaca
    labelChat: z.string().default("wa:moonchad"),                // label chat di dm_pantau (dicocokkan ujiKertas.grup[].chat)
  }).default({ aktif: false, grup: ["moonchad", "bot scan"], labelChat: "wa:moonchad" }),
  // UJI KERTAS GRUP EARLY (23 Sep 2026, pemilik) — TERPISAH dari sinyal utama; lihat src2/belajar/ujiKertas.ts.
  // RISET NEW PAIR (24 Sep 2026, PM): radar GMGN rank + riset Claude 30 mnt + paper np_mek vs np_riset. Lihat belajar/risetNp.ts.
  // Gerbang v1 dari "A complete (meme)coin guide" (holder terpusat, bundler, vol vs MC, jangan tangkap pisau jatuh); nilai mentah disimpan.
  risetNp: z.object({
    aktif: z.boolean().default(false),
    armMek: z.boolean().default(true),                 // pembanding tanpa riset (sampel 1/2 yang lolos gerbang)
    maksMekPerJam: z.number().int().min(0).default(6),
    maksQuotePerTick: z.number().int().min(1).default(15),   // anggaran quote Jupiter per tick 60 dtk (exit dulu, lalu ENTRY, bayang, LIMIT)
    maksLimitAktif: z.number().int().min(0).default(10),
    gerbang: z.object({
      umurMaksJam: z.number().default(6),
      mcMin: z.number().default(30_000),
      mcMaks: z.number().default(2_000_000),
      top10Maks: z.number().default(0.3),
      bundlerMaks: z.number().default(0.3),
      rugMaks: z.number().default(0.3),
      volMcMin: z.number().default(0.5),              // volume 1 jam ÷ MC
      mcPerPuncakMin: z.number().default(0.5),        // MC sekarang ≥ 50 % puncak (bukan sisa dump)
      butuhSosial: z.boolean().default(true),
    }).default({ umurMaksJam: 6, mcMin: 30_000, mcMaks: 2_000_000, top10Maks: 0.3, bundlerMaks: 0.3, rugMaks: 0.3, volMcMin: 0.5, mcPerPuncakMin: 0.5, butuhSosial: true }),
  }).default({ aktif: false, armMek: true, maksMekPerJam: 6, maksQuotePerTick: 15, maksLimitAktif: 10, gerbang: { umurMaksJam: 6, mcMin: 30_000, mcMaks: 2_000_000, top10Maks: 0.3, bundlerMaks: 0.3, rugMaks: 0.3, volMcMin: 0.5, mcPerPuncakMin: 0.5, butuhSosial: true } }),
  ujiKertas: z.object({
    aktif: z.boolean().default(true),
    maksNilaiPerTick: z.number().int().min(1).default(10),
    modalUsd: z.number().min(0.01).default(5),            // modal simulasi per posisi (pemilik 23 Sep: $5)
    runner: z.boolean().default(false),                   // RUNNER-DIP (24 Sep): sinyal call pertama MC $1–20 jt → arm r70/r80/rk di dip_kertas
    notifS50: z.boolean().default(false),                 // kirim pesan ke chat bot utama saat level S50 tercapai (info untuk trading manual; menunggu izin pemilik)
    // PAPER NOID (24 Sep 2026, pemilik: uji 2 hari call admin noid WA Moonchad) — belajar/noidKertas.ts; call sesudah sampaiMs tidak dicatat
    noid: z.object({ aktif: z.boolean().default(false), sampaiMs: z.number().default(0) }).default({ aktif: false, sampaiMs: 0 }),
    grup: z.array(z.object({
      nama: z.string(),
      aktif: z.boolean().default(true),
      chat: z.string(),                                   // label chat di dm_pantau (username Telegram, atau "wa:<nama>" untuk WhatsApp)
      topikId: z.number().int().nullable().default(null), // topik forum (null = semua topik)
      pengirim: z.array(z.string()).default([]),          // kosong = semua pengirim
      polaTeks: z.string().nullable().default(null),       // regex wajib cocok pada teks pesan (null = semua); AWSnum: "^🎯"
      tpModalX: z.number().default(2),
      // Rekening paper (24 Sep, Astra): satu saldo, batas slot & batas rugi DIBEKUKAN sebelum mulai; null = tanpa rekening (grup lama)
      rekening: z.object({ modalAwalUsd: z.number().min(1), maksSlot: z.number().int().min(1), batasRugiUsd: z.number().min(0) }).nullable().default(null),
      moonbagX: z.number().default(14),
      // Praregistrasi "TANPA KEJAR" (24 Sep, docs/riset/skrip/konviksi-bt/PRAREG-TANPA-KEJAR.md): lewati kartu bila harga
      // sudah naik lebih dari ini dalam 60 mnt sebelum kartu. null = tanpa saringan (grup lama, perilaku tidak berubah).
      maksNaik1jPct: z.number().nullable().default(null),
      // Saringan CHAIN & JAM WIB (24 Sep, docs/riset/skrip/konviksi-bt/HASIL-JAM-TAMBAH.md & PRAREG-MALAM.md): null/absen
      // = tanpa saringan (grup lama, perilaku tidak berubah). jamWib = jendela WIB [dari, sampai), melewati tengah malam
      // bila dari > sampai (mis. 21→7 = 21:00–06:59).
      chains: z.array(z.string()).nullable().default(null),
      jamWib: z.object({ dari: z.number().int().min(0).max(23), sampai: z.number().int().min(0).max(23) }).nullable().default(null),
      // TANPA SARINGAN (25 Sep 2026, pemilik: "filter kita tidak usah dipakai di call awsnum, tidak berguna" —
      // data: lolos filter 16,7 % runner vs tidak lolos 16,2 %). true = catatCaUji hanya memanggil fetchTokenInfo
      // (harga & MC), lewati security/top traders/top holders & nilaiSaringan/benderaPonyin sama sekali (hemat 4→1
      // panggilan GMGN per CA); lolos_filter dicatat NULL. null/false = perilaku lama (grup lain, tidak berubah).
      tanpaSaringan: z.boolean().nullable().default(null),
      // MODE EXIT TANGGA "M3" (25 Sep, docs/riset/skrip/moonbag-bt/HASIL-MOONBAG.md): jual bertahap di tiap { x, porsi }
      // (mis. 1/3 di 3×, 1/3 di 10×), TANPA trailing sebelum tahap terakhir tercapai; sesudah tahap terakhir, sisa
      // dijual bila turun trailingPctSesudahTerakhir % dari puncak; horizonHari membatasi umur posisi (mark-to-last bila
      // belum keluar). null = perilaku lama (tpModalX/moonbagX, jalankanExit/jalankanVarianD, tanpa perubahan).
      tangga: z.object({
        tahap: z.array(z.object({ x: z.number().min(1), porsi: z.number().min(0).max(1) })).min(1),
        trailingPctSesudahTerakhir: z.number().min(1).max(99),
        horizonHari: z.number().min(1),
      }).nullable().default(null),
      // MASUK BERTAHAP "T1" (25 Sep 2026, docs/riset/skrip/tangga-avg-bt/HASIL-TANGGA-AVG.md "v2 — kronologis"):
      // averaging TURUN ala Lord Jewawut — level[0] SELALU terisi di harga sinyal (x diabaikan), level berikutnya
      // terisi begitu harga <= x × harga sinyal (mis. T1: [{x:1,porsi:.10},{x:.70,porsi:.20},{x:.50,porsi:.70}]),
      // dalam jendela hariIsi hari sejak sinyal (masa isi lewat → level sisa tetap TUNAI, bukan rugi). Rata-rata
      // isi dipakai HARMONIK BERJALAN (hanya level yang sudah terisi), exit dicek terhadap rata-rata itu (bukan
      // rata-rata final) — TIDAK ADA look-ahead. Kompatibel HANYA dengan exit E3 (tpModalX === moonbagX, jual
      // semua di target) via jalankanExit/nilaiHasil biasa dijalankan di atas rata-rata berjalan (lihat cabang
      // `gMasukTangga` di ujiKertasNilaiTick); batalSetelahJual = level belum terisi dibatalkan begitu TP kena
      // (tidak dibeli lagi). null = perilaku lama (grup lain tidak berubah). TIDAK BOLEH digabung dengan `tangga`
      // (exit M3) — lihat refine di bawah.
      masukTangga: z.object({
        level: z.array(z.object({ x: z.number().min(0).max(1), porsi: z.number().min(0).max(1) })).min(1),
        hariIsi: z.number().min(1),
        batalSetelahJual: z.boolean(),
      }).nullable().default(null),
      // NARASI JALAN (25 Sep 2026, pemilik: "kalau ada narasi yang sedang berlangsung coba di-aped"; lihat
      // belajar/narasiAws.ts): pesan awsnum hanya dicatat bila tokennya bagian narasi yang SUDAH jalan sebelum call
      // (nama/simbol sama, kata tema ramai, atau klaster katalis). mcMinUsd dibaca dari teks pesan (null = tanpa batas).
      // null = perilaku lama (grup lain tidak berubah).
      narasi: z.object({
        jamJendela: z.number().min(0.5).default(6),
        minNamaSama: z.number().int().min(1).default(1),
        minTema: z.number().int().min(2).default(3),
        klaster: z.boolean().default(true),
        mcMinUsd: z.number().nullable().default(null),
      }).nullable().default(null),
    }).refine((g) => !(g.tangga && g.masukTangga), {
      message: "grup ujiKertas: tangga (exit M3) dan masukTangga (entry T1) tidak boleh digabung sekaligus pada satu grup",
    }).refine((g) => !g.masukTangga || g.tpModalX === g.moonbagX, {
      message: "grup ujiKertas: masukTangga (entry T1) hanya didukung dengan exit E3 (tpModalX === moonbagX, jual semua)",
    })).default([
      { nama: "awsnum", aktif: true, chat: "awsnumsignal", topikId: 6845, pengirim: [], polaTeks: "^🎯", tpModalX: 2, moonbagX: 14, rekening: null, maksNaik1jPct: null, chains: null, jamWib: null, tangga: null, tanpaSaringan: true, masukTangga: null, narasi: null },
      { nama: "wa_noin", aktif: false, chat: "wa:moonchad", topikId: null, pengirim: ["noin", "hiieell"], polaTeks: null, tpModalX: 2, moonbagX: 6, rekening: null, maksNaik1jPct: null, chains: null, jamWib: null, tangga: null, tanpaSaringan: true, masukTangga: null, narasi: null },
      { nama: "pemimpin", aktif: true, chat: "degentape:pemimpin", topikId: null, pengirim: [], polaTeks: null, tpModalX: 2, moonbagX: 14, rekening: null, maksNaik1jPct: null, chains: null, jamWib: null, tangga: null, tanpaSaringan: null, masukTangga: null, narasi: null },
      { nama: "conv_f", aktif: true, chat: "internal:conviction_f", topikId: null, pengirim: [], polaTeks: null, tpModalX: 2, moonbagX: 2, rekening: { modalAwalUsd: 50, maksSlot: 10, batasRugiUsd: 25 }, maksNaik1jPct: null, chains: null, jamWib: null, tangga: null, tanpaSaringan: null, masukTangga: null, narasi: null }, // averaging Solana: jual semua 2×
      { nama: "conv_a", aktif: true, chat: "internal:conviction_a", topikId: null, pengirim: [], polaTeks: null, tpModalX: 2, moonbagX: 2, rekening: { modalAwalUsd: 50, maksSlot: 10, batasRugiUsd: 25 }, maksNaik1jPct: null, chains: null, jamWib: null, tangga: null, tanpaSaringan: null, masukTangga: null, narasi: null }, // pembanding: beli pertama KOL Solana (sampel 1/3)
    ]),
  }).default({ aktif: true, maksNilaiPerTick: 10, modalUsd: 5, notifS50: false, runner: false, noid: { aktif: false, sampaiMs: 0 }, grup: [
    { nama: "awsnum", aktif: true, chat: "awsnumsignal", topikId: 6845, pengirim: [], polaTeks: "^🎯", tpModalX: 2, moonbagX: 14, rekening: null, maksNaik1jPct: null, chains: null, jamWib: null, tangga: null, tanpaSaringan: true, masukTangga: null, narasi: null },
    { nama: "wa_noin", aktif: false, chat: "wa:moonchad", topikId: null, pengirim: ["noin", "hiieell"], polaTeks: null, tpModalX: 2, moonbagX: 6, rekening: null, maksNaik1jPct: null, chains: null, jamWib: null, tangga: null, tanpaSaringan: true, masukTangga: null, narasi: null },
    { nama: "pemimpin", aktif: true, chat: "degentape:pemimpin", topikId: null, pengirim: [], polaTeks: null, tpModalX: 2, moonbagX: 14, rekening: null, maksNaik1jPct: null, chains: null, jamWib: null, tangga: null, tanpaSaringan: null, masukTangga: null, narasi: null },
    { nama: "conv_f", aktif: true, chat: "internal:conviction_f", topikId: null, pengirim: [], polaTeks: null, tpModalX: 2, moonbagX: 2, rekening: { modalAwalUsd: 50, maksSlot: 10, batasRugiUsd: 25 }, maksNaik1jPct: null, chains: null, jamWib: null, tangga: null, tanpaSaringan: null, masukTangga: null, narasi: null }, // averaging Solana: jual semua 2×
    { nama: "conv_a", aktif: true, chat: "internal:conviction_a", topikId: null, pengirim: [], polaTeks: null, tpModalX: 2, moonbagX: 2, rekening: { modalAwalUsd: 50, maksSlot: 10, batasRugiUsd: 25 }, maksNaik1jPct: null, chains: null, jamWib: null, tangga: null, tanpaSaringan: null, masukTangga: null, narasi: null }, // pembanding: beli pertama KOL Solana (sampel 1/3)
  ] }),
  // TOPIK ⚡ EARLY (23 Sep 2026, pemilik): new pair cara Ponyin, cek & kirim dalam hitungan detik → src2/belajar/early.ts.
  early: z.object({
    aktif: z.boolean().default(true),
    chains: z.array(z.string()).default(["solana", "robinhood"]),
    umurMaksMenit: z.number().min(1).default(60),        // token lebih tua dari ini bukan "early"
    // Pilihan Badidoyo (CA grade A / First Call) — pemilik 26 Sep: "khusus badi longgarkan yang waktunya". 0 = tanpa batas umur;
    // semua saringan forensik & bendera lain tetap berlaku.
    umurMaksMenitBadi: z.number().min(0).default(0),
    tolakLabel: z.array(z.string()).default(["cepatJual", "sampah"]), // pemicu berlabel rapor ini diabaikan
    degentapeHanyaTopTier: z.boolean().default(true),     // wallet degentape jadi pemicu hanya bila Top Tier
    maksCekPerTick: z.number().int().min(1).default(8),   // token dicek GMGN per tick 10 dtk (tick lama → watchdog)
    maksKartuPerJam: z.number().int().min(1).default(20),
    bendera: z.object({
      freshMaks: z.number().default(0.3),                  // ① wallet fresh ≥ 30 %
      saldoMinSol: z.number().default(0.2),                 // ② median saldo SOL top-10 holder < 0,2 (Ponyin)
      pumpMaks: z.number().default(3),                      // ④ MC sekarang ≥ 3× MC saat sinyal
      // ⑤ CHURN BOT (26 Sep 2026, pemilik: "churn bot ini bisa diterapkan ke early") — ambang dari alert badidogbot MEMEBADI:
      //   "churn_bot FAIL (swaps/holder=11.3/jam(>5); vol/MC=10.2x(>10 wash-suspect))", "vol/MC=25x(>20 wash)".
      churnSwapPerHolderJam: z.number().default(5),         // ⑤ swap 1 jam ÷ holder > 5
      churnVolMcMaks: z.number().default(10),               // ⑤ volume 1 jam ÷ MC > 10× (wash-suspect)
      volMcTolak: z.number().default(20),                   // TOLAK langsung: volume 1 jam ÷ MC > 20× ("wash")
      // ⑥ AKUN X (26 Sep 2026, pemilik: "follower 5 ya sampah, 5k luar biasa, kalau ga ada x penilaian lebih jelek"): tanpa akun X /
      // ganti nama / follower < xFollowerMin = bendera. 50 = batas "sangat kecil" (pemilik memberi contoh 5 = sampah); tingkat lain keterangan.
      xAktif: z.boolean().default(true),
      xFollowerMin: z.number().default(50),
    }).default({ freshMaks: 0.3, saldoMinSol: 0.2, pumpMaks: 3, churnSwapPerHolderJam: 5, churnVolMcMaks: 10, volMcTolak: 20, xAktif: true, xFollowerMin: 50 }),
    // EMPAT CEK ENTRY (26 Sep 2026, pemilik; belajar/earlyEntry.ts): fee ≥ MC/10 (SOL; = MC USD ÷ feeBagiMc), likuiditas & umur minimum,
    // bukan copycat + distribusi bersih, hammer + volume di zona 5–20 % bawah MC pemicu. Pantau maks maksPantau token selama jamPantau.
    entry: z.object({
      aktif: z.boolean().default(true),
      feeBagiMc: z.number().default(10_000),
      likuiditasMinUsd: z.number().default(40_000),
      umurMinMenit: z.number().default(30),
      maksPantau: z.number().int().min(1).default(10),
      jamPantau: z.number().min(0.5).default(3),
    }).default({ aktif: true, feeBagiMc: 10_000, likuiditasMinUsd: 40_000, umurMinMenit: 30, maksPantau: 10, jamPantau: 3 }),
    // GERBANG WALLET BAGUS (3 Okt 2026, boss: "kalau ada wallet2 tertentu bagus yang ada di dalamnya baru masuk ke early degen ... kecuali
    // dari badi. tetap masuk tapi harus dikasi keterangan"): token early hanya dikirim bila ≥ minWallet wallet roster (kv dompet_pilihan ∪
    // dompet_roster) ada di top trader/holder GMGN (holderLimit) atau beli terekam bot. Pilihan Badi tetap lolos dengan keterangan ⚪.
    // hitungTraderUtama = handle ber-vonis BAGUS lewat pengecualian pemilik (kolIkut / topTier.tambahan / pilihan boss) TANPA wallet bagus
    // terlihat di token ikut meloloskan (bawaan tidak: "berdasarkan penilaian2 tadi"). Kelas A / inti saja TIDAK pernah BAGUS (statistik).
    // Ditolak "tanpa wallet bagus" dicek ulang maks ulangMaks kali bila ada alpha baru ≥ ulangJedaMenit sesudahnya.
    // xRiset: semua kartu early (termasuk Badi tanpa wallet bagus) diantre riset X agen → kartu 𝕏 KOL DI X menyusul ke topik early
    // (maks xSusulanJam jam); baris early diambil pembaca X sesudah narasi/conviction.
    dompet: z.object({
      gerbang: z.boolean().default(true),
      minWallet: z.number().int().min(1).default(1),
      holderLimit: z.number().int().min(50).max(100).default(100),
      hitungTraderUtama: z.boolean().default(false),
      // 6 Okt 2026 (boss: "token dari trader inti ★ boleh masuk"): pemicu / pembeli 24 j yang trader inti (kv trader_inti) → LOLOS tanpa wallet bagus, kartu ⚠
      lolosTraderInti: z.boolean().default(true),
      ulangMaks: z.number().int().min(0).default(2),
      ulangJedaMenit: z.number().min(1).default(10),
      xRiset: z.boolean().default(true),
      xSusulanJam: z.number().min(0.5).default(3),
    }).default({ gerbang: true, minWallet: 1, holderLimit: 100, hitungTraderUtama: false, lolosTraderInti: true, ulangMaks: 2, ulangJedaMenit: 10, xRiset: true, xSusulanJam: 3 }),
  }).default({ aktif: true, chains: ["solana", "robinhood"], umurMaksMenit: 60, umurMaksMenitBadi: 0, tolakLabel: ["cepatJual", "sampah"], degentapeHanyaTopTier: true, maksCekPerTick: 8, maksKartuPerJam: 20, bendera: { freshMaks: 0.3, saldoMinSol: 0.2, pumpMaks: 3, churnSwapPerHolderJam: 5, churnVolMcMaks: 10, volMcTolak: 20, xAktif: true, xFollowerMin: 50 }, entry: { aktif: true, feeBagiMc: 10_000, likuiditasMinUsd: 40_000, umurMinMenit: 30, maksPantau: 10, jamPantau: 3 },
    dompet: { gerbang: true, minWallet: 1, holderLimit: 100, hitungTraderUtama: false, lolosTraderInti: true, ulangMaks: 2, ulangJedaMenit: 10, xRiset: true, xSusulanJam: 3 } }),
  // TOPIK 🏆 TOP TIER TRADER (23 Sep 2026, pemilik): semua beli pertama trader inti + KOL bagus → src2/belajar/topTier.ts.
  topTier: z.object({
    aktif: z.boolean().default(true),
    chains: z.array(z.string()).default(["solana", "robinhood", "bsc", "base"]),
    tambahan: z.array(z.string()).default([]),        // handle yang pemilik tambahkan manual
    keluarkan: z.array(z.string()).default([]),       // handle yang dikeluarkan walau masuk daftar lain
    pakaiRaporBagus: z.boolean().default(true),       // KOL berlabel ⭐bagus di rapor otomatis ikut masuk
    saringan: z.boolean().default(true),              // token yang gagal saringan pertama tidak dikirim
    maksKartuPerJam: z.number().int().min(1).default(20),
    // 3 Okt 2026 (boss: "top tier trader itu wallet bagus kalo beli"): hanya beli trader yang wallet-nya ada di roster wallet bagus
    // (kv dompet_pilihan ∪ dompet_roster, lewat fomo_wallet dipercaya / degentape wallet_chain) atau topTier.tambahan. false = perilaku lama.
    hanyaRoster: z.boolean().default(true),
  }).default({ aktif: true, chains: ["solana", "robinhood", "bsc", "base"], tambahan: [], keluarkan: [], pakaiRaporBagus: true, saringan: true, maksKartuPerJam: 20, hanyaRoster: true }),
  // AGEN FUNDAMENTAL (4 Okt 2026, boss: "Untuk token2 bagus yang di call. Bisa buat AI Agent untuk ini?") — belajar/fundamental.ts.
  // /fundamental <CA> + antrean otomatis dari kartu 🏆 TOP TIER (≤ maksPerJam, satu token per tick 60 dtk). Sumber gratis + NVIDIA NIM.
  fundamental: z.object({
    aktif: z.boolean().default(true),
    otomatisTopTier: z.boolean().default(true),
    chains: z.array(z.string()).default(["solana", "robinhood", "bsc", "base"]),
    maksPerJam: z.number().int().min(1).default(6),
    // 5 Okt 2026 (belajar/fundamentalPilih.ts): antre otomatis hanya MC ≥ mcMinUsd (kecuali pilihan boss); antrean > segarMenit dibuang
    mcMinUsd: z.number().min(0).default(50_000),
    segarMenit: z.number().int().min(10).default(90),
    otomatisKonfluensi: z.boolean().default(true),
    minKolConviction: z.number().int().min(1).default(3),   // kartu 💎 CONVICTION dengan ≥ N KOL → antre fundamental, prioritas tertinggi (boss 5 Okt)
    cacheJam: z.number().min(0).default(6),
    timeoutDetik: z.number().int().min(10).default(90),
    model: z.string().nullable().default(null),       // null = pembacaAlpha.model
  }).default({ aktif: true, otomatisTopTier: true, chains: ["solana", "robinhood", "bsc", "base"], maksPerJam: 6, mcMinUsd: 50_000, segarMenit: 90, otomatisKonfluensi: true, minKolConviction: 3, cacheJam: 6, timeoutDetik: 90, model: null }),
  // PAPAN BUKTI ROTASI MODAL (4 Okt 2026, peninjau Astra 20261004-bsc-prioritas) — belajar/papanRotasi.ts, job "papan-rotasi" 6 jam, /rotasi.
  // HANYA DATA RISET: DefiLlama gratis (TVL, stablecoin, volume DEX, harga native) BSC/Solana/Base + cohort BSC beku via DexScreener.
  // Bukan sinyal beli, tanpa kartu otomatis, tanpa live.
  papanRotasi: z.object({
    aktif: z.boolean().default(true),
    kohortHari: z.number().min(1).default(7),               // jendela token yang dipantau bot saat cohort dibekukan (sekali)
    kohortMaks: z.number().int().min(1).default(300),       // batas ukuran cohort (30 CA per panggilan DexScreener)
    jedaMs: z.number().int().min(1_200).default(1_200),     // jeda antar-permintaan (DefiLlama & DexScreener), berurutan
    shortlistMaks: z.number().int().min(1).default(8),
    minLikuiditasUsd: z.number().min(0).default(20_000),
    minVol24hUsd: z.number().min(0).default(20_000),
  }).default({ aktif: true, kohortHari: 7, kohortMaks: 300, jedaMs: 1_200, shortlistMaks: 8, minLikuiditasUsd: 20_000, minVol24hUsd: 20_000 }),
  // SINYAL CONVICTION (23 Sep 2026, pemilik) → topik 💎 CONVICTION grup GanCrypto. Lihat src2/belajar/conviction.ts.
  // Backtest 3–23 Sep (puncak 7 hari dari harga pengikut): averaging turun dalam Solana per token median 2,1×, ≥2× 59 %
  // (pembanding 1,6× / 37 %); Robinhood 1,7× / 43 % (1,5× / 33 %); BSC jelek → tidak dipakai.
  conviction: z.object({
    aktif: z.boolean().default(true),
    chains: z.array(z.string()).default(["solana", "robinhood"]),
    kolBagus: z.array(z.string()).default(["RugDalio", "cryptochi3f_", "SolSwizzle", "Tsukikage", "soby0x", "loganlim_x", "NotARandomUser", "m0f0", "sadcrissy", "SpicyPeruvian_"]),
    jendelaHari: z.number().min(1).default(14),            // riwayat alert per token yang dibaca
    minBeliAveraging: z.number().int().min(2).default(3),
    averagingMaksPct: z.number().min(1).max(100).default(50),
    konfluensiMenit: z.number().min(1).default(30),
    minKolKonfluensi: z.number().int().min(2).default(2),
    jedaKartuTokenMenit: z.number().min(1).default(60),     // kartu ulang token sama: sesudah jeda, KOL bertambah, atau averaging lebih dalam
    maksKartuPerJam: z.number().int().min(1).default(12),
    jedaUpdateMenit: z.number().min(1).default(5),
    // pemicu TRADER INTI (26 Sep 2026, pemilik): tiap beli trader_inti (minus uji.handleBlokir) + kolIkut → kartu conviction
    intiAktif: z.boolean().default(true),
    // 2 Okt 2026 (boss): conviction hanya dari trader KELAS A (kv trader_kelas, job trader-kelas); konfluensi = ≥ 2 kelas A dalam konfluensiAJam
    hanyaKelasA: z.boolean().default(true),
    konfluensiAJam: z.number().min(1).default(6),
    kolIkut: z.array(z.string()).default(["ResellCalendar", "rodotfun"]),
    maksKartuIntiPerJam: z.number().int().min(1).default(30),
    xRisetMinKol: z.number().int().min(1).default(2),     // riset X agen AI: ≥ 2 KOL berbeda beli …
    xRisetMinBeli: z.number().int().min(1).default(3),    // … atau total beli ≥ 3 ("lebih dari 2 kali beli")
    muteUser: z.array(z.string()).default(["globalsquad"]),  // username Telegram yang boleh /mute token di grup (tanpa @)          // kartu UPDATE (KOL tambah/jual, thesis baru) per token paling cepat tiap 5 mnt
    // PEMBELI BAGUS (3 Okt 2026, boss: "di conviction pun tidak ngawur semua masuk. banyak tulisan dibeli oleh xxxxx yang ga tau siapa itu"):
    // kandidat tanpa satu pun pembeli bervonis BAGUS (wallet roster / kelas A / inti F4 / kolIkut / pilihan pemilik) dalam 24 j berhenti SEBELUM
    // GMGN; 💎 hanya bila ≥ minPembeliBagus pembeli bagus (handle + wallet roster yang masih pegang); 1 pembeli → 🏆 TRADER hanya bila handle
    // pemicu punya wallet roster (traderTunggalHanyaRoster). kirimTidakLolos = kartu ⛔ tetap dikirim (bawaan tidak, termasuk trader inti).
    // kolBagusPerluA = pemicu "KOL terbukti beli ke-3" hanya untuk kelas A. batasSelisihGmgnPct = tanda ⚠ bila MC beli data kita ≠ GMGN.
    wajibPembeliBagus: z.boolean().default(true),
    minPembeliBagus: z.number().int().min(1).default(2),
    kirimTidakLolos: z.boolean().default(false),
    traderTunggalHanyaRoster: z.boolean().default(true),
    // 3 Okt 2026 (temuan peninjau): pengecualian traderTunggalHanyaRoster untuk trader inti F4 / kolIkut — perintah boss 26 Sep "Trader inti
    // 1x beli tetap masukkan … kalau dia nambah juga keluar lagi" belum dicabut. Kartu 🏆 diberi label ⚪ tanpa wallet roster; false = hilang.
    intiTanpaRosterTetapKirim: z.boolean().default(true),
    kolBagusPerluA: z.boolean().default(true),
    batasSelisihGmgnPct: z.number().min(0).default(25),
    maksPembeliLainTampil: z.number().int().min(0).default(6),
    saringan: z.object({
      botDegenMaks: z.number().default(0.7),                 // ALLINU (runner 100×): bot/degen 55 %, bundler 49 % → tetap lolos
      bundlerMaks: z.number().default(0.6),
      top10Maks: z.number().default(0.5),
      konsentrasiTop50Maks: z.number().default(0.45),        // kalibrasi perputaran bot 9 Sep
      feeSolPer10kMin: z.number().default(0.8),              // Ponyin; menolak hanya untuk new pair Solana
      // audit lilin 26 Sep (30 ditolak vs 33 lolos, 72 j): ditolak 47 % ≥2× / 20 % ≥5× vs lolos 27 % / 6 % → dua aturan ini jadi peringatan
      botDegenTolak: z.boolean().default(false),
      feeTolak: z.boolean().default(false),
    }).default({ botDegenMaks: 0.7, bundlerMaks: 0.6, top10Maks: 0.5, konsentrasiTop50Maks: 0.45, feeSolPer10kMin: 0.8, botDegenTolak: false, feeTolak: false }),
  }).default({ aktif: true, chains: ["solana", "robinhood"], kolBagus: ["RugDalio", "cryptochi3f_", "SolSwizzle", "Tsukikage", "soby0x", "loganlim_x", "NotARandomUser", "m0f0", "sadcrissy", "SpicyPeruvian_"],
    jendelaHari: 14, minBeliAveraging: 3, averagingMaksPct: 50, konfluensiMenit: 30, minKolKonfluensi: 2, jedaKartuTokenMenit: 60, maksKartuPerJam: 12, jedaUpdateMenit: 5, muteUser: ["globalsquad"], intiAktif: true, hanyaKelasA: true, konfluensiAJam: 6, kolIkut: ["ResellCalendar", "rodotfun"], maksKartuIntiPerJam: 30, xRisetMinKol: 2, xRisetMinBeli: 3,
    wajibPembeliBagus: true, minPembeliBagus: 2, kirimTidakLolos: false, traderTunggalHanyaRoster: true, intiTanpaRosterTetapKirim: true, kolBagusPerluA: true, batasSelisihGmgnPct: 25, maksPembeliLainTampil: 6,
    saringan: { botDegenMaks: 0.7, bundlerMaks: 0.6, top10Maks: 0.5, konsentrasiTop50Maks: 0.45, feeSolPer10kMin: 0.8, botDegenTolak: false, feeTolak: false } }),
  // PEREKAM DEGENTAPE (23 Sep 2026, MODE HANYA DATA): tape publik trade wallet yang dilacak degentape.com
  // (±1.046 wallet, semua chain) — REST GET https://degentape.com/api/tape?chains=...&limit=300&window=30d,
  // polling (bukan WebSocket, lebih sederhana & andal). Kolektor src2/collectors/degentape.ts, tabel dt_tape
  // (migrasi 112), masuk buku_call sumber='degentape' lewat bukuCallTick (kursor sendiri).
  degentape: z.object({
    aktif: z.boolean().default(true),
    chains: z.array(z.string()).default(["solana", "robinhood"]),
    pollDetik: z.number().int().min(5).default(20),
  }).default({ aktif: true, chains: ["solana", "robinhood"], pollDetik: 20 }),
  // VARIAN LIVE TJ — TANGGA KOL Lord Jewawut dengan uang nyata (25 Sep 2026). Modul src2/dagang/liveTj.ts, job "live-tj" (60 dtk),
  // migrasi 148, uji src2/alat/uji-tangga-live.ts, CLI keluar manual: src2/alat/tangga-kol.ts keluar <ca>. BAKU MATI DI SEMUA LAPISAN:
  // beli hanya bila tanggaLive.aktif && gmgnTrade.aktif (tidak dijeda) && chain ∈ tanggaLive.chains ∩ gmgnTrade.chains && !konfirmasi,
  // dan saat MODE HANYA DATA aktif: "TJ" di hanyaData.varianIzin DAN "live-tj" di hanyaData.jobIzin (keduanya kosong di bawaan).
  // Masuk: level paper tangga_kol baru TERISI → beli porsi level × modalTjUsd (bawaan $20 → $2/$4/$14), satu kali per level,
  // anti-kejar: batal bila MC saat eksekusi > level × antiKejarKali; total USD masuk per token ≤ modalTjUsd. Keluar (exitMode):
  // "resistance" (bawaan) jual sepotong di zona resistance 4H, bag inti disimpan; "modalDulu"/"semua" = mode lama. TANPA stop loss;
  // horizon hari → hanya notifikasi nilai ulang (tidak dijual otomatis).
  // DOMPET SWING PEMENANG (25 Sep 2026, belajar/swingPemenang.ts): pantau beli/jual dompet pemenang tipe swing S/R di rh_swap →
  // swing_sinyal + kartu info saat mereka BELI. Tanpa eksekusi. Daftar dompet di kv "swing_pemenang_daftar".
  swingPemenang: z.object({
    aktif: z.boolean().default(true),
    kirimKartu: z.boolean().default(true),
    jedaKartuJam: z.number().min(0).default(6),
    maksKartuPerJam: z.number().int().min(1).default(6),
  }).default({ aktif: true, kirimKartu: true, jedaKartuJam: 6, maksKartuPerJam: 6 }),
  // DOMPET PEMENANG PEGANG LAMA (26 Sep 2026, belajar/pemenangLama.ts): HANYA DATA — GMGN top trader token Solana/Robinhood
  // yang puncaknya ≥ kelipatanMin × harga call/alert pertama kita (hariMundur terakhir) → dompet_pemenang_token; /pemenang.
  // Tanpa posisi & tanpa kartu. Job "pemenang-lama" tiap 30 mnt; di MODE HANYA DATA wajib ada di hanyaData.jobIzin config SERVER.
  pemenangLama: z.object({
    aktif: z.boolean().default(true),
    maksTokenPerPutaran: z.number().int().min(1).default(20),
    ambilUlangJam: z.number().min(1).default(24),
    kelipatanMin: z.number().min(1).default(5),
    hariMundur: z.number().min(1).default(14),
  }).default({ aktif: true, maksTokenPerPutaran: 20, ambilUlangJam: 24, kelipatanMin: 5, hariMundur: 14 }),
  // NILAI DOMPET PER CHAIN (3 Okt 2026, belajar/nilaiDompetChain.ts, metode NILAI-POSISI-1): job "nilai-dompet-chain" tiap 120 dtk,
  // ≤ 1 wallet per tick (urutan: pilihan boss → trader conviction utama → roster Fomo → INSIDER/ALPHA/pembeli-dasar). Per wallet: SATU
  // daftar holdings jendela 40 hari (urut last_active, berhenti di batas 40 hari; token lebih tua tidak dihitung), tanpa kejadian per token. jedaMs = jeda minimal antar panggilan GMGN modul ini. Vonis
  // UNTUNG yang belum kedaluwarsa = SATU-SATUNYA "wallet bagus" untuk kartu Telegram, /cek dan tab Wallet. Di MODE HANYA DATA wajib ada
  // di hanyaData.jobIzin config SERVER. (relayerFomo BELI-SENDIRI-3 dihapus: transfer masuk ber-modal = perolehan; sampah = tak likuid tanpa bukti pasar.)
  nilaiDompet: z.object({
    aktif: z.boolean().default(true),
    jedaMs: z.number().int().min(2_000).default(30_000), // 30 dtk (3 Okt: 10 dtk tetap memicu RATE_LIMIT_BANNED pada jalur bertanda tangan bersama beban bot)
  }).default({ aktif: true, jedaMs: 30_000 }),
  // PENCARIAN X lewat API (26 Sep 2026, belajar/xBuzz.ts) — OPSI; jalur utama cek X = RISET AGEN AI di browser (belajar/xRiset.ts,
  // antrean x_riset_antre, CLI alat/x-riset.ts, kartu 𝕏 RISET X menyusul). Penyedia bawaan "tidak" = tanpa akses API. twitterapi = api.twitterapi.io
  // advanced_search (header X-API-Key); socialdata = api.socialdata.tools/twitter/search (Bearer). Adapter BELUM DIUJI dengan
  // kunci nyata. RAHASIA: kunci TIDAK pernah dicetak/di-log. maksPanggilanHari = batas permintaan HTTP per hari (WIB), cache 5 mnt/query.
  xCari: z.object({
    penyedia: z.enum(["tidak", "twitterapi", "socialdata"]).default("tidak"),
    kunci: z.string().default(""),
    maksPanggilanHari: z.number().int().min(0).default(300),
    maksHalaman: z.number().int().min(1).max(5).default(1),
  }).default({ penyedia: "tidak", kunci: "", maksPanggilanHari: 300, maksHalaman: 1 }),
  // NARASI MELEDAK (26 Sep 2026, belajar/narasiMeledak.ts): klaster katalis besar (≥ minToken token baru simbol sama dalam
  // jendelaMenit, atau klaster ber-URL status tokoh) → cari PEMIMPIN LINTAS CHAIN (token lama/besar, bukan tiruan) → kartu ke TOPIK
  // CONVICTION (notifyPipa) + catat narasi_kartu (paper $10 dinilai lilin, tanpa posisi/uang) + antre riset X. HANYA DATA & KARTU.
  // Job narasi-meledak juga mengirim kartu 𝕏 RISET X yang hasilnya sudah masuk (tidak tergantung saklar aktif di bawah).
  narasiMeledak: z.object({
    aktif: z.boolean().default(true),
    minToken: z.number().int().min(2).default(5),
    jendelaMenit: z.number().int().min(10).default(60),
    jedaKartuJam: z.number().min(1).default(6),        // satu kartu 'baru' per narasi per jendela ini
    jedaUpdateMenit: z.number().int().min(1).default(15),
    maksKartuPerJam: z.number().int().min(1).default(6),
    maksInfoPerTick: z.number().int().min(0).default(8),   // panggilan GMGN token info (penyegar MC/holder/likuiditas)
    maksNilaiPerTick: z.number().int().min(0).default(3),  // kartu yang dinilai lilin per tick (2 panggilan GMGN/kartu)
  }).default({ aktif: true, minToken: 5, jendelaMenit: 60, jedaKartuJam: 6, jedaUpdateMenit: 15, maksKartuPerJam: 6, maksInfoPerTick: 8, maksNilaiPerTick: 3 }),
  tanggaLive: z.object({
    aktif: z.boolean().default(false),
    modalTjUsd: z.number().min(1).default(20),                                   // modal TOTAL per token (dibagi porsi level)
    chains: z.array(z.enum(["solana", "bsc", "base", "robinhood", "arc"])).default(["robinhood", "solana"]),
    maksTokenAktif: z.number().int().min(1).default(5),                           // token dengan posisi TJ terbuka (level 2–3 menambah, tidak dihitung baru)
    tpX: z.number().min(1.1).default(3),                                          // jual semua di tpX × rata-rata tertimbang
    antiKejarKali: z.number().min(1).default(1.05),                               // MC saat eksekusi > level × ini → level batal
    maksUmurIsiMenit: z.number().min(1).default(30),                              // level terisi lebih lama dari ini (mis. saat live mati) → tidak dibeli
    horizonHari: z.number().min(1).default(14),                                   // lewat → notifikasi nilai ulang sekali (TIDAK dijual)
    // Solana: "gmgn" (wallet GMGN) | "jupiter" (wallet sendiri, kunci & setelan gmgnTrade.cv.jupiter) | "jupiter-simulasi" (tanpa kirim).
    // Level tambahan selalu memakai eksekutor posisi yang sudah ada. Chain EVM selalu GMGN.
    eksekutorSolana: z.enum(["gmgn", "jupiter", "jupiter-simulasi"]).default("gmgn"),
    // EXIT (exitMode):
    //  "resistance" (BAWAAN sejak 25 Sep malam, cara Jewawut di grafik PONS: jual di resistance, berulang, bag inti ditahan):
    //     zona RESISTANCE = di ATAS close lilin (resolusiSr, bawaan 1H sejak 25 Sep malam — "support pakai 1 jam saja") terakhir
    //     yang sudah tutup (resistanceDiAtas, sama dengan simulator & backtest; belajar/levelSupport.ts + zonaSr.ts, dihitung ulang
    //     paling sering tiap SR_SEGAR_MS per posisi — liveTj.ts: 15 mnt untuk 1H, 1 jam untuk 4H), di atas rata-rata tertimbang ×
    //     minUntungResistanceX, tidak bertumpang dengan level tangga posisi itu; harga menyentuh zona (≥ batas bawah) dua tick
    //     berturut dan untung BERSIH potongan > 0 (gas nyata dari live_trades) → jual porsiJualResistance dari SISA, sekali per zona
    //     per posisi (buku besar live_trades); berhenti menjual bila sisa ≤ bagIntiMin × PUNCAK jumlah token yang pernah dipegang.
    //     Level tangga yang belum terisi TIDAK ditutup (Jewawut menambah lagi di support); total USD masuk per token ≤ modalTjUsd.
    //     ⚠ DATA YANG MELAWAN (pemilik memutuskan): backtest aturan ini pada kartu conviction Solana — populasi uji $20 —
    //     (docs/riset/skrip/support-zona-bt/HASIL.md): RES (25 % sisa per resistance, bag inti 44 %) KALAH dari E3 ("semua" 3×).
    //     Masuk zona, in-sample per modal terpakai: RES −22,8 % vs E3 +11,7 %; CI90 zona+RES per modal penuh [−5,0 %; −1,7 %]
    //     (negatif); di holdout RES lebih buruk dari E3 untuk semua cara masuk; rata-rata RES yang positif (masuk penuh +142 %)
    //     hanya dari 2 token (tanpa 2 terbaik −21,4 %). Aturan yang DIPASANG ini diuji PERSIS (varian RESLIVE, HASIL.md bagian
    //     tambahan 25 Sep 21:58): zona+RESLIVE in-sample −3,7 % CI90 [−7,0; −0,8] (per modal terpakai −26,0 % vs E3 +11,7 %),
    //     holdout −3,4 % CI90 [−6,3; −1,0] vs E3 +1,0 % — tidak lebih baik dari RES. HASIL-SR-SWING.md §6.2 menyarankan jalur TJ
    //     memakai "modalDulu", bukan S/R. Bawaan "resistance" = keputusan direktur atas perintah pemilik (cara Jewawut), BUKAN data.
    //     81 % kartu conviction tidak punya zona support 4H (tidak dibeli sama sekali).
    //  "modalDulu" (25 Sep, pemilik: "dia profit, kamu bilang rugi"): jual porsiModalDulu di modalDuluX × rata-rata (QUBIT: jual
    //     modal di 2,6×), sisa (moonbag) di moonbagX × (PONS: TP bertahap sampai limit 1B, INDEX 8,9M → 76M).
    //  "semua": perilaku lama (jual semua di tpX). Semua mode TANPA SL (drawdown 40–60 % sebelum lari adalah pola normal).
    exitMode: z.enum(["resistance", "modalDulu", "semua"]).default("resistance"),
    modalDuluX: z.number().min(1.1).default(2),
    porsiModalDulu: z.number().min(0.05).max(0.95).default(0.5),
    moonbagX: z.number().min(1.5).default(10),
    // Data exit 48 dompet pemenang (GMGN wallet_activity, 423 episode jual = jual dalam 12 jam; riset direktur 25 Sep malam, dompet
    // di docs/riset/metode-trader/pemenang-entry-exit-25sep.md): per episode median menjual 6 % bag (p25 2 %, p75 26 %), hanya 13 %
    // episode jual habis, sisa bag akhir median 44 % dari puncak. Potongan 0,25 = p75 data (26 %) dibulatkan ke nilai yang SUDAH
    // di-backtest (support-zona-bt jualFraksi 0,25), BUKAN median 6 %: posisi uji $10–20 terlalu kecil — potongan 6 % (≈ $0,6–1,2)
    // habis dimakan biaya swap/gas/slippage (liveTj kini juga menahan potongan yang untung bersihnya ≤ 0 menurut gas nyata).
    porsiJualResistance: z.number().min(0.01).max(0.95).default(0.25),               // batas 0,95 = sama dengan porsiModalDulu (jual sebagian, bukan keluar)
    bagIntiMin: z.number().min(0).max(0.99).default(0.44),                          // median sisa bag pemenang (44 % dari puncak jumlah token)
    // TIMEFRAME S/R (25 Sep malam, perintah pemilik "support pakai 1 jam saja"): resolusi lilin untuk zonaSr (support & resistance),
    // dipakai levelSupport.ts (level tangga) & liveTj.ts (exit resistance). "1h" = bawaan; "4h" = perilaku lama (masih dipakai uji).
    resolusiSr: z.enum(["1h", "4h"]).default("1h"),
    // Jumlah lilin lookback (bukan hari): 150 lilin = rekomendasi HASIL-SR-SWING.md §6 (semula 25 hari × lilin 4H = 150 lilin;
    // hari lookback sesungguhnya = lookbackLilinSr × resolusiSr, jadi 150 lilin 1H ≈ 6,25 hari — lebih pendek dari 25 hari lilin 4H).
    lookbackLilinSr: z.number().int().min(20).default(150),
    // Resistance yang dipakai untuk jual harus di atas rata-rata tertimbang × ini. ASAL-USUL 1 = spesifikasi direktur ("di atas
    // rata-rata"), BELUM DI-BACKTEST persis: backtest RES tidak punya saringan rata-rata, RES+ memakai 1,25 (minUntung sim-sr-swing)
    // dan hasilnya ≈ RES atau lebih buruk. Biaya ditangani terpisah (untung bersih potongan > gas nyata), bukan lewat angka ini.
    minUntungResistanceX: z.number().min(1).default(1),
    // UJI $20 PEMILIK (25 Sep 2026, "pakai conviction dan support"): kartu CONVICTION di chain ini otomatis menjadi baris tangga_kol
    // (sumber "conviction", berlaku 7 hari). Level = ZONA SUPPORT grafik 4H (belajar/levelSupport.ts; revisi 25 Sep malam — level
    // 1× / 0,7× / 0,5× MC kartu adalah karangan dan DIHAPUS), porsi 10/20/70 dari pemilik untuk 3 zona; 2 zona → 30/70 dan 1 zona →
    // 100 = ASUMSI peneliti (bukan dari pemilik, belum diputuskan — tanggaKol.ts porsiDca). Tanpa zona support = tanpa tangga.
    // PnL live nyata bisa dibandingkan dengan penilaian sistem untuk token yang sama. Kosong = mati.
    dariConvictionChains: z.array(z.enum(["solana", "bsc", "base", "robinhood", "arc"])).default([]),
  }).default({ aktif: false, modalTjUsd: 20, chains: ["robinhood", "solana"], maksTokenAktif: 5, tpX: 3, antiKejarKali: 1.05, maksUmurIsiMenit: 30, horizonHari: 14, eksekutorSolana: "gmgn", exitMode: "resistance", modalDuluX: 2, porsiModalDulu: 0.5, moonbagX: 10, porsiJualResistance: 0.25, bagIntiMin: 0.44, resolusiSr: "1h", lookbackLilinSr: 150, minUntungResistanceX: 1, dariConvictionChains: [] }),
  // VARIAN BDY — IKUTI PILIHAN BADIDOYO (pemilik grup MEMEBADI), 26 Sep 2026, aturan PEMILIK (jangan diubah/ditambah angka lain).
  // Modul src2/dagang/bdy.ts, job "bdy" (20 dtk), migrasi 150, uji src2/alat/uji-bdy.ts, replay src2/alat/bdy-susul.ts.
  //   SUMBER: CA Solana yang ditempel `pengirim` di topik "CA grade A", ATAU kartu TokenScan "First Call by mrbadidoyo @ <MC>" di
  //     topik itu. Satu posisi per token (pilihan pertama). Acuan = MC First Call bila ada, kalau tidak MC saat pesan.
  //   MASUK (modeMasuk di bawah): segera (market) saat pesan terbaca; anti-kejar live = mekanisme beliLive yang sudah ada (mcapMaksUsd = MC acuan ×
  //     (1 + gmgnTrade.antiKejarPct/100), tidak melebihi gmgnTrade.mcapMaksMasukUsd).
  //   KELUAR: ≥ 2× harga masuk (rata-rata) → jual 50 %; sesudahnya sisa (moonbag) jual habis bila harga ≤ harga masuk (SL impas); pesan
  //     badidogbot "END OF RUN" dengan CA yang sama → jual habis kapan pun. TANPA SL lain, TANPA time stop. Keputusan harga = dua
  //     bacaan berturut.
  //   PAPER (aktif, bawaan NYALA): modalUsd tiap pilihan, tanpa batas terbuka. LIVE (liveAktif, bawaan MATI): hanya bila liveAktif &&
  //     "BDY" di hanyaData.varianIzin && "bdy" di hanyaData.jobIzin (MODE HANYA DATA) && gmgnTrade.aktif && solana di gmgnTrade.chains;
  //     maks maksTerbuka posisi live terbuka. Dinyalakan HANYA oleh pemilik lewat tombol /bdy on.
  // 🐦‍🔥 PHOENIX (5 Okt 2026, boss) — belajar/phoenix.ts, job "phoenix" 30 dtk: CA dari grup chats (dibaca lewat telegram.chatCatatSaja)
  // → kartu token-mati-bangkit di topik phoenix + buku_call sumber "phoenix" (hasil diukur). Hanya data.
  phoenix: z.object({
    aktif: z.boolean().default(true),
    chats: z.array(z.string()).default(["sambelikanlabs"]),
    topik: z.string().default("phoenix"),
    dedupJam: z.number().min(0).default(12),
  }).default({ aktif: true, chats: ["sambelikanlabs"], topik: "phoenix", dedupJam: 12 }),
  // 📈 PERFORMA SINYAL (5 Okt 2026, boss: tampilkan performa scan bot seperti AWS GMGN Signals) — belajar/performaSinyal.ts, job
  // "performa-sinyal" 30 dtk: kartu sinyal pertama per CA (24 jam) → harga sinyal / puncak / kini, tonggak 2×–100×, TOP 10. topikTonggak "" =
  // tanpa kartu Telegram (web + API saja); isi nama topik pipa (mis. "conviction") untuk kartu tonggak ≥ tonggakMinKartu. Hanya data.
  performaSinyal: z.object({
    aktif: z.boolean().default(true),
    jenis: z.array(z.string()).default(["early", "call_badi", "top_tier", "top_tier_lain", "conviction", "conviction_lain", "konfluensi", "konfluensi_top", "narasi", "pemimpin_bangkit", "elit_global", "phoenix", "test_inti", "test_inti2"]),
    topikTonggak: z.string().default(""),
    tonggakMinKartu: z.number().int().min(2).default(5),
  }).default({ aktif: true, jenis: ["early", "call_badi", "top_tier", "top_tier_lain", "conviction", "conviction_lain", "konfluensi", "konfluensi_top", "narasi", "pemimpin_bangkit", "elit_global", "phoenix", "test_inti", "test_inti2"], topikTonggak: "", tonggakMinKartu: 5 }),
  // 🧪 TEST TRADER INTI (7 Okt 2026, boss) — belajar/traderUji.ts, job "trader-uji" 60 dtk: beli pertama CALON trader inti (kv trader_uji, bawaan
  // handle di bawah) → kartu 🧪 + PENDUKUNG (trader lain yang juga beli). Diukur di tab Performa (jenis test_inti). Hanya data.
  traderUji: z.object({
    aktif: z.boolean().default(true),
    handle: z.array(z.string()).default(["Pasterniq", "The__Solstice", "NachSOL", "Samisa_btc", "pointfarmcap", "justtesting", "PoorGoat_", "change", "Juicycooks", "wrld_sol", "Dxranteth", "0xdetweiler", "MEADGod", "cryptojuggler3"]),
    topik: z.string().default("ujiInti"),
    maksKartuPerJam: z.number().int().min(1).default(20),
  }).default({ aktif: true, handle: ["Pasterniq", "The__Solstice", "NachSOL", "Samisa_btc", "pointfarmcap", "justtesting", "PoorGoat_", "change", "Juicycooks", "wrld_sol", "Dxranteth", "0xdetweiler", "MEADGod", "cryptojuggler3"], topik: "ujiInti", maksKartuPerJam: 20 }),
  // 🧪² TEST TRADER INTI 2 (8 Okt 2026, boss: "cari di fomo yang follower di atas 18 ribu, walletnya masukan ke test trader inti 2") —
  // sama dengan traderUji tetapi daftar kv `trader_uji2` (trader Fomo > 18rb follower, bukan inti/test 1; wallet resmi dari kartu copyfomo
  // di kv `trader_uji2_wallet`), job "trader-uji2", jenis kartu test_inti2. Topik ujiInti2; selama topik itu belum dipasang → topik ujiInti.
  traderUji2: z.object({
    aktif: z.boolean().default(true),
    handle: z.array(z.string()).default([]),
    topik: z.string().default("ujiInti2"),
    maksKartuPerJam: z.number().int().min(1).default(20),
  }).default({ aktif: true, handle: [], topik: "ujiInti2", maksKartuPerJam: 20 }),
  // 🤝 KONFLUENSI TOP TRADER (5 Okt 2026, boss: "konfluensi top trader … di pin di group … buatkan group 1 lagi di sinyal terbaru") —
  // belajar/konfluensiTop.ts, job "konfluensi-top" 60 dtk: ≥ minTrader top trader (★ trader inti ∪ tambahan) beli CA yang sama dalam
  // jamJendela (alert copyfomo, semua chain) → kartu di topik + pesan daftar TER-PIN di topik itu (diedit, ≥ editJedaDetik antar edit). Hanya data.
  // 📳 ALARM HP (12 Okt 2026, boss): kartu awal top tier / conviction / konfluensi top → aplikasi ntfy prioritas 5 (getar + bunyi keras)
  alarmHp: z.object({
    aktif: z.boolean().default(false),
    server: z.string().default("https://ntfy.sh"),
    topik: z.string().default(""),
    prioritas: z.number().int().min(1).max(5).default(5),
    jenis: z.array(z.string()).default(["top_tier", "conviction", "konfluensi_top"]),
  }).default({ aktif: false, server: "https://ntfy.sh", topik: "", prioritas: 5, jenis: ["top_tier", "conviction", "konfluensi_top"] }),
  // 📳 26 Okt 2026 (boss): beli wallet RH pilihan → ntfy (topik alarmHp.topik). cepat/alarmWalletRh.ts, job "alarm-wallet-rh".
  alarmWalletRh: z.object({
    aktif: z.boolean().default(true),
    intervalDetik: z.number().int().min(2).default(3),
    minUsd: z.number().min(0).default(5), // 26 Okt boss: alert hanya beli ≥ $5
    prioritas: z.number().int().min(1).max(5).default(5),
    wallet: z.array(z.object({ alamat: z.string(), label: z.string() })).default([
      { alamat: "0x0fc735ce54de29d20aedef289e9f0c1551de2608", label: "RH scalper 0fc7" },
      { alamat: "0xa8603745beb925370089ec2af4e220d239b17466", label: "RH WR 60" },
      { alamat: "0x0691aacf572a4b5ccf2bdf8e58e0c8f7fdb912f2", label: "RH 0691" },
      { alamat: "0xb43d2bd7364fb4e222fec81dbd6df602e84323c8", label: "RH cuan" },
      { alamat: "0x76caddc13621f215a4043cb193f61f1ec971847a", label: "Sachi" },
      { alamat: "0x2f2f3da70d420b6a68d3dca5b1d71ad0c108c185", label: "RH 2f2f" },
      { alamat: "0x7f7c73aad4d210ec65bccb341df090cd63d49aaa", label: "RH 7f7c" },
      { alamat: "0x6e0950bb553820c294fe31dc2d6a6e68a56f5c3d", label: "RH good tech" },
    ]),
  }).default({ aktif: true, intervalDetik: 3, minUsd: 5, prioritas: 5, wallet: [
    { alamat: "0x0fc735ce54de29d20aedef289e9f0c1551de2608", label: "RH scalper 0fc7" },
    { alamat: "0xa8603745beb925370089ec2af4e220d239b17466", label: "RH WR 60" },
    { alamat: "0x0691aacf572a4b5ccf2bdf8e58e0c8f7fdb912f2", label: "RH 0691" },
    { alamat: "0xb43d2bd7364fb4e222fec81dbd6df602e84323c8", label: "RH cuan" },
    { alamat: "0x76caddc13621f215a4043cb193f61f1ec971847a", label: "Sachi" },
    { alamat: "0x2f2f3da70d420b6a68d3dca5b1d71ad0c108c185", label: "RH 2f2f" },
    { alamat: "0x7f7c73aad4d210ec65bccb341df090cd63d49aaa", label: "RH 7f7c" },
    { alamat: "0x6e0950bb553820c294fe31dc2d6a6e68a56f5c3d", label: "RH good tech" },
  ] }),
  konfluensiTop: z.object({
    pakaiTape: z.boolean().default(false), // 12 Okt 2026: tape RH tidak andal per trader (tx dibagi banyak handle)
    aktif: z.boolean().default(true),
    tambahan: z.array(z.string()).default(["rodotfun", "cryptojuggler3"]),
    minTrader: z.number().int().min(2).default(2),
    jamJendela: z.number().min(1).max(168).default(24),
    topik: z.string().default("konfluensiTop"),
    editJedaDetik: z.number().min(0).default(60),
  }).default({ pakaiTape: false, aktif: true, tambahan: ["rodotfun", "cryptojuggler3"], minTrader: 2, jamJendela: 24, topik: "konfluensiTop", editJedaDetik: 60 }),
  // KARTU 📣 CALL BADI (5 Okt 2026, boss: "boleh call badi masuk early") — belajar/callBadi.ts, job "call-badi" 30 dtk. Hanya data.
  callBadi: z.object({
    aktif: z.boolean().default(true),
    topik: z.string().default("early"),
    dedupJam: z.number().min(0).default(6),
  }).default({ aktif: true, topik: "early", dedupJam: 6 }),
  bdy: z.object({
    aktif: z.boolean().default(true),
    liveAktif: z.boolean().default(false),
    modalUsd: z.number().min(1).default(15),
    maksTerbuka: z.number().int().min(1).default(2),
    pengirim: z.array(z.string()).default(["anggota#ba34f5"]),
    // MODE MASUK (tambahan pemilik 26 Sep: "dia ada penentu support dan penentu entry teknikal hammer dan volume"; berlaku paper & live,
    // dibekukan per pilihan saat pilihan terbaca):
    //   "langsung"   = modal penuh market saat pilihan terbaca.
    //   "duaLangkah" = PANDUAN RESMI badidog (grup, 25 Sep 16:00): Entry 1 = 1/3 modal saat pilihan terbaca (tiket); Entry 2 = 2/3 modal
    //     HANYA bila lilin 1 m yang SUDAH TUTUP: low di zona 5–20 % di bawah acuan, HAMMER (sumbu bawah ≥ 2× badan), volume ≥ 1,5×
    //     rata-rata — ATAU badidogbot memposting "ZONA ENTRI KONFIRMASI" untuk CA itu. Harga tembus −20 % dari acuan TANPA konfirmasi
    //     → jual Entry 1 (cut), selesai (tidak average down). Exit sesudahnya sama (terhadap harga masuk RATA-RATA).
    modeMasuk: z.enum(["langsung", "duaLangkah"]).default("duaLangkah"),
    // Jumlah lilin 1 m SEBELUM lilin yang dinilai (sejak pilihan) untuk "rata-rata volume" syarat Entry 2. PILIHAN DESAIN, BUKAN DARI
    // PANDUAN (panduan tidak menyebut panjang rata-rata); sensitivitas 10/20/30 di src2/alat/bdy-susul.ts.
    volRataLilin: z.number().int().min(1).default(20),
    // MODE LEVEL (27 Sep 2026, boss — ALX): CA polos Badidoyo → tunggu pesan level entri (≤ tungguLevelJam), masuk penuh hanya pada
    // reaksi hammer + volume di zona level (≤ tungguReaksiJam sesudah pesan level). Pilihan 👍 / First Call tidak berubah.
    tungguLevel: z.boolean().default(true),
    tungguLevelJam: z.number().min(0.5).default(6),
    tungguReaksiJam: z.number().min(0.5).default(12),
  }).default({ aktif: true, liveAktif: false, modalUsd: 15, maksTerbuka: 2, pengirim: ["anggota#ba34f5"], modeMasuk: "duaLangkah", volRataLilin: 20, tungguLevel: true, tungguLevelJam: 6, tungguReaksiJam: 12 }),
  dashboard: z.object({
    port: z.number().int().default(8787),
    // "127.0.0.1" = hanya laptop/terowongan SSH. "0.0.0.0" = terbuka di IP server —
    // HANYA diizinkan bila kataSandi diisi (dashboard punya tombol Setuju proposal).
    host: z.string().default("127.0.0.1"),
    pengguna: z.string().nullable().default(null),
    kataSandi: z.string().nullable().default(null),
    // 5 Okt 2026: alamat publik dashboard untuk tautan di Telegram / Cek CA (dulu IP tetap http://162.243.55.229:8787 di cekToken.ts)
    urlPublik: z.string().default("https://0xalpha.space"),
  }),
  // API LUAR (5 Okt 2026, boss: "aku butuh api untuk appsku yang lain") — dashboard/apiLuar.ts, /api/luar/v1/*: HANYA BACA, kunci API
  // (bukan login dashboard). Kunci dibuat/dicabut pemilik lewat Telegram /apikey; yang disimpan hanya sha256-nya. Docs: docs/API-LUAR.md.
  apiLuar: z.object({
    aktif: z.boolean().default(true),
    kunci: z.array(z.object({ nama: z.string(), hash: z.string(), dibuat: z.number() })).default([]),
    batasPerMenit: z.number().int().min(1).default(120),     // per kunci, semua endpoint
    batasCekBaruPerJam: z.number().int().min(0).default(30), // Cek CA yang benar-benar memanggil GMGN/DexScreener (cache ≤ 60 dtk gratis)
    maksAliran: z.number().int().min(0).default(10),         // sambungan SSE /aliran serentak
  }).default({ aktif: true, kunci: [], batasPerMenit: 120, batasCekBaruPerJam: 30, maksAliran: 10 }),
  sumberData: z.object({
    cryptoPanicApiKey: z.string().nullable().default(null),
    gmgnData: z.boolean().default(true),
    gmgnApiKey: z.string().nullable().default(null),
    birdeyeApiKey: z.string().nullable().default(null),
    rssFeeds: z.array(z.string()).default([]),
  }),
});

export type Config = z.infer<typeof ConfigSchema>;

let current: Config | null = null;
const listeners: Array<(c: Config) => void> = [];

export function loadConfig(): Config {
  if (!fs.existsSync(CONFIG_PATH)) {
    fs.copyFileSync(DEFAULT_CONFIG_PATH, CONFIG_PATH);
  }
  const raw = JSON.parse(fs.readFileSync(CONFIG_PATH, "utf8"));
  current = ConfigSchema.parse(raw);
  return current;
}

export function getConfig(): Config {
  if (!current) return loadConfig();
  return current;
}

export function saveConfig(next: Config): Config {
  const parsed = ConfigSchema.parse(next);
  fs.writeFileSync(CONFIG_PATH, JSON.stringify(parsed, null, 2), "utf8");
  current = parsed;
  for (const fn of listeners) fn(parsed);
  return parsed;
}

export function onConfigChange(fn: (c: Config) => void): void {
  listeners.push(fn);
}

// Setelan screener efektif untuk satu chain: nilai global ditimpa nilai perChain.
export type ScreenerEfektif = Config["screener"];

export function screenerFor(chain: string): ScreenerEfektif {
  const cfg = getConfig();
  const khusus = cfg.screener.perChain[chain];
  return khusus ? { ...cfg.screener, ...khusus } : cfg.screener;
}

export function ensureDataDirs(): void {
  for (const dir of [DATA_DIR, LOG_DIR]) {
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  }
}
