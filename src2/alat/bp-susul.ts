// ============================================================================
// BP SUSUL — memasukkan ulang pesan MEMEBADI yang terbit SEBELUM mesin BP hidup (18 Sep 2026).
//   npx tsx src2/alat/bp-susul.ts --sejak-msg=3505 [--kering]
//   npx tsx src2/alat/bp-susul.ts --manual="<CA>|Entry Area 105k-120k|catatan sumber" [--kering]
//
// Perintah pemilik: "yang sudah dikasi dari kemarin dan sudah terjadi ya ga usah diambil.. dari 2 CA terakhir
// saja" → alat ini TIDAK menyapu riwayat; ia hanya menyuapkan pesan mulai msg_id yang disebut (call terbaru)
// lewat jalur yang sama dengan pembaca live (`prosesPesanBp`), jadi aturan, kartu, dan pencatatannya identik.
// `--manual` dipakai bila rencana hanya ada di GAMBAR (DOG 18 Sep: Skenario B Deep Discount dibaca dari
// gambar kiriman pemilik) — kalimat zonanya ditandai MANUAL di kolom `instruksi`, msg_id sintetis ≥ 9.000.000.
// Alat ini tidak pernah menyalakan live dan tidak mengirim order; ia hanya membuat baris ANTRE.
// ============================================================================
import { getConfig } from "../config.js";
import { getDb, kvDel } from "../db/database.js";
import { prosesPesanBp } from "../belajar/mesinBp.js";

const arg = (n: string): string | null => process.argv.find((x) => x.startsWith(`--${n}=`))?.slice(n.length + 3) ?? null;
const kering = process.argv.includes("--kering");

async function main(): Promise<void> {
  const cfg = getConfig().badiPlan;
  const pemilik = cfg.pemilikGrup[0] ?? "anggota#ba34f5";
  const kanalCall = cfg.kanalCall[0] ?? "CA grade A";
  const sejak = arg("sejak-msg");
  const manual = arg("manual");
  let n = 0;
  if (sejak) {
    const kanal = [...new Set([...cfg.kanalCall, ...cfg.kanalInstruksi])];
    const baris = getDb().prepare(
      `SELECT msg_id, pada_pesan, pada_terima, kanal, pengirim, teks FROM badi_pesan
        WHERE msg_id >= ? AND kanal IN (${kanal.map(() => "?").join(",")}) ORDER BY pada_pesan, msg_id`,
    ).all(Number(sejak), ...kanal) as Array<{ msg_id: number; pada_pesan: number; pada_terima: number; kanal: string | null; pengirim: string | null; teks: string }>;
    for (const b of baris) {
      console.log(`${kering ? "[kering] " : ""}msg ${b.msg_id} ${b.kanal} | ${b.pengirim} | ${b.teks.replace(/\s+/g, " ").slice(0, 70)}`);
      if (!kering) await prosesPesanBp({ padaPesan: b.pada_pesan, padaTerima: Date.now(), msgId: b.msg_id, kanal: b.kanal, pengirim: b.pengirim, teks: b.teks });
      n++;
    }
  }
  if (manual) {
    const [ca, kalimat, catatan] = manual.split("|");
    if (!ca || !kalimat) throw new Error("--manual=<CA>|<kalimat zona>|<catatan>");
    const kini = Date.now();
    const id = 9_000_000 + Math.floor(kini / 1000) % 900_000;
    const teks2 = `${kalimat} [MANUAL: ${catatan ?? "dibaca dari gambar rencana kiriman pemilik"}]`;
    console.log(`${kering ? "[kering] " : ""}manual ${ca.slice(0, 8)}… | ${teks2}`);
    if (!kering) {
      await prosesPesanBp({ padaPesan: kini, padaTerima: kini, msgId: id, kanal: kanalCall, pengirim: pemilik, teks: ca });
      await prosesPesanBp({ padaPesan: kini + 1, padaTerima: kini + 1, msgId: id + 1, kanal: kanalCall, pengirim: pemilik, teks: teks2 });
      // Kalimat manual bisa terbaca sebagai "rencana tanpa CA"; jangan sampai diwarisi call berikutnya.
      kvDel("bp_plan_tanpa_ca");
    }
    n += 2;
  }
  // --rencana-berkas=<path> --ca=<CA> [--msg=<id asli>] [--pada=<ms>] : rencana pemilik grup yang teksnya ada di
  // CAPTION gambar (DOG 18 Sep, msg 3540) — disuapkan RENCANA dulu, lalu CA, persis urutan aslinya di grup.
  const berkas = arg("rencana-berkas"); const caRencana = arg("ca");
  if (berkas && caRencana) {
    const { readFileSync } = await import("node:fs");
    const teks = readFileSync(berkas, "utf8");
    const pada = Number(arg("pada") ?? Date.now() - 60_000);
    const id = Number(arg("msg") ?? 9_500_000 + Math.floor(Date.now() / 1000) % 400_000);
    console.log(`${kering ? "[kering] " : ""}rencana ${teks.split(/\r?\n/)[0]} → CA ${caRencana.slice(0, 8)}…`);
    if (!kering) {
      await prosesPesanBp({ padaPesan: pada, padaTerima: Date.now(), msgId: id, kanal: kanalCall, pengirim: pemilik, teks });
      await prosesPesanBp({ padaPesan: pada + 120_000, padaTerima: Date.now(), msgId: id + 1, kanal: kanalCall, pengirim: pemilik, teks: caRencana });
    }
    n += 2;
  }
  await new Promise((r) => setTimeout(r, 1500)); // beri waktu kartu Telegram terkirim
  const antre = getDb().prepare("SELECT id, ticker, varian, status, alasan, zona_bawah, zona_atas, sl_level, tp_json, sumber_tp_sl, supply FROM badi_plan ORDER BY id DESC LIMIT 8").all();
  console.log(`disuapkan ${n} pesan; rencana terbaru:`);
  for (const a of antre) console.log(JSON.stringify(a));
}
main().then(() => process.exit(0)).catch((e) => { console.error(String(e)); process.exit(1); });
