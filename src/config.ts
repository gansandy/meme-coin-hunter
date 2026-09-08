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
  telegram: z.object({
    botToken: z.string().default(""),
    chatId: z.number().default(0),
    jamLaporanHarian: z.number().int().min(0).max(23).default(21),
    // Kredensial MTProto (my.telegram.org) — BUKAN untuk bot ini, melainkan untuk
    // membaca grup/channel sinyal sebagai akun biasa. Bot API tidak bisa ikut
    // membaca grup yang tidak mengundangnya. Disimpan di sini agar siap dipakai.
    apiId: z.number().default(0),
    apiHash: z.string().default(""),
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
  dewanAi: z.object({
    aktif: z.boolean().default(false),
    nvidiaApiKey: z.string().nullable().default(null),
    minSetuju: z.number().int().min(1).default(2),
    // Kalau SEMUA model AI error (API down), apakah sinyal tetap boleh lolos?
    // Default false: lebih baik melewatkan peluang daripada masuk tanpa pemeriksa.
    lolosSaatDewanMati: z.boolean().default(false),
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
  }),
  dashboard: z.object({
    port: z.number().int().default(8787),
  }),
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
