// Menulis ulang docs/riset/manifest-ambang-badi.md dari `src2/pipa/manifestAmbang.ts` + docs/riset/matriks-churn-badi.json
// (satu sumber kebenaran = kode; dokumen tidak diedit tangan).   npx tsx src2/alat/pipa-manifest-md.ts
import fs from "node:fs";
import path from "node:path";
import { ROOT_DIR } from "../config.js";
import { MANIFEST_AMBANG, SEMESTA_BADI, VERSI_MANIFEST } from "../pipa/manifestAmbang.js";
import { VERSI_GERBANG_PIPA } from "../pipa/gerbangCepat.js";
import { KEBIJAKAN_KOMPONEN, VERSI_KEBIJAKAN } from "../pipa/kebijakan.js";

interface Matriks { fixtureDikeluarkan: Array<{ msg_id: number; kanal: string; penanda: string }>; churn: { n: number; sel: Record<string, { PASS: number; WARN: number; FAIL: number; contoh: Record<string, number[]> }> }; feeDev: { n: number; pita: Record<string, { n: number; min: number; maks: number }> } }
const mPath = path.join(ROOT_DIR, "docs", "riset", "matriks-churn-badi.json");
const m = JSON.parse(fs.readFileSync(mPath, "utf8")) as Matriks;
const sel = (s: string): string => s.replace(/\|/g, "\\|");

const out: string[] = [
  `# Manifest ambang tiruan MEMEBADI — ${VERSI_MANIFEST}`,
  "",
  `Dibuat otomatis dari \`src2/pipa/manifestAmbang.ts\` (jangan diedit tangan; jalankan \`npx tsx src2/alat/pipa-manifest-md.ts\`).`,
  `Semesta kalibrasi sumber: MC $${SEMESTA_BADI.mcMinUsd.toLocaleString("en-US")}–$${SEMESTA_BADI.mcMaksUsd.toLocaleString("en-US")} (Solana). Gerbang: \`${VERSI_GERBANG_PIPA}\` · kebijakan wajib/opsional: \`${VERSI_KEBIJAKAN}\`. BD-2 (\`belajar/bd.ts\`) BEKU dan tidak diubah.`,
  "",
  "Status bukti: **DIAMATI** = tertulis di kartu sumber · **DIINFERENSI** = diturunkan dari banyak kartu · **KONFLIK** = kartu sumber saling bertentangan · **ANGKA_KAMI** = bukan milik mereka. Tidak satu pun berarti \"terbukti profit\".",
  "Peran: **FAIL** = boleh menolak · **WARN_ONLY** = hanya peringatan, tidak pernah menolak · **BENDERA** = penanda untuk ditinjau, bukan otomatis AVOID · **INFO**.",
  "",
  "| Ambang | Nilai | Unit | Penyebut | Pembanding | Peran | Semesta | Bila tak terukur | Sumber | Status |",
  "|---|---|---|---|---|---|---|---|---|---|",
  ...MANIFEST_AMBANG.map((a) => `| \`${a.kunci}\` ${sel(a.nama)} | ${sel(a.nilai)} | ${sel(a.unit)} | ${sel(a.penyebut)} | ${sel(a.pembanding)} | **${a.peran}** | ${sel(a.semesta)} | ${sel(a.unknown)} | ${sel(a.sumber)} | ${a.status} |`),
  "",
  "## Catatan per ambang",
  ...MANIFEST_AMBANG.filter((a) => a.catatan).map((a) => `- **${a.kunci}** — ${a.catatan}`),
  "",
  "## Matriks churn dari kartu nyata",
  `Sumber: \`docs/riset/matriks-churn-badi.json\` (${m.churn.n} baris status churn dari arsip 408 pesan; pesan uji/dummy dikeluarkan). sh = swaps/holder/jam (ambang 5), vm = vol/MC (ambang 10×).`,
  "",
  "| Sel | PASS | WARN | FAIL | contoh msg |",
  "|---|---|---|---|---|",
  ...Object.entries(m.churn.sel).map(([k, v]) => `| ${k} | ${v.PASS} | ${v.WARN} | ${v.FAIL} | ${[...(v.contoh.PASS ?? []), ...(v.contoh.WARN ?? []), ...(v.contoh.FAIL ?? [])].slice(0, 6).join(", ")} |`),
  "",
  "**Aturan yang konsisten dengan data (PIPA-GATE-1):** vol/MC > 10× = FAIL (65/65, satu di antaranya tanpa limb swaps/holder). swaps/holder > 5 dengan vol/MC ≤ 10× = **KONFLIK** di sumber (msg 341 PASS pada umur 8 mnt; msg 354 WARN pada umur 25 mnt; 0 FAIL) → kita pakai **WARN** (tidak menolak). Aturan OR milik BD-2 menolak kartu PASS mereka sendiri; aturan AND tidak bisa dibedakan dari \"vm saja\" dengan data ini, jadi TIDAK ditebak. Kartu ringkas hanya mencetak limb yang MELANGGAR, sehingga sel \"sh ≤ 5 & vm ≤ 10 → PASS\" tidak teramati sebagai angka. Ketergantungan umur token tidak bisa diuji (hanya 2 kartu memuat umur + churn non-FAIL).",
  "",
  "## Pita fee dev dari kartu nyata",
  `${m.feeDev.n} kartu ringkas \"fee dev X SOL vs patokan Y SOL = Z % (STATUS)\": ${Object.entries(m.feeDev.pita).map(([k, v]) => `${k} ${v.min}–${v.maks} % (n ${v.n})`).join(" · ")}. Celah 66–74 % tidak teramati → batas 70 % adalah pilihan kita di dalam celah (msg 341 menyebut 0,7).`,
  "",
  "## Fixture uji/dummy yang DIKELUARKAN dari bukti kalibrasi",
  ...m.fixtureDikeluarkan.map((f) => `- msg ${f.msg_id} (${f.kanal}) — penanda \"${f.penanda}\"`),
  "",
  `## Kebijakan komponen WAJIB vs OPSIONAL (${VERSI_KEBIJAKAN})`,
  "WAJIB hilang → UNKNOWN berhenti · OPSIONAL hilang → tetap maju, ❔ terlihat di kartu & `pipa_nilai.opsionalHilang` · terukur BURUK selalu TOLAK.",
  "",
  "| Tahap | Komponen | Solana | EVM |",
  "|---|---|---|---|",
  ...Object.entries(KEBIJAKAN_KOMPONEN).flatMap(([t, k]) => Object.entries(k).map(([n, v]) => `| ${t} | ${n} | ${v.solana} | ${v.evm} |`)),
  "",
];
fs.writeFileSync(path.join(ROOT_DIR, "docs", "riset", "manifest-ambang-badi.md"), out.join("\n"));
console.log(`ditulis: docs/riset/manifest-ambang-badi.md (${MANIFEST_AMBANG.length} ambang)`);
