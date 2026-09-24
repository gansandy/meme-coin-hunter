// CLI Tangga KOL (24 Sep 2026): kelola watchlist buy ladder KOL (mis. Lord Jewawut) — PAPER, HANYA MENGUKUR.
//   LOG_LEVEL=error npx tsx src2/alat/tangga-kol.ts tambah <chain> <ca> <simbol> <mc1,mc2,mc3> [sumber] [porsi] [catatan...]
//   LOG_LEVEL=error npx tsx src2/alat/tangga-kol.ts daftar
//   LOG_LEVEL=error npx tsx src2/alat/tangga-kol.ts ringkas
import { getDb } from "../db/database.js";
import { bacaStateTangga, nilaiTangga, ringkasTanggaKol, validasiLevelMc, validasiPorsi, DEPS_TANGGA_ASLI, type BarisTanggaKol } from "../belajar/tanggaKol.js";
import type { Chain } from "../collectors/types.js";

const CHAINS: Chain[] = ["solana", "bsc", "base", "robinhood", "arc"];
const [, , cmd, ...rest] = process.argv;

function gagal(pesan: string): never {
  console.error(`Gagal: ${pesan}`);
  process.exit(1);
}

async function tambah(): Promise<void> {
  const [chain, ca, simbol, mcStr, sumber = "lord_jewawut", porsiStr = "0.1,0.2,0.7", ...catatanArr] = rest;
  if (!chain || !ca || !simbol || !mcStr) gagal("format: tambah <chain> <ca> <simbol> <mc1,mc2,mc3> [sumber] [porsi] [catatan...]");
  if (!CHAINS.includes(chain as Chain)) gagal(`chain tidak dikenal: "${chain}" (pilihan: ${CHAINS.join(", ")})`);
  const levelMc = mcStr.split(",").map((x) => Number(x.trim()));
  const vLevel = validasiLevelMc(levelMc);
  if (!vLevel.ok) gagal(`level_mc: ${vLevel.alasan}`);
  const porsi = porsiStr.split(",").map((x) => Number(x.trim()));
  const vPorsi = validasiPorsi(porsi);
  if (!vPorsi.ok) gagal(`porsi: ${vPorsi.alasan}`);
  const catatan = catatanArr.join(" ").trim() || null;
  const now = Date.now();
  const berlakuSampai = now + 14 * 86_400_000;
  let mcAwal: number | null = null;
  try { mcAwal = await DEPS_TANGGA_ASLI.mc(chain as Chain, ca); } catch { mcAwal = null; }
  const db = getDb();
  const r = db.prepare(
    `INSERT OR IGNORE INTO tangga_kol (sumber, chain, ca, simbol, dibuat_pada, berlaku_sampai, level_mc, porsi, terisi, mc_awal, mc_terakhir, status, catatan)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'menunggu', ?)`,
  ).run(sumber, chain, ca, simbol, now, berlakuSampai, JSON.stringify(levelMc), JSON.stringify(porsi), JSON.stringify([null, null, null]), mcAwal, mcAwal, catatan);
  if (r.changes === 0) { console.log("sudah ada baris dengan sumber+chain+ca+dibuat_pada yang sama (coba lagi sesaat lagi bila memang baru)."); return; }
  console.log(`ditambahkan: id ${r.lastInsertRowid} — ${simbol} (${chain}) level ${levelMc.join(" → ")}, porsi ${porsi.join("/")}, mc_awal ${mcAwal ?? "? (gagal ambil)"}`);
}

function daftar(): void {
  const db = getDb();
  const rows = db.prepare("SELECT * FROM tangga_kol ORDER BY dibuat_pada DESC").all() as BarisTanggaKol[];
  const out = rows.map((r) => ({ ...r, nilai: nilaiTangga(bacaStateTangga(r)) }));
  console.log(JSON.stringify(out, null, 2));
}

if (cmd === "tambah") await tambah();
else if (cmd === "daftar") daftar();
else if (cmd === "ringkas") console.log(ringkasTanggaKol());
else gagal("subperintah tidak dikenal — pakai: tambah | daftar | ringkas");
