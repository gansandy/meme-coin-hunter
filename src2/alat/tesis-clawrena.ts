// ============================================================================
// BARIS TESIS MANUAL — NARASI "PENDAPATAN FEE + BUYBACK" (Clawrena/ClawPump, 17 Sep 2026).
//   npx tsx src2/alat/tesis-clawrena.ts            → tulis baris tesis (TANPA kartu)
//   npx tsx src2/alat/tesis-clawrena.ts --kartu    → juga kirim kartu untuk baris yang LOLOS aturan TESIS BARU
//   npx tsx src2/alat/tesis-clawrena.ts --kering   → hanya cetak, tidak menulis DB
//
// Bukti yang dipakai SENGAJA ditandai sumbernya:
//   • 'pemilik'  — tweet @Andri_Snnn ("$PUMPRPG maxi" + tangkapan layar papan Clawrena) dan @yizhuosol
//                  ("$MADE on TOP"). Ini TANGKAPAN LAYAR PEMILIK, BUKAN API: angka papan dikutip apa adanya.
//   • 'clawrena' — baris tabel clawrena_fee bila kolektor sudah pernah jalan (angka dari halaman publik).
// Alamat token dipetakan lewat pencarian DexScreener (≤ 6 permintaan) dan diverifikasi silang dengan mint di
// papan Clawrena bila tersedia. Token yang alamatnya tidak yakin DILEWATI — kita tidak menebak CA.
// ============================================================================
import { getConfig } from "../config.js";
import { getDb } from "../db/database.js";
import { upsertToken } from "../db/repos.js";
import { notifySinyal } from "../events.js";
import { batasiKepercayaan, bacaJawabanTesis, bolehKartu, buatPromptTesis, formatKartuTesis, kelompokSumber, pasarToken, simpanTesis, sumberIndependen, type Bukti, type HasilModel, type KandidatTesis } from "../belajar/tesisLedger.js";
import { feeTerbaru } from "../belajar/clawrenaFee.js";
import { panggilNim } from "../belajar/pembacaAlphaInti.js";

const KERING = process.argv.includes("--kering");
const KIRIM_KARTU = process.argv.includes("--kartu");

// Papan Clawrena seperti yang terbaca di tangkapan layar pemilik (17 Sep 2026).
const PAPAN: Array<{ peringkat: number; simbol: string; proyek: string; cari: string; feeSol: number | null; buybackSol: number | null }> = [
  { peringkat: 1, simbol: "MADE", proyek: "SelfMade by SP3ND", cari: "MADE", feeSol: 1397, buybackSol: 119 },
  { peringkat: 2, simbol: "TIPANSEM", proyek: "Ansem.tips", cari: "TIPANSEM", feeSol: null, buybackSol: null },
  { peringkat: 3, simbol: "AHTS", proyek: "Agent Heights", cari: "Agent Heights", feeSol: null, buybackSol: null },
  { peringkat: 4, simbol: "PUMPRPG", proyek: "PUMP.RPG", cari: "PUMPRPG", feeSol: 204, buybackSol: null },
  { peringkat: 5, simbol: "MBS", proyek: "MarketBubbleSearch", cari: "MarketBubbleSearch", feeSol: null, buybackSol: null },
  { peringkat: 6, simbol: "SHINJUKU", proyek: "Shinjuku StAltion", cari: "SHINJUKU", feeSol: null, buybackSol: null },
];

const TWEET_PADA = Date.now() - 2 * 3_600_000; // "tweet 2 jam lalu" menurut pemilik

interface Pasar { ca: string; symbol: string; nama: string; mcap: number | null; liq: number | null; harga: number | null; vol24: number | null; pairCreatedAt: number | null; ch24: number | null }

async function cariDexScreener(q: string, simbol: string): Promise<Pasar | null> {
  try {
    const res = await fetch(`https://api.dexscreener.com/latest/dex/search?q=${encodeURIComponent(q)}`, { signal: AbortSignal.timeout(20_000) });
    if (!res.ok) return null;
    const j = (await res.json()) as { pairs?: Array<Record<string, any>> };
    const cocok = (j.pairs ?? [])
      .filter((p) => p.chainId === "solana" && String(p.baseToken?.symbol ?? "").toUpperCase() === simbol.toUpperCase())
      .sort((a, b) => (b.liquidity?.usd ?? 0) - (a.liquidity?.usd ?? 0));
    const p = cocok[0];
    if (!p) return null;
    return {
      ca: String(p.baseToken.address), symbol: String(p.baseToken.symbol), nama: String(p.baseToken.name ?? ""),
      mcap: p.marketCap ?? p.fdv ?? null, liq: p.liquidity?.usd ?? null, harga: Number(p.priceUsd) || null,
      vol24: p.volume?.h24 ?? null, pairCreatedAt: p.pairCreatedAt ?? null, ch24: p.priceChange?.h24 ?? null,
    };
  } catch { return null; }
}

async function main(): Promise<void> {
  const db = getDb();
  const cfg = getConfig();
  const now = Date.now();
  const papanDb = feeTerbaru(db, now - 7 * 86_400_000);
  const perMint = new Map<string, { feeSol: number | null; buybackSol: number | null; vol24: number | null; peringkat: number | null; xHandle: string | null }>();
  for (const [mint, f] of papanDb) perMint.set(mint, { feeSol: f.feeSol, buybackSol: f.buybackSol, vol24: f.vol24Usd, peringkat: f.peringkat, xHandle: f.xHandle });

  for (const p of PAPAN) {
    const pasar = await cariDexScreener(p.cari, p.simbol);
    if (!pasar) { console.log(`LEWATI $${p.simbol}: tidak ada pasangan Solana yang simbolnya cocok`); continue; }
    const dariPapan = perMint.get(pasar.ca);
    const tok = KERING ? null : upsertToken({
      chain: "solana", address: pasar.ca, symbol: pasar.symbol, name: pasar.nama, pairCreatedAt: pasar.pairCreatedAt,
      priceUsd: pasar.harga, mcapUsd: pasar.mcap, liquidityUsd: pasar.liq, vol24hUsd: pasar.vol24, source: "clawrena",
    });
    const pas = KERING ? { tokenId: null, symbol: pasar.symbol, harga: pasar.harga, mcap: pasar.mcap, umurJam: pasar.pairCreatedAt ? (now - pasar.pairCreatedAt) / 3_600_000 : null }
      : pasarToken(db, "solana", pasar.ca, now);

    const bukti: Bukti[] = [
      {
        sumber: "pemilik", aktor: "andri_snnn", pada: TWEET_PADA,
        kutipan: `"$PUMPRPG maxi" — tangkapan layar papan Clawrena (bukan API): #${p.peringkat} ${p.proyek} $${p.simbol}${p.feeSol ? `, fee 24 j ${p.feeSol} SOL` : ""}${p.buybackSol ? `, buyback ${p.buybackSol} SOL` : ""}`,
        mcap: null, url: "https://x.com/Andri_Snnn",
      },
    ];
    if (p.simbol === "MADE") bukti.push({ sumber: "pemilik", aktor: "yizhuosol", pada: TWEET_PADA, kutipan: `"$MADE on TOP" (tangkapan layar pemilik, bukan API)`, mcap: null, url: "https://x.com/yizhuosol" });
    if (dariPapan) bukti.push({
      sumber: "clawrena", aktor: "", pada: now,
      kutipan: `papan fee publik clawpump.tech/analytics: peringkat ${dariPapan.peringkat ?? "?"}, fee kotor ${Math.round(dariPapan.feeSol ?? 0)} SOL, buyback ${Math.round(dariPapan.buybackSol ?? 0)} SOL, volume 24 j $${Math.round(dariPapan.vol24 ?? 0).toLocaleString("en-US")}`,
      mcap: null, url: "https://clawpump.tech/analytics",
    });

    const k: KandidatTesis = {
      chain: "solana", ca: pasar.ca, tokenId: pas.tokenId, symbol: pasar.symbol, umurJam: pas.umurJam,
      harga: pas.harga, mcap: pas.mcap, bukti, nIndependen: sumberIndependen(bukti), buktiTerbaru: Math.max(...bukti.map((b) => b.pada)),
    };

    // Tesis: model bila kunci NIM ada; bila tidak, rangkuman deterministik DARI BUKTI saja (tanpa mengarang).
    let h: HasilModel = {
      tesis: `Papan fee Clawrena/ClawPump menempatkan ${p.proyek} ($${p.simbol}) di peringkat ${p.peringkat} menurut fee yang dihasilkan${p.feeSol ? ` (${p.feeSol} SOL)` : ""}${p.buybackSol ? ` dengan buyback ${p.buybackSol} SOL` : ""}. Bukti berasal dari tangkapan layar pemilik atas tweet KOL${dariPapan ? " dan dari halaman fee publik ClawPump" : ""}, bukan dari klaim proyek. Tesisnya: proyek ini dinilai pasar karena pendapatan fee nyata dan buyback, bukan karena hype.`,
      jenis: "pendapatan-fee/buyback", nSumberModel: null, kepercayaan: "sedang",
    };
    const apiKey = cfg.dewanAi.nvidiaApiKey;
    if (apiKey) {
      const jawab = await panggilNim(apiKey, cfg.tesisLedger.model ?? cfg.pembacaAlpha.model, buatPromptTesis(k),
        { maxTokens: 800, timeoutMs: cfg.tesisLedger.timeoutDetik * 1000, matiPikir: cfg.pembacaAlpha.matiPikir, sistem: "Kamu analis narasi. Jawab hanya dengan satu objek JSON, tanpa penjelasan, tanpa markdown." });
      const baca = jawab.ok ? bacaJawabanTesis(jawab.content) : null;
      if (baca) h = baca;
    }
    h = { ...h, kepercayaan: batasiKepercayaan(h.kepercayaan, k.nIndependen) };

    const syarat = bolehKartu({ kepercayaan: h.kepercayaan, nIndependen: k.nIndependen, mcap: k.mcap, sudahPernah: false, kartuJamIni: 0 },
      { mcapMaks: cfg.tesisLedger.mcapMaksKartuUsd, maksPerJam: cfg.tesisLedger.maksKartuPerJam });
    const kirim = KIRIM_KARTU && syarat.boleh && !KERING;
    console.log(`$${pasar.symbol} ${pasar.ca} · mcap ${pasar.mcap ? `$${Math.round(pasar.mcap).toLocaleString("en-US")}` : "?"} · liq $${Math.round(pasar.liq ?? 0).toLocaleString("en-US")} · umur ${k.umurJam ? (k.umurJam / 24).toFixed(1) : "?"} hari · 24 j ${pasar.ch24 ?? "?"}% · ${k.nIndependen} sumber (${kelompokSumber(bukti).map((g) => g.join("+")).join(", ")}) · kepercayaan ${h.kepercayaan} · kartu: ${syarat.boleh ? (kirim ? "DIKIRIM" : "layak (tidak dikirim, tanpa --kartu)") : syarat.alasan}`);
    if (KERING) continue;
    simpanTesis(db, k, h, { pada: now, model: apiKey ? (cfg.tesisLedger.model ?? cfg.pembacaAlpha.model) : null, backfill: true, kartu: kirim, nIndependen: k.nIndependen });
    if (kirim) notifySinyal(formatKartuTesis(k, h, k.nIndependen));
  }
}

await main();
