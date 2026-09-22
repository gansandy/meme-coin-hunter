// UJI LABEL RISIKO ggxyz — dari buku_call aksi 'kartu_bot' sumber ggxyztrading, kelompokkan per label_risiko:
// harga saat kartu, puncak 1/6/24 j, % naik ≥2x dalam 24j, % turun -50% dulu, n per label.
//   npx tsx src2/alat/uji-label-ggxyz.ts [--hari=90]
import { loadConfig } from "../config.js";
import { getDb } from "../db/database.js";

function arg(nama: string): string | null {
  const p = process.argv.find((a) => a.startsWith(`--${nama}=`));
  return p ? p.split("=").slice(1).join("=") : null;
}

interface Baris { label_risiko: string | null; puncak_1j: number | null; puncak_6j: number | null; puncak_24j: number | null; sentuh_2x_24j: number | null; sentuh_min50_dulu: number | null; cakupan: string }

function main(): void {
  loadConfig();
  const db = getDb();
  const sejakHari = Number(arg("hari") ?? "90");
  const batas = Date.now() - sejakHari * 86_400_000;
  const rows = db
    .prepare(
      `SELECT bc.label_risiko, h.puncak_1j, h.puncak_6j, h.puncak_24j, h.sentuh_2x_24j, h.sentuh_min50_dulu, h.cakupan
       FROM buku_call bc JOIN buku_call_hasil h ON h.call_id = bc.id
       WHERE bc.sumber = 'ggxyztrading' AND bc.aksi = 'kartu_bot' AND bc.pada >= ?`,
    )
    .all(batas) as Baris[];

  if (rows.length === 0) {
    console.log("Belum ada kartu ggxyz yang sudah dinilai (buku_call_hasil kosong untuk sumber ini). Jalankan buku-call-susul + tunggu job buku-call-hasil, atau job belum diizinkan di hanyaData.jobIzin.");
    return;
  }

  const grup = new Map<string, Baris[]>();
  for (const r of rows) {
    const label = r.label_risiko ?? "(tanpa label)";
    const arr = grup.get(label) ?? [];
    arr.push(r);
    grup.set(label, arr);
  }

  const pct = (arr: Baris[], pilih: (b: Baris) => number | null, cocok: (v: number) => boolean): string => {
    const v = arr.map(pilih).filter((x): x is number => x !== null);
    if (v.length === 0) return "n/a";
    return `${((v.filter(cocok).length / v.length) * 100).toFixed(0)}% (n=${v.length})`;
  };
  const rerata = (arr: Baris[], pilih: (b: Baris) => number | null): string => {
    const v = arr.map(pilih).filter((x): x is number => x !== null);
    if (v.length === 0) return "n/a";
    return (v.reduce((a, b) => a + b, 0) / v.length).toFixed(2) + "x";
  };

  console.log(`Label risiko ggxyz — ${sejakHari} hari terakhir, ${rows.length} kartu dinilai:\n`);
  const urut = [...grup.entries()].sort((a, b) => b[1].length - a[1].length);
  for (const [label, arr] of urut) {
    console.log(`"${label}" — n=${arr.length}${arr.length < 20 ? " (SAMPEL KECIL, jangan dipercaya)" : ""}`);
    console.log(`  puncak 1j rerata ${rerata(arr, (b) => b.puncak_1j)}, 6j ${rerata(arr, (b) => b.puncak_6j)}, 24j ${rerata(arr, (b) => b.puncak_24j)}`);
    console.log(`  naik ≥2x dalam 24j: ${pct(arr, (b) => b.sentuh_2x_24j, (v) => v === 1)}`);
    console.log(`  turun -50% dulu: ${pct(arr, (b) => b.sentuh_min50_dulu, (v) => v === 1)}`);
    const lengkap = arr.filter((b) => b.cakupan === "lengkap").length;
    console.log(`  cakupan lengkap: ${lengkap}/${arr.length}\n`);
  }
}

main();
