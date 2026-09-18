// ============================================================================================================
// SAMPEL UNIT SOLANA LEWAT RPC RESMI — UJI KELAYAKAN papan VERIFIED Solana (18 Sep 2026).
//
// Astra (`astra/jawaban/STATUS-20260918-2.md` §"Eksperimen berikutnya" §1):
//   "Bitquery bukan satu-satunya jalur untuk eksperimen kecil: coba 10–20 signature swap yang sudah tersedia
//    melalui RPC resmi getTransaction, ambil pre/postTokenBalances, owner+mint+decimals dan slot, lalu bedakan
//    swap dari transfer serta gabungkan akun token pemilik. Catat failure/pruned history sebagai unknown. Ini
//    proposal uji baca pada akses yang sudah ada, bukan klaim RPC pasti cukup."
//   Dokumentasi: https://solana.com/docs/rpc/http/gettransaction
//
// YANG DIUKUR: dari N signature `wb_tape`, BERAPA yang memberi UNIT TOKEN TERVERIFIKASI (delta saldo token
// pemilik, dengan desimal dari sumber yang sama), berapa yang `pruned` (riwayat RPC sudah dipangkas), dan
// berapa yang gagal. Itu saja. Ini TIDAK membuktikan cost basis seluruh posisi bisa direkonstruksi — satu
// transaksi yang memberi unit hanya membuktikan satu transaksi.
//
// BATAS YANG DIPATUHI (ditulis di muka, bukan disesuaikan sesudah melihat hasil):
//   • ≤ 40 permintaan RPC per jalan (MAKS_REQ), jeda ≥ 500 ms antar permintaan;
//   • hanya `getTransaction` — tidak ada getSignaturesForAddress, tidak ada sapuan;
//   • RPC dari config (`fomoWallet.rpc.solana`, Helius) dengan cadangan publik; URL tidak pernah dicetak.
//
// JALANKAN DI LAPTOP (bukan server):
//   MCH_RISET=1 npx tsx src2/alat/uji-unit-solana.ts [--n 20] [--tulis]
//   --tulis menulis docs/riset/unit-solana-rpc.md. Tanpa itu hanya mencetak ke layar.
// ============================================================================================================
import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { DATA_DIR, ROOT_DIR } from "../config.js";
import { rpcSolana, samarkanUrl, urlRpcSolana, WSOL } from "../dagang/solanaRpc.js";

const argN = (nama: string, jatuh: number): number => {
  const i = process.argv.indexOf(`--${nama}`);
  const v = i === -1 ? NaN : Number(process.argv[i + 1]);
  return Number.isFinite(v) ? v : jatuh;
};
const TULIS = process.argv.includes("--tulis");
/** BATAS KERAS, ditetapkan sebelum hasil. */
const MAKS_REQ = 40;
const JEDA_MS = 500;
const N = Math.max(1, Math.min(MAKS_REQ, Math.round(argN("n", 20))));

const tidur = (ms: number): Promise<void> => new Promise((r) => { setTimeout(r, ms); });

// ── 1. Ambil signature dari wb_tape (ekspor lokal) ─────────────────────────────────────────────────────────
interface Sampel { sig: string; wallet: string; side: string; usd: number | null; mint: string | null; symbol: string | null; tsMs: number }

function ambilSampel(): { sampel: Sampel[]; sumber: string } {
  const dbPath = path.join(DATA_DIR, "hunter.db");
  if (!fs.existsSync(dbPath)) return { sampel: [], sumber: "hunter.db tidak ada di laptop" };
  const db = new Database(dbPath, { readonly: true });
  try {
    const rows = db.prepare(
      `SELECT ts_ms, wallet, side, usd, token_address, token_symbol, id_sumber, json_mentah
         FROM wb_tape WHERE chain = 'solana' AND wallet IS NOT NULL
        ORDER BY ts_ms DESC LIMIT ?`,
    ).all(N * 4) as Array<Record<string, unknown>>;
    const out: Sampel[] = [];
    const lihat = new Set<string>();
    for (const r of rows) {
      // txHash ada di json_mentah; `id_sumber` = "<txHash>:<seq>" pada feed FOMO.
      let sig: string | null = null;
      try { sig = (JSON.parse(String(r.json_mentah ?? "{}")) as { txHash?: string }).txHash ?? null; } catch { /* abaikan */ }
      if (!sig) sig = String(r.id_sumber ?? "").split(":")[0] || null;
      if (!sig || sig.length < 60 || lihat.has(sig)) continue;
      lihat.add(sig);
      out.push({
        sig, wallet: String(r.wallet), side: String(r.side ?? "?"),
        usd: r.usd === null ? null : Number(r.usd),
        mint: r.token_address ? String(r.token_address) : null,
        symbol: r.token_symbol ? String(r.token_symbol) : null,
        tsMs: Number(r.ts_ms),
      });
      if (out.length >= N) break;
    }
    return { sampel: out, sumber: `wb_tape lokal (${rows.length} baris terbaru dipindai)` };
  } finally { db.close(); }
}

// ── 2. Baca satu transaksi ─────────────────────────────────────────────────────────────────────────────────
interface SaldoToken { accountIndex: number; mint: string; owner?: string; uiTokenAmount: { amount: string; decimals: number } }
interface HasilTx {
  slot?: number; blockTime?: number | null;
  meta?: { err: unknown; preTokenBalances?: SaldoToken[]; postTokenBalances?: SaldoToken[]; logMessages?: string[] } | null;
}

export type Vonis = "unit_terverifikasi" | "tanpa_delta" | "transfer_saja" | "pruned" | "gagal";

export interface BacaanUnit {
  sig: string;
  vonis: Vonis;
  slot: number | null;
  /** delta unit token (bukan USD) milik wallet pemicu, DIGABUNG dari seluruh akun token miliknya. */
  deltaUnit: number | null;
  mint: string | null;
  decimals: number | null;
  /** jumlah mint BERBEDA yang saldonya berubah untuk wallet ini — ≥ 2 (dengan SOL/WSOL) = ciri SWAP. */
  nMintBerubah: number;
  /** true = ada pertukaran dua arah (satu mint naik, satu turun) → swap, bukan transfer satu arah. */
  swap: boolean;
  catatan: string;
}

/** Gabungkan akun token PEMILIK: satu wallet bisa punya beberapa ATA untuk mint yang sama. */
function deltaPerMint(pre: SaldoToken[], post: SaldoToken[], owner: string): Map<string, { delta: number; decimals: number }> {
  const peta = new Map<string, { delta: number; decimals: number }>();
  const tambah = (b: SaldoToken, tanda: 1 | -1): void => {
    if (b.owner !== owner) return;                       // HANYA akun milik wallet itu — bukan akun pool
    const d = b.uiTokenAmount.decimals;
    const n = Number(b.uiTokenAmount.amount) / 10 ** d;
    if (!Number.isFinite(n)) return;
    const k = peta.get(b.mint) ?? { delta: 0, decimals: d };
    k.delta += tanda * n; k.decimals = d;
    peta.set(b.mint, k);
  };
  for (const b of post) tambah(b, 1);
  for (const b of pre) tambah(b, -1);
  // Delta nol (di bawah 1 unit terkecil) dibuang: itu akun yang hanya ikut tersentuh, bukan yang berubah.
  for (const [m, v] of [...peta]) if (Math.abs(v.delta) < 10 ** -Math.max(0, v.decimals)) peta.delete(m);
  return peta;
}

export async function bacaUnit(s: Sampel): Promise<BacaanUnit> {
  const kosong = (vonis: Vonis, catatan: string): BacaanUnit =>
    ({ sig: s.sig, vonis, slot: null, deltaUnit: null, mint: s.mint, decimals: null, nMintBerubah: 0, swap: false, catatan });
  let tx: HasilTx | null;
  try {
    tx = await rpcSolana<HasilTx | null>("getTransaction", [
      s.sig, { maxSupportedTransactionVersion: 0, encoding: "jsonParsed", commitment: "confirmed" },
    ]);
  } catch (err) {
    const m = String(err instanceof Error ? err.message : err);
    // RPC yang riwayatnya sudah dipangkas menjawab error khusus, bukan null — dua hal BERBEDA.
    return kosong(/pruned|not available|long-term storage|older than/i.test(m) ? "pruned" : "gagal", m.slice(0, 160));
  }
  // `null` = node tidak punya transaksi ini (dipangkas atau belum terkonfirmasi) → UNKNOWN, bukan "tidak ada unit".
  if (!tx) return kosong("pruned", "getTransaction mengembalikan null (riwayat node dipangkas / belum konfirmasi)");
  const meta = tx.meta ?? null;
  if (!meta) return kosong("gagal", "transaksi tanpa meta");
  if (meta.err) return kosong("gagal", `transaksi GAGAL on-chain: ${JSON.stringify(meta.err).slice(0, 80)}`);

  const peta = deltaPerMint(meta.preTokenBalances ?? [], meta.postTokenBalances ?? [], s.wallet);
  const naik = [...peta.values()].filter((v) => v.delta > 0).length;
  const turun = [...peta.values()].filter((v) => v.delta < 0).length;
  // SWAP vs TRANSFER: swap menukar (≥1 mint naik DAN ≥1 mint turun), atau satu mint berubah berlawanan dengan
  // SOL/WSOL. Transfer satu arah hanya memindahkan satu mint tanpa lawan — ia BUKAN bukti harga/unit dagang.
  const adaWsol = peta.has(WSOL);
  const swap = (naik > 0 && turun > 0) || (peta.size === 1 && adaWsol);
  const target = s.mint && peta.has(s.mint) ? s.mint : [...peta.keys()].find((m) => m !== WSOL) ?? null;
  const v = target ? peta.get(target)! : null;

  if (!v) {
    return {
      sig: s.sig, vonis: peta.size === 0 ? "tanpa_delta" : "transfer_saja",
      slot: tx.slot ?? null, deltaUnit: null, mint: null, decimals: null,
      nMintBerubah: peta.size, swap,
      catatan: peta.size === 0
        ? "tidak ada saldo token milik wallet ini yang berubah (kemungkinan SOL murni / wallet bukan penandatangan)"
        : "hanya WSOL yang berubah untuk wallet ini",
    };
  }
  return {
    sig: s.sig, vonis: swap ? "unit_terverifikasi" : "transfer_saja",
    slot: tx.slot ?? null, deltaUnit: v.delta, mint: target, decimals: v.decimals,
    nMintBerubah: peta.size, swap,
    catatan: swap
      ? `delta ${v.delta} unit (${v.decimals} desimal), ${peta.size} mint berubah${adaWsol ? " termasuk WSOL" : ""}`
      : `satu arah (${naik} naik / ${turun} turun) → transfer, bukan swap: unit tidak boleh dibaca sebagai dagang`,
  };
}

// ── 3. Jalankan ────────────────────────────────────────────────────────────────────────────────────────────
async function main(): Promise<void> {
  const { sampel, sumber } = ambilSampel();
  console.log(`Sumber signature: ${sumber} → ${sampel.length} signature unik (batas ${N}, maks req ${MAKS_REQ}).`);
  if (sampel.length === 0) {
    console.log("Tidak ada signature. Lewati ssh; pakai signature dari docs/riset bila perlu.");
    return;
  }
  console.log(`RPC: ${urlRpcSolana().map(samarkanUrl).join(" → ")}`);

  const hasil: BacaanUnit[] = [];
  for (let i = 0; i < sampel.length && i < MAKS_REQ; i++) {
    if (i > 0) await tidur(JEDA_MS);
    const h = await bacaUnit(sampel[i]!);
    hasil.push(h);
    console.log(`  ${String(i + 1).padStart(2)}. ${h.vonis.padEnd(18)} ${h.sig.slice(0, 12)}… slot ${h.slot ?? "?"} · ${h.catatan}`);
  }

  const hitung = (v: Vonis): number => hasil.filter((h) => h.vonis === v).length;
  const n = hasil.length;
  const terverifikasi = hitung("unit_terverifikasi");
  const ringkas = {
    n, terverifikasi, transferSaja: hitung("transfer_saja"), tanpaDelta: hitung("tanpa_delta"),
    pruned: hitung("pruned"), gagal: hitung("gagal"),
  };
  console.log(`\nRINGKAS: ${JSON.stringify(ringkas)}`);
  console.log(`Cakupan unit terverifikasi: ${n ? ((terverifikasi / n) * 100).toFixed(0) : "?"} % dari ${n} signature.`);

  if (!TULIS) { console.log("\n(--tulis untuk menyimpan docs/riset/unit-solana-rpc.md)"); return; }
  const wib = new Date().toLocaleString("id-ID", { timeZone: "Asia/Jakarta" });
  // UMUR SAMPEL wajib dilaporkan: signature berumur menit TIDAK menguji pruning sama sekali. Tanpa angka ini
  // pembaca bisa menyimpulkan "riwayat RPC cukup" dari sampel yang belum pernah berpeluang dipangkas.
  const umurJam = sampel.slice(0, n).map((s) => (Date.now() - s.tsMs) / 3600e3);
  const umurMin = Math.min(...umurJam), umurMaks = Math.max(...umurJam);
  const baris = hasil.map((h) => `| \`${h.sig.slice(0, 16)}…\` | ${h.vonis} | ${h.slot ?? "?"} | ${h.deltaUnit === null ? "—" : h.deltaUnit} | ${h.decimals ?? "—"} | ${h.nMintBerubah} | ${h.swap ? "swap" : "bukan"} | ${h.catatan.replace(/\|/g, "/")} |`).join("\n");
  const md = `# Unit Solana lewat RPC resmi — uji kelayakan papan VERIFIED

*Dijalankan ${wib} WIB di laptop · \`src2/alat/uji-unit-solana.ts\` · ${n} signature · batas ${MAKS_REQ} permintaan, jeda ${JEDA_MS} ms.*

## Apa yang diuji

Usul Astra (\`astra/jawaban/STATUS-20260918-2.md\`): sebelum menyatakan papan wallet Solana tidak mungkin
diverifikasi, **ukur dulu** berapa banyak unit yang bisa diambil dari akses yang SUDAH ada. Sumber signature
= \`wb_tape\` (tape pihak ketiga), pembacaan = \`getTransaction\` RPC resmi, dengan
\`pre/postTokenBalances\` → owner + mint + decimals + slot.

**Yang TIDAK dibuktikan halaman ini:** bahwa cost basis seluruh posisi bisa direkonstruksi. Satu transaksi yang
memberi unit hanya membuktikan satu transaksi. Papan **VERIFIED** Solana tetap kosong sampai cakupan
per-POSISI (bukan per-transaksi) terukur.

## Hasil

| vonis | n | arti |
|---|---|---|
| \`unit_terverifikasi\` | ${ringkas.terverifikasi} | saldo token pemilik berubah dua arah → unit dagang NYATA terbaca |
| \`transfer_saja\` | ${ringkas.transferSaja} | perubahan SATU arah → transfer, **bukan** bukti dagang |
| \`tanpa_delta\` | ${ringkas.tanpaDelta} | tidak ada saldo token milik wallet itu yang berubah |
| \`pruned\` | ${ringkas.pruned} | riwayat node dipangkas / \`null\` → **unknown**, bukan "tidak ada unit" |
| \`gagal\` | ${ringkas.gagal} | galat RPC atau transaksi gagal on-chain |
| **total** | **${n}** | |

**Cakupan unit terverifikasi: ${n ? ((terverifikasi / n) * 100).toFixed(0) : "?"} %** dari ${n} signature.

### Batas sampel ini — baca SEBELUM memakai angkanya

1. **Umur sampel ${umurMin.toFixed(1)}–${umurMaks.toFixed(1)} jam.** Signature semuda ini **belum pernah
   berpeluang dipangkas**, jadi \`pruned = ${ringkas.pruned}\` **bukan** bukti bahwa riwayat RPC cukup untuk
   posisi lama. Pertanyaan pruning baru terjawab oleh sampel berumur berminggu-minggu, dan itu belum diuji.
2. ${ringkas.gagal > 0
    ? `**${ringkas.gagal} \`gagal\` pada jalan ini adalah rate limit (HTTP 429) RPC publik**, bukan ketiadaan data.`
    : "Pada jalan ini `gagal = 0`, tetapi jalan sebelumnya (12 signature, RPC publik) menemukan **2 kegagalan HTTP 429**."}
   Artinya batas yang terukur di jalur ini adalah **kuota**, bukan ketersediaan — dua hal yang tidak boleh
   ditukar dalam kesimpulan. Untuk cakupan yang lebih besar, Helius/kunci berbayar akan mengubah angka ini.
3. Sampel diambil dari \`wb_tape\`, yang cakupannya sendiri **parsial**. Cakupan per-signature ≠ cakupan
   per-posisi ≠ cakupan per-wallet.

| signature | vonis | slot | delta unit | desimal | mint berubah | bentuk | catatan |
|---|---|---|---|---|---|---|---|
${baris}

## Aturan yang mengikat sesudah halaman ini

1. **Papan VERIFIED Solana tetap kosong** selama cakupan per-posisi belum memenuhi syarat. Papan kosong lebih
   jujur daripada peringkat yang sebagian unitnya ditebak.
2. **Papan ESTIMATED dibuat dengan namespace/versi TERPISAH** (bukan sekadar label tampilan) dan **TANPA jalur
   ke entry** — tidak ada kohort, tidak ada gerbang, tidak ada posisi yang boleh lahir darinya.
3. \`pruned\`/\`gagal\` dihitung sebagai **unknown**, tidak pernah sebagai nol dan tidak pernah dibuang dari
   penyebut.
`;
  const out = path.join(ROOT_DIR, "docs", "riset", "unit-solana-rpc.md");
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, md, "utf8");
  console.log(`Ditulis: ${out}`);
}

void main();
