import { getConfig } from "../config.js";
import { logger } from "../util/logger.js";
import type { TokenRow } from "../db/repos.js";
import type { ChecklistItem } from "./scorer.js";
import type { TradePlan } from "./strategy.js";
import type { RiskFlag } from "./risk.js";

// DEWAN AI — beberapa model AI BERBEDA menilai dossier token yang sama secara
// independen. Sinyal hanya lolos kalau minimal `minSetuju` model bilang SETUJU.
// Semua lewat NVIDIA NIM (integrate.api.nvidia.com) — satu API key gratis untuk
// banyak model dari keluarga berbeda (Meta, NVIDIA, Mistral, dll).

const NIM_URL = "https://integrate.api.nvidia.com/v1/chat/completions";

export interface VoteAi {
  model: string;
  keputusan: "SETUJU" | "TOLAK" | "ERROR";
  keyakinan: number | null;
  alasan: string;
}

export interface HasilDewan {
  votes: VoteAi[];
  setuju: number;
  total: number;
  lolos: boolean;
  dewanMati: boolean;
}

export function buildDossier(
  token: TokenRow,
  score: number,
  checklist: ChecklistItem[],
  riskFlags: RiskFlag[],
  plan: TradePlan,
): string {
  const umurJam = token.pair_created_at ? ((Date.now() - token.pair_created_at) / 3_600_000).toFixed(1) : "?";
  const cl = checklist
    .map((c) => `- [${c.ok === true ? "OK" : c.ok === false ? "GAGAL" : "?"}] ${c.label}: ${c.detail}`)
    .join("\n");
  return [
    `Kamu adalah analis memecoin yang skeptis. Nilai apakah token ini layak DIBELI sekarang dengan strategi entry di support.`,
    ``,
    `TOKEN: $${token.symbol ?? "?"} di chain ${token.chain}`,
    `MCAP: $${Math.round(token.mcap_usd ?? 0)} | Likuiditas: $${Math.round(token.liquidity_usd ?? 0)} | Vol 1 jam: $${Math.round(token.vol1h_usd ?? 0)}`,
    `Holder: ${token.holder_count ?? "?"} | Umur: ${umurJam} jam | Skor sistem: ${score}/100`,
    `Flag risiko: ${riskFlags.length > 0 ? riskFlags.join(", ") : "tidak ada"}`,
    ``,
    `CHECKLIST:`,
    cl,
    ``,
    `RENCANA ENTRY: ${plan.rungs.map((r) => `${r.label} $${r.usdAmount}${r.targetPrice ? ` @${r.targetPrice.toPrecision(3)} (-${r.diskonPct}%)` : " market"}`).join("; ")}`,
    `SL: -${plan.slPct}% | TP: ${plan.tps.map((t) => `+${t.naikPct}% jual ${Math.round(t.jualPorsi * 100)}%`).join(", ")}`,
    ``,
    `Pertimbangkan: kualitas holder, risiko rug, apakah harga sudah terlalu lari, dan apakah rencana entry masuk akal.`,
    `Jawab HANYA dengan JSON persis format ini tanpa teks lain:`,
    `{"keputusan":"SETUJU" atau "TOLAK","keyakinan":0-100,"alasan":"satu kalimat singkat bahasa Indonesia"}`,
  ].join("\n");
}

async function tanyaModel(model: string, prompt: string, apiKey: string, percobaan = 0): Promise<VoteAi> {
  try {
    const res = await fetch(NIM_URL, {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model,
        messages: [{ role: "user", content: prompt }],
        temperature: 0.2,
        // Model reasoning (GPT-OSS, DeepSeek) "berpikir" dulu sebelum jawab —
        // butuh ruang token & waktu lebih besar
        max_tokens: 2048,
      }),
      signal: AbortSignal.timeout(75_000),
    });
    if (!res.ok) {
      const txt = await res.text();
      // 503/429 = server sibuk. 404 di NIM juga sering sementara (model sedang
      // di-scale ulang) — terbukti: model yang membalas 404 di sinyal #29 lolos
      // uji beberapa menit kemudian. Jadi ketiganya dicoba ulang, bukan divonis mati.
      if ((res.status === 503 || res.status === 429 || res.status === 404) && percobaan < 2) {
        await new Promise((r) => setTimeout(r, 4000 * (percobaan + 1)));
        return tanyaModel(model, prompt, apiKey, percobaan + 1);
      }
      // 404 yang menetap = model benar-benar dipensiunkan → paksa verifikasi ulang
      // daftar model pada sidang berikutnya supaya cadangan bisa masuk.
      if (res.status === 404) modelSehat = null;
      return { model, keputusan: "ERROR", keyakinan: null, alasan: `HTTP ${res.status}: ${txt.slice(0, 80)}` };
    }
    const j = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
    const content = j.choices?.[0]?.message?.content ?? "";
    // Cari blok JSON TERAKHIR di jawaban (model reasoning menaruh jawaban di akhir)
    const semua = content.match(/\{[^{}]*\}/g);
    const terakhir = semua?.[semua.length - 1];
    if (!terakhir) return { model, keputusan: "ERROR", keyakinan: null, alasan: "jawaban bukan JSON" };
    const p = JSON.parse(terakhir) as { keputusan?: string; keyakinan?: number; alasan?: string };
    const kep = p.keputusan?.toUpperCase().includes("SETUJU") ? "SETUJU" : "TOLAK";
    return {
      model,
      keputusan: kep,
      keyakinan: typeof p.keyakinan === "number" ? p.keyakinan : null,
      alasan: (p.alasan ?? "").slice(0, 200),
    };
  } catch (err) {
    // Timeout sering karena model "dingin" — coba sekali lagi sebelum menyerah
    if (String(err).includes("Timeout") && percobaan < 1) {
      return tanyaModel(model, prompt, apiKey, percobaan + 1);
    }
    return { model, keputusan: "ERROR", keyakinan: null, alasan: String(err).slice(0, 100) };
  }
}

// Katalog model NVIDIA sering berubah (model dipensiunkan → HTTP 404) dan
// kadang kelebihan beban (503). Daftar model diverifikasi otomatis tiap beberapa
// jam terhadap /v1/models, dan model yang mati diganti cadangan yang hidup.
let modelSehat: string[] | null = null;
let dicekPada = 0;
const CADANGAN = [
  "nvidia/nemotron-3-ultra-550b-a55b",
  "nvidia/nemotron-3.5-lightning-30b-a3b",
  "nvidia/nemotron-3-super-120b-a12b",
  "nvidia/nemotron-3-nano-omni-30b-a3b-reasoning",
  "nvidia/nemotron-nano-3-30b-a3b",
  "nvidia/nemotron-3-nano-30b-a3b",
  "openai/gpt-oss-120b",
  "deepseek-ai/deepseek-v4-flash-0731",
  "moonshotai/kimi-k2.6",
];

async function modelTersedia(apiKey: string, diminta: string[]): Promise<string[]> {
  if (modelSehat && Date.now() - dicekPada < 6 * 3_600_000) return modelSehat;
  try {
    const r = await fetch("https://integrate.api.nvidia.com/v1/models", {
      headers: { Authorization: `Bearer ${apiKey}` },
      signal: AbortSignal.timeout(15_000),
    });
    if (!r.ok) return diminta;
    const j = (await r.json()) as { data?: Array<{ id: string }> };
    const hidup = new Set((j.data ?? []).map((m) => m.id));
    // Pertahankan model pilihan user yang masih hidup, lengkapi dari cadangan
    const dipakai = diminta.filter((m) => hidup.has(m));
    for (const c of CADANGAN) {
      if (dipakai.length >= diminta.length) break;
      if (hidup.has(c) && !dipakai.includes(c)) dipakai.push(c);
    }
    const hilang = diminta.filter((m) => !hidup.has(m));
    if (hilang.length > 0) {
      logger.warn(
        `Model AI tidak tersedia lagi: ${hilang.join(", ")} — diganti otomatis dengan: ${dipakai.filter((m) => !diminta.includes(m)).join(", ") || "(tidak ada cadangan)"}`,
      );
    }
    modelSehat = dipakai.length > 0 ? dipakai : diminta;
    dicekPada = Date.now();
    return modelSehat;
  } catch {
    return diminta;
  }
}

// Catatan sidang terakhir, untuk ditampilkan di dashboard.
// `subjek` WAJIB: tanpa itu user melihat "SETUJU 65%" tanpa tahu setuju untuk apa.
let sidangTerakhir: {
  pada: number;
  subjek: string;
  votes: VoteAi[];
  setuju: number;
  total: number;
  lolos: boolean;
  tes: boolean;
} | null = null;

export function statusDewan(): {
  modelDipakai: string[] | null;
  diverifikasiPada: number;
  sidangTerakhir: typeof sidangTerakhir;
} {
  return { modelDipakai: modelSehat, diverifikasiPada: dicekPada, sidangTerakhir };
}

export async function runDewanAi(
  dossier: string,
  opts: { tes?: boolean; subjek?: string } = {},
): Promise<HasilDewan | null> {
  const { tes = false, subjek = "(tidak diketahui)" } = opts;
  const cfg = getConfig().dewanAi;
  if (!cfg.aktif || !cfg.nvidiaApiKey || cfg.model.length === 0) return null;

  const daftar = await modelTersedia(cfg.nvidiaApiKey, cfg.model);
  const votes = await Promise.all(daftar.map((m) => tanyaModel(m, dossier, cfg.nvidiaApiKey!)));
  const sah = votes.filter((v) => v.keputusan !== "ERROR");
  const setuju = sah.filter((v) => v.keputusan === "SETUJU").length;
  // Dewan MATI TOTAL (semua model error) → jangan diam-diam meloloskan.
  // Pelajaran MACRODUCK: keempat model error karena API down, sinyal tetap jalan
  // tanpa lapisan pemeriksa sama sekali, dan tokennya rug. Sekarang: sinyal
  // ditahan kecuali user sengaja mengizinkan lewat `lolosSaatDewanMati`.
  const dewanMati = sah.length === 0;
  const lolos = dewanMati
    ? cfg.lolosSaatDewanMati
    : setuju >= Math.min(cfg.minSetuju, sah.length);
  const hasil: HasilDewan = { votes, setuju, total: sah.length, lolos, dewanMati };
  sidangTerakhir = { pada: Date.now(), subjek, votes, setuju, total: sah.length, lolos, tes };
  if (dewanMati) {
    logger.warn(
      `Dewan AI MATI (semua model error) — sinyal ${cfg.lolosSaatDewanMati ? "tetap diloloskan" : "DITAHAN"} sesuai setelan.`,
    );
  }
  logger.info(
    `Dewan AI: ${setuju}/${sah.length} setuju (${votes.map((v) => `${v.model.split("/")[1] ?? v.model}=${v.keputusan}`).join(", ")})`,
  );
  return hasil;
}
