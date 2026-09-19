// PIPA — REKONSILIASI `ca_kunci` (koreksi P1-1, 19 Sep 2026).
//
// PIPA-1 menyimpan `ca_kunci` huruf kecil untuk SEMUA chain. Alamat Solana peka huruf → kunci lama tidak cocok lagi
// dengan `kunciCa()` baru. Berkas ini MEMULIHKAN huruf asli TANPA menimpa diam-diam:
//   sumber kebenaran 1 = kolom `ca` baris itu sendiri (ejaan asli dari sumber) bila `lower(ca) = ca_kunci`;
//   sumber kebenaran 2 = tabel `tokens` (chain, address) — dipindai SEKALI per chain lewat indeks UNIQUE(chain,address)
//     dalam batch kecil, dicocokkan huruf-kecil DI MEMORI (tidak ada `lower(kolom)` di SQL);
//   tepat 1 ejaan → dipulihkan (`dipulihkan` bila ada di tokens, `dipulihkan_tanpa_tokens` bila hanya dari kolom ca);
//   > 1 ejaan berbeda / bentrok UNIQUE → `ambigu` (baris TIDAK diubah); 0 → `tak_ditemukan` (baris TIDAK diubah).
// Default DRY-RUN. Idempoten: baris yang sudah berstatus dilewati.
import type Database from "better-sqlite3";
import { caEvm } from "./identitas.js";

export type StatusKunci = "asli" | "dipulihkan" | "dipulihkan_tanpa_tokens" | "ambigu" | "tak_ditemukan";
export interface BarisRekon { tabel: string; id: number; chain: string; kunciLama: string; kunciBaru: string | null; status: StatusKunci; catatan: string }
export interface HasilRekon { terapkan: boolean; nDiperiksa: number; perStatus: Record<string, number>; nTokensDipindai: number; baris: BarisRekon[] }

const TABEL: Array<{ nama: string; adaCa: boolean; adaKunciTeks: boolean }> = [
  { nama: "pipa_alpha", adaCa: true, adaKunciTeks: false },
  { nama: "pipa_token", adaCa: true, adaKunciTeks: true },
  { nama: "pipa_deep", adaCa: true, adaKunciTeks: false },
  { nama: "pipa_kartu", adaCa: false, adaKunciTeks: true },
];

const jeda = (): Promise<void> => new Promise((r) => { setImmediate(r); });

export async function rekonsiliasiCa(db: Database.Database, opsi: { terapkan?: boolean; batch?: number } = {}): Promise<HasilRekon> {
  const terapkan = opsi.terapkan === true; const batch = opsi.batch ?? 2000;
  const adaTabel = (n: string): boolean => !!db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(n);
  interface Mentah { id: number; chain: string; ca: string | null; ca_kunci: string; kunci: string | null }
  const kerja: Array<{ t: (typeof TABEL)[number]; r: Mentah }> = [];
  for (const t of TABEL) {
    if (!adaTabel(t.nama)) continue;
    const rows = db.prepare(`SELECT id, chain, ${t.adaCa ? "ca" : "NULL"} ca, ca_kunci, ${t.adaKunciTeks ? "kunci" : "NULL"} kunci FROM ${t.nama} WHERE ca_kunci_status IS NULL`).all() as Mentah[];
    for (const r of rows) kerja.push({ t, r });
  }
  // Kunci huruf-kecil yang perlu dicari, per chain (hanya non-EVM yang memang semuanya huruf kecil).
  const perlu = new Map<string, Set<string>>();
  for (const { r } of kerja) {
    if (caEvm(r.ca_kunci) || r.ca_kunci !== r.ca_kunci.toLowerCase()) continue;
    let s = perlu.get(r.chain); if (!s) { s = new Set(); perlu.set(r.chain, s); }
    s.add(r.ca_kunci);
  }
  // Pindai tokens per chain lewat indeks UNIQUE(chain, address), batch kecil.
  const ejaan = new Map<string, Set<string>>();   // `${chain}|${lower}` → ejaan asli
  let nTokensDipindai = 0;
  const qTok = db.prepare("SELECT address FROM tokens WHERE chain = ? AND address > ? ORDER BY address LIMIT ?");
  for (const [chain, set] of perlu) {
    let kursor = "";
    for (;;) {
      const rows = qTok.all(chain, kursor, batch) as Array<{ address: string }>;
      if (!rows.length) break;
      for (const x of rows) {
        const l = x.address.toLowerCase();
        if (set.has(l)) { const k = `${chain}|${l}`; let e = ejaan.get(k); if (!e) { e = new Set(); ejaan.set(k, e); } e.add(x.address); }
      }
      nTokensDipindai += rows.length; kursor = rows[rows.length - 1]!.address;
      await jeda();
    }
  }
  // Ejaan dari kolom `ca` baris pipa sendiri (untuk pipa_kartu yang tidak punya kolom ca).
  const ejaanPipa = new Map<string, Set<string>>();
  for (const { r } of kerja) {
    if (!r.ca || r.ca.toLowerCase() !== r.ca_kunci.toLowerCase() || r.ca === r.ca.toLowerCase()) continue;
    const k = `${r.chain}|${r.ca.toLowerCase()}`; let e = ejaanPipa.get(k); if (!e) { e = new Set(); ejaanPipa.set(k, e); } e.add(r.ca);
  }

  const baris: BarisRekon[] = [];
  for (const { t, r } of kerja) {
    const o = (status: StatusKunci, kunciBaru: string | null, catatan: string): void => { baris.push({ tabel: t.nama, id: r.id, chain: r.chain, kunciLama: r.ca_kunci, kunciBaru, status, catatan }); };
    if (caEvm(r.ca_kunci)) { o("asli", null, "EVM: huruf kecil memang benar"); continue; }
    if (r.ca_kunci !== r.ca_kunci.toLowerCase()) { o("asli", null, "sudah berhuruf asli (ditulis kode baru)"); continue; }
    const k = `${r.chain}|${r.ca_kunci}`;
    const dariTokens = ejaan.get(k) ?? new Set<string>();
    const kandidat = new Set<string>([...dariTokens, ...(ejaanPipa.get(k) ?? [])]);
    if (kandidat.size === 0) { o("tak_ditemukan", null, "tidak ada di tokens & kolom ca tidak menyimpan ejaan asli — baris TIDAK diubah"); continue; }
    if (kandidat.size > 1) { o("ambigu", null, `> 1 ejaan cocok: ${[...kandidat].join(" | ")} — baris TIDAK diubah`); continue; }
    const baru = [...kandidat][0]!;
    if (baru === r.ca_kunci) { o("asli", null, "alamat memang seluruhnya huruf kecil"); continue; }
    o(dariTokens.has(baru) ? "dipulihkan" : "dipulihkan_tanpa_tokens", baru, dariTokens.has(baru) ? "terverifikasi di tokens" : "dari kolom ca baris pipa (tidak ada di tokens)");
  }

  if (terapkan) {
    for (let i = 0; i < baris.length; i += 200) {
      const potong = baris.slice(i, i + 200);
      db.transaction(() => {
        for (const b of potong) {
          const t = TABEL.find((x) => x.nama === b.tabel)!;
          if (b.kunciBaru === null) { db.prepare(`UPDATE ${b.tabel} SET ca_kunci_status = ? WHERE id = ? AND ca_kunci_status IS NULL`).run(b.status, b.id); continue; }
          try {
            if (t.adaKunciTeks) db.prepare(`UPDATE ${b.tabel} SET ca_kunci = ?, kunci = replace(kunci, ?, ?), ca_kunci_status = ? WHERE id = ? AND ca_kunci_status IS NULL`).run(b.kunciBaru, `|${b.kunciLama}|`, `|${b.kunciBaru}|`, b.status, b.id);
            else db.prepare(`UPDATE ${b.tabel} SET ca_kunci = ?, ca_kunci_status = ? WHERE id = ? AND ca_kunci_status IS NULL`).run(b.kunciBaru, b.status, b.id);
          } catch (err) {
            // bentrok UNIQUE: kode baru sudah menulis baris berkunci asli → baris lama dibiarkan & ditandai
            b.status = "ambigu"; b.catatan = `bentrok UNIQUE dengan baris berkunci asli (${String(err).slice(0, 80)}) — baris lama TIDAK diubah`; b.kunciBaru = null;
            db.prepare(`UPDATE ${b.tabel} SET ca_kunci_status = 'ambigu' WHERE id = ?`).run(b.id);
          }
        }
      })();
      await jeda();
    }
  }
  const perStatus: Record<string, number> = {};
  for (const b of baris) perStatus[`${b.tabel}:${b.status}`] = (perStatus[`${b.tabel}:${b.status}`] ?? 0) + 1;
  return { terapkan, nDiperiksa: baris.length, perStatus, nTokensDipindai, baris };
}
