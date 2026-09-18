// ============================================================================
// BACKFILL RIWAYAT MEMEBADI — 18 Sep 2026.
//   npx tsx src2/alat/backfill-badi.ts [--maks=20000] [--kering]
//
// Menarik mundur riwayat grup MEMEBADI lewat sesi pengguna yang SUDAH ADA (hanya membaca: tidak mengirim
// pesan, tidak join/leave, tidak menyentuh tombol) dan menyimpannya ke `badi_pesan` dengan `backfill = 1`.
//
// KENAPA backfill DIPISAH. Riwayat dipakai untuk MEMAHAMI cara kerja mereka (topik apa untuk apa, urutan
// gerbang, kebiasaan jam, rasio pamer) — BUKAN untuk menghitung rekam jejak. Menghitung hit rate dari call
// yang sudah kita tahu hasilnya adalah look-ahead: kita hanya melihat call yang tersisa di layar, lengkap
// dengan kartu pamernya. Karena itu backfill TIDAK PERNAH membuat baris `badi_call`; rekam jejak yang sah
// hanya tumbuh dari pesan yang masuk lewat pembaca sesi setelah kita bergabung (backfill = 0).
//
// PRIVASI. Percakapan anggota adalah data pribadi orang lain. Hanya handle bot & pemilik grup yang disimpan
// apa adanya (tokenscan/badidog/badidoyo); pengirim lain menjadi `anggota#<hash>` yang konsisten antar-run
// tetapi tidak bisa dikembalikan ke identitas aslinya di dokumen mana pun.
// ============================================================================
import { TelegramClient } from "telegram";
import { StringSession } from "telegram/sessions/index.js";
import { getConfig } from "../config.js";
import { getDb } from "../db/database.js";
import { samarkanPengirim, uraiPesanBadi } from "../belajar/sumberBadi.js";
import { logger } from "../util/logger.js";

/** Topik forum sebuah pesan: pesan langsung memakai replyToMsgId, balasan memakai replyToTopId, sisanya General (1). */
export function topikPesan(rt: { replyToTopId?: number; replyToMsgId?: number; forumTopic?: boolean } | undefined): number {
  if (!rt) return 1;
  if (rt.replyToTopId) return rt.replyToTopId;
  if (rt.forumTopic && rt.replyToMsgId) return rt.replyToMsgId;
  return 1;
}

const arg = (n: string, d: string): string => process.argv.find((x) => x.startsWith(`--${n}=`))?.slice(n.length + 3) ?? d;

async function main(): Promise<void> {
  const maks = Number(arg("maks", "20000"));
  const kering = process.argv.includes("--kering");
  const t = getConfig().telegram;
  const idAlias = (t.chatIdAlias?.memebadi ?? []).find((v) => /^-?\d+$/.test(String(v)));
  if (!t.sesiPengguna || !t.apiId || !t.apiHash) throw new Error("sesi pengguna belum dipasang");
  if (!idAlias) throw new Error("chat id MEMEBADI belum ada di telegram.chatIdAlias.memebadi");

  const klien = new TelegramClient(new StringSession(t.sesiPengguna), t.apiId, t.apiHash, {
    connectionRetries: 5, deviceModel: "MemeCoinHunter", appVersion: "v2",
  });
  await klien.connect();
  if (!(await klien.isUserAuthorized())) throw new Error("sesi pengguna tidak sah");
  const ent = await klien.getEntity(Number(idAlias));

  const db = getDb();
  const sisip = db.prepare(
    `INSERT OR IGNORE INTO badi_pesan (pada_pesan, pada_terima, chat, chat_id, top_id, kanal, msg_id, pengirim,
       jenis, ticker, status, mcap_saat, klaim_kali, klaim_durasi_menit, ca_json, teks, backfill)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
  );
  const petaTopik = getConfig().badi.topik;

  let offsetId = 0, dibaca = 0, disimpan = 0;
  const perTopik = new Map<string, number>();
  for (;;) {
    const batch = await klien.getMessages(ent, { limit: 100, offsetId });
    if (batch.length === 0) break;
    const baris: Array<() => void> = [];
    for (const msg of batch) {
      dibaca++;
      offsetId = msg.id;
      const teks = (msg as unknown as { message?: string }).message ?? "";
      if (!teks) continue;
      const rt = (msg as unknown as { replyTo?: { replyToTopId?: number; replyToMsgId?: number; forumTopic?: boolean } }).replyTo;
      const topId = topikPesan(rt);
      const kanal = petaTopik[String(topId)] ?? null;
      const kartu = uraiPesanBadi(teks, { kanal });
      const s = (msg as unknown as { sender?: { username?: string }; senderId?: unknown }).sender;
      const pengirim = samarkanPengirim(s?.username ?? null, String((msg as unknown as { senderId?: unknown }).senderId ?? "") || null);
      const pada = Number((msg as unknown as { date: number }).date) * 1000;
      perTopik.set(kanal ?? `topik ${topId}`, (perTopik.get(kanal ?? `topik ${topId}`) ?? 0) + 1);
      baris.push(() => {
        const r = sisip.run(pada, pada, "memebadi", String(idAlias), topId, kanal, msg.id, pengirim,
          kartu.jenis, kartu.ticker, kartu.status, kartu.mcapSaat, kartu.klaimKali, kartu.klaimDurasiMenit,
          JSON.stringify(kartu.ca), teks.slice(0, 4000));
        if (r.changes > 0) disimpan++;
      });
    }
    if (!kering) db.transaction(() => { for (const f of baris) f(); })();
    if (dibaca >= maks) break;
    await new Promise((r) => setTimeout(r, 1200)); // jeda sopan ≥1 dtk per 100 pesan
  }
  await klien.disconnect();
  logger.info(`backfill MEMEBADI: ${dibaca} pesan dibaca, ${disimpan} baru disimpan`);
  console.log(`dibaca=${dibaca} disimpan=${disimpan}`);
  for (const [k, n] of [...perTopik.entries()].sort((a, b) => b[1] - a[1])) console.log(`  ${k}: ${n}`);
}

// Cocok PERSIS berkas ini: `includes("backfill-badi")` juga benar untuk backfill-badi-media.ts yang
// mengimpor topikPesan() dari sini — lintasan pertama tidak boleh ikut jalan saat lintasan kedua dipanggil.
if (/backfill-badi\.[cm]?ts$/.test(process.argv[1] ?? "")) {
  main().then(() => process.exit(0)).catch((e) => { console.error(String(e).slice(0, 400)); process.exit(1); });
}
