// ============================================================================
// BACKFILL MEDIA + EDIT + FORWARD MEMEBADI — lintasan KEDUA, 18 Sep 2026.
//   MCH_RISET=1 npx tsx src2/alat/backfill-badi-media.ts [--maks=20000] [--keluar=data/badi-media]
//                                                       [--maksUnduh=1200] [--jeda=350] [--kering]
//
// KENAPA ADA LINTASAN KEDUA. Lintasan pertama (`backfill-badi.ts`) hanya menyimpan pesan yang PUNYA TEKS:
// 2.809 dari 3.509 id. Sisa ±700 id adalah media-saja, stiker, pesan layanan, dan pesan terhapus —
// dan di situlah justru rencana entri pemilik grup berada: gambar chart ber-zona ("Entry Area 28k–30k",
// "SKENARIO A — BASE RECLAIM"), kartu PNL, screenshot wallet. Teks saja membuat kita membaca kalimat
// "cari entry area suport garis kuning" tanpa pernah melihat garisnya.
//
// APA YANG DILAKUKAN (hanya MEMBACA — tidak mengirim, tidak join/leave, tidak menekan tombol):
//   Fase 1 — lintasan metadata atas SEMUA pesan: `edit_date`, `fwd_dari`, `punya_media`, `grouped_id`
//            ditulis ke baris `badi_pesan` yang sudah ada (migrasi 094). Tidak ada baris baru, tidak ada
//            `badi_call` baru: lintasan ini tidak boleh mengubah penyebut rekam jejak.
//   Fase 2 — unduh FOTO saja (video/stiker/gif/dokumen dilewati) pada topik yang ada di lingkup, ukuran
//            SEDANG (sisi terpanjang ≤ 1280 px, bukan asli penuh), jeda ≥ 300 ms, dan BERHENTI pada
//            FLOOD_WAIT (bukan mengulang rapat). Berkas yang sudah ada dilewati → aman dijalankan ulang.
//
// LINGKUP MEDIA (perintah pemilik, supaya tidak mengunduh album pribadi anggota):
//   penuh  : CA grade A · TOKEN HOT DI X · RINGKASAN HARIAN · PNL · INFO PENTING · BADI ALPHA
//   terbatas: General & CA DARI MEMBER — hanya kiriman pemilik grup/bot, atau balasan LANGSUNG kepada mereka.
//
// PRIVASI. Sama seperti lintasan pertama: hanya handle bot & pemilik grup (tokenscan/badidog/badidoyo/
// memebadi) yang disimpan apa adanya; pengirim lain menjadi `anggota#<hash>`. Indeks JSON & berkas gambar
// TIDAK ikut commit (data/ gitignored). String sesi tidak pernah dicetak.
//
// SATU KONEKSI SESI. Dijalankan di HOST YANG SAMA dengan bot produksi (cara persis lintasan pertama,
// 18 Sep 2026): auth key MTProto yang sama dari IP berbeda berisiko AUTH_KEY_DUPLICATED dan akan
// mematikan pembaca sesi produksi.
// ============================================================================
import fs from "node:fs";
import path from "node:path";
import { TelegramClient } from "telegram";
import { StringSession } from "telegram/sessions/index.js";
import { getConfig } from "../config.js";
import { getDb } from "../db/database.js";
import { samarkanPengirim } from "../belajar/sumberBadi.js";
import { logger } from "../util/logger.js";

// Disalin sengaja dari `backfill-badi.ts` (bukan diimpor): berkas ini dijalankan di server sebagai berkas
// lepas yang disalin sementara, tanpa menyeret lintasan pertama ikut termuat.
/** Topik forum sebuah pesan: pesan langsung memakai replyToMsgId, balasan memakai replyToTopId, sisanya General (1). */
function topikPesan(rt: { replyToTopId?: number; replyToMsgId?: number; forumTopic?: boolean } | undefined): number {
  if (!rt) return 1;
  if (rt.replyToTopId) return rt.replyToTopId;
  if (rt.forumTopic && rt.replyToMsgId) return rt.replyToMsgId;
  return 1;
}

const arg = (n: string, d: string): string => process.argv.find((x) => x.startsWith(`--${n}=`))?.slice(n.length + 3) ?? d;

/** Topik yang medianya diambil penuh. Nama persis mengikuti `badi.topik` di config. */
const LINGKUP_PENUH = new Set(["CA grade A", "TOKEN HOT DI X", "RINGKASAN HARIAN", "PNL", "INFO PENTING", "BADI ALPHA"]);
/** Topik ramai: hanya media pemilik grup/bot + balasan langsung kepada mereka. */
const LINGKUP_TERBATAS = new Set(["General", "CA DARI MEMBER"]);
/** Handle yang dianggap "pemilik grup / bot" — sama dengan HANDLE_PUBLIK di sumberBadi.ts. */
const RE_PUBLIK = /^(tokenscan|badidog|badidoyo|memebadi)/i;
/**
 * Samaran pemilik grup. `getMessages` tidak selalu mengembalikan `sender.username` (cache entity dingin),
 * jadi pemilik pun jatuh ke `anggota#<hash>` — dan lintasan pertama membuktikan hash mana: `anggota#ba34f5`
 * memegang 121 dari 197 pesan CA grade A, 18 dari 26 RINGKASAN HARIAN, dan ketiga pesan aturan INFO PENTING.
 * Ini PSEUDONIM, bukan identitas: hash-nya tidak bisa dikembalikan ke akun aslinya. Dipakai hanya untuk
 * memutuskan media siapa yang boleh diunduh di topik ramai (General / CA DARI MEMBER).
 */
const SAMARAN_PEMILIK = new Set(["anggota#ba34f5"]);

const slug = (s: string): string => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "lain";
const wib = (ms: number): string => new Date(ms + 7 * 3_600_000).toISOString().replace("T", " ").slice(0, 16) + " WIB";

export interface BarisIndeksMedia {
  msgId: number;
  topId: number;
  kanal: string | null;
  padaPesan: number;
  padaWib: string;
  /** samaran kecuali bot/pemilik grup */
  pengirim: string | null;
  caption: string | null;
  replyTo: number | null;
  editDate: number | null;
  fwdDari: string | null;
  groupedId: string | null;
  berkas: string | null;
  ukuranByte: number | null;
  lebar: number | null;
  tinggi: number | null;
  /** alasan tidak diunduh (null = terunduh) */
  dilewati: string | null;
}

/** Ringkasan asal forward tanpa membuka identitas anggota, dan tanpa panggilan API tambahan. */
export function ringkasFwd(f: unknown): string | null {
  const h = f as {
    fromName?: string;
    postAuthor?: string;
    date?: number;
    fromId?: { channelId?: unknown; userId?: unknown; chatId?: unknown };
  } | undefined;
  if (!h) return null;
  const bagian: string[] = [];
  const ch = h.fromId?.channelId ?? h.fromId?.chatId;
  if (ch != null) bagian.push(`kanal:${String(ch)}`);
  else if (h.fromId?.userId != null) bagian.push(samarkanPengirim(null, String(h.fromId.userId)) ?? "pengguna:?");
  else if (h.fromName) bagian.push(samarkanPengirim(null, h.fromName) ?? "tersembunyi");
  else bagian.push("tak-dikenal");
  if (h.postAuthor) bagian.push(`oleh:${h.postAuthor.slice(0, 40)}`);
  if (h.date) bagian.push(`asli:${new Date(Number(h.date) * 1000).toISOString().slice(0, 16)}`);
  return bagian.join(" ").slice(0, 200);
}

/** Ukuran foto "sedang": terbesar yang sisi terpanjangnya ≤ maksSisi; kalau semua lebih besar, ambil terkecil. */
export function pilihUkuranFoto<T extends { className?: string; w?: number; h?: number; type?: string }>(
  sizes: T[], maksSisi = 1280,
): T | null {
  const nyata = sizes.filter((s) => s.className === "PhotoSize" || s.className === "PhotoSizeProgressive");
  if (nyata.length === 0) return null;
  const urut = [...nyata].sort((a, b) => Math.max(a.w ?? 0, a.h ?? 0) - Math.max(b.w ?? 0, b.h ?? 0));
  const muat = urut.filter((s) => Math.max(s.w ?? 0, s.h ?? 0) <= maksSisi);
  return muat.length > 0 ? muat[muat.length - 1]! : urut[0]!;
}

async function main(): Promise<void> {
  const maks = Number(arg("maks", "20000"));
  const maksUnduh = Number(arg("maksUnduh", "1200"));
  const jeda = Math.max(300, Number(arg("jeda", "350")));
  const keluar = path.resolve(arg("keluar", "data/badi-media"));
  const kering = process.argv.includes("--kering");
  const t = getConfig().telegram;
  const idAlias = (t.chatIdAlias?.memebadi ?? []).find((v) => /^-?\d+$/.test(String(v)));
  if (!t.sesiPengguna || !t.apiId || !t.apiHash) throw new Error("sesi pengguna belum dipasang");
  if (!idAlias) throw new Error("chat id MEMEBADI belum ada di telegram.chatIdAlias.memebadi");
  fs.mkdirSync(keluar, { recursive: true });

  const klien = new TelegramClient(new StringSession(t.sesiPengguna), t.apiId, t.apiHash, {
    connectionRetries: 5, deviceModel: "MemeCoinHunter", appVersion: "v2",
  });
  await klien.connect();
  if (!(await klien.isUserAuthorized())) throw new Error("sesi pengguna tidak sah");
  const ent = await klien.getEntity(Number(idAlias));

  const db = getDb();
  const petaTopik = getConfig().badi.topik;
  const perbarui = db.prepare(
    `UPDATE badi_pesan SET edit_date = ?, fwd_dari = ?, punya_media = ?, grouped_id = ?
     WHERE chat_id = ? AND msg_id = ?`,
  );

  // ── FASE 1 — metadata semua pesan + kumpulkan kandidat foto ──────────────────────────────────
  type Kandidat = { msg: unknown; baris: BarisIndeksMedia; publik: boolean };
  const kandidat: Kandidat[] = [];
  const pengirimPerMsg = new Map<number, { pengirim: string | null; publik: boolean }>();
  const jenisMediaLain = new Map<string, number>();
  // --mulai=<msg_id>: mulai mundur dari id ini (mengambil pesan < id) — untuk menarik gambar lama tertentu tanpa menyapu ulang semuanya.
  let offsetId = Number(arg("mulai", "0")) || 0, dibaca = 0, diperbarui = 0, adaMedia = 0, adaEdit = 0, adaFwd = 0;

  for (;;) {
    const batch = await klien.getMessages(ent, { limit: 100, offsetId });
    if (batch.length === 0) break;
    const tugas: Array<() => void> = [];
    for (const m of batch) {
      const msg = m as unknown as {
        id: number; date: number; message?: string; editDate?: number; groupedId?: unknown; media?: { className?: string };
        photo?: { sizes?: Array<{ className?: string; w?: number; h?: number; type?: string }> };
        video?: unknown; sticker?: unknown; gif?: unknown; document?: unknown; fwdFrom?: unknown;
        sender?: { username?: string }; senderId?: unknown;
        replyTo?: { replyToTopId?: number; replyToMsgId?: number; forumTopic?: boolean };
      };
      dibaca++;
      offsetId = msg.id;
      const topId = topikPesan(msg.replyTo);
      const kanal = petaTopik[String(topId)] ?? null;
      const usernameAsli = msg.sender?.username ?? null;
      const pengirim = samarkanPengirim(usernameAsli, String(msg.senderId ?? "") || null);
      const publik = (!!usernameAsli && RE_PUBLIK.test(usernameAsli)) || (!!pengirim && SAMARAN_PEMILIK.has(pengirim));
      pengirimPerMsg.set(msg.id, { pengirim, publik });

      const fotoAsli = msg.media?.className === "MessageMediaPhoto" ? msg.photo : undefined;
      const punyaMedia = !!msg.media && msg.media.className !== "MessageMediaWebPage";
      const editDate = msg.editDate ? Number(msg.editDate) * 1000 : null;
      const fwdDari = ringkasFwd(msg.fwdFrom);
      const groupedId = msg.groupedId != null ? String(msg.groupedId) : null;
      if (punyaMedia) adaMedia++;
      if (editDate) adaEdit++;
      if (fwdDari) adaFwd++;
      if (punyaMedia && !fotoAsli) {
        const j = msg.sticker ? "stiker" : msg.gif ? "gif" : msg.video ? "video" : msg.document ? "dokumen" : (msg.media?.className ?? "lain");
        jenisMediaLain.set(j, (jenisMediaLain.get(j) ?? 0) + 1);
      }
      if (!kering) {
        tugas.push(() => {
          const r = perbarui.run(editDate, fwdDari, punyaMedia ? 1 : 0, groupedId, String(idAlias), msg.id);
          if (r.changes > 0) diperbarui++;
        });
      }
      if (fotoAsli) {
        const pada = Number(msg.date) * 1000;
        kandidat.push({
          msg: m, publik,
          baris: {
            msgId: msg.id, topId, kanal, padaPesan: pada, padaWib: wib(pada), pengirim,
            caption: (msg.message ?? "").slice(0, 600) || null,
            replyTo: msg.replyTo?.replyToMsgId ?? null,
            editDate, fwdDari, groupedId,
            berkas: null, ukuranByte: null, lebar: null, tinggi: null, dilewati: null,
          },
        });
      }
    }
    if (!kering) db.transaction(() => { for (const f of tugas) f(); })();
    if (dibaca >= maks) break;
    await new Promise((r) => setTimeout(r, 1200)); // jeda sopan ≥1 dtk per 100 pesan (sama dengan lintasan 1)
  }

  // ── FASE 2 — unduh foto dalam lingkup, urut waktu ────────────────────────────────────────────
  kandidat.sort((a, b) => a.baris.padaPesan - b.baris.padaPesan);
  const indeks: BarisIndeksMedia[] = [];
  let diunduh = 0, dilewati = 0, gagal = 0, byteTotal = 0;
  let berhenti: string | null = null;

  for (const k of kandidat) {
    const { baris } = k;
    const kanal = baris.kanal;
    let boleh = false, alasan = "";
    if (kanal && LINGKUP_PENUH.has(kanal)) boleh = true;
    else if (kanal && LINGKUP_TERBATAS.has(kanal)) {
      const induk = baris.replyTo != null ? pengirimPerMsg.get(baris.replyTo) : undefined;
      boleh = k.publik || !!induk?.publik;
      if (!boleh) alasan = "luar-lingkup: media anggota di topik ramai";
    } else alasan = `luar-lingkup: kanal ${kanal ?? "?"}`;
    if (!boleh) { baris.dilewati = alasan; indeks.push(baris); dilewati++; continue; }
    if (diunduh >= maksUnduh) { baris.dilewati = "batas maksUnduh"; indeks.push(baris); dilewati++; continue; }

    const dir = path.join(keluar, slug(kanal ?? `topik-${baris.topId}`));
    fs.mkdirSync(dir, { recursive: true });
    const berkas = path.join(dir, `${baris.msgId}.jpg`);
    const rel = path.relative(keluar, berkas).replace(/\\/g, "/");
    if (fs.existsSync(berkas)) {
      const st = fs.statSync(berkas);
      baris.berkas = rel; baris.ukuranByte = st.size; indeks.push(baris); diunduh++; byteTotal += st.size;
      continue;
    }
    if (kering) { baris.dilewati = "kering"; indeks.push(baris); dilewati++; continue; }

    const sizes = ((k.msg as { photo?: { sizes?: Array<{ className?: string; w?: number; h?: number; type?: string }> } }).photo?.sizes ?? []);
    const ukuran = pilihUkuranFoto(sizes);
    try {
      // thumb harus berupa STRING tipe ukuran ("m"/"x"/"y"), bukan objeknya: getThumb() GramJS 2.26 hanya
      // mengenali objek PhotoSize/PhotoCachedSize/PhotoStrippedSize/VideoSize — PhotoSizeProgressive (dipakai
      // hampir semua screenshot besar) jatuh ke `undefined` dan downloadMedia diam-diam menulis 0 byte.
      // Gejalanya pada lintasan 18:16 WIB: 72 dari 75 foto "berkas kosong", hanya 3 yang PhotoSize biasa.
      const tipe = ukuran?.type;
      await klien.downloadMedia(k.msg as never, tipe ? { outputFile: berkas, thumb: tipe as never } : { outputFile: berkas });
      const st = fs.existsSync(berkas) ? fs.statSync(berkas) : null;
      baris.berkas = st ? rel : null;
      baris.ukuranByte = st?.size ?? null;
      baris.lebar = (ukuran as { w?: number } | null)?.w ?? null;
      baris.tinggi = (ukuran as { h?: number } | null)?.h ?? null;
      if (st) { diunduh++; byteTotal += st.size; } else { baris.dilewati = "berkas kosong"; gagal++; }
    } catch (err) {
      const pesan = String(err);
      baris.dilewati = `gagal: ${pesan.slice(0, 120)}`;
      gagal++;
      if (/FLOOD_WAIT|FLOOD|Too Many Requests/i.test(pesan)) { berhenti = pesan.slice(0, 160); indeks.push(baris); break; }
    }
    indeks.push(baris);
    await new Promise((r) => setTimeout(r, jeda));
  }

  await klien.disconnect();

  const perKanal = new Map<string, { kandidat: number; terunduh: number }>();
  for (const b of indeks) {
    const k = b.kanal ?? `topik ${b.topId}`;
    const v = perKanal.get(k) ?? { kandidat: 0, terunduh: 0 };
    v.kandidat++; if (b.berkas) v.terunduh++;
    perKanal.set(k, v);
  }
  const ringkas = {
    dibuat: Date.now(),
    dibuatWib: wib(Date.now()),
    chatId: String(idAlias),
    pesanDibaca: dibaca,
    barisDiperbarui: diperbarui,
    pesanPunyaMedia: adaMedia,
    pesanDisunting: adaEdit,
    pesanForward: adaFwd,
    fotoKandidat: kandidat.length,
    fotoTerunduh: diunduh,
    fotoDilewati: dilewati,
    fotoGagal: gagal,
    megabyte: Math.round((byteTotal / 1e6) * 10) / 10,
    berhentiKarena: berhenti,
    mediaBukanFoto: Object.fromEntries([...jenisMediaLain.entries()].sort((a, b) => b[1] - a[1])),
    perKanal: Object.fromEntries([...perKanal.entries()].sort((a, b) => b[1].kandidat - a[1].kandidat)),
  };
  fs.writeFileSync(path.join(keluar, "indeks.json"), JSON.stringify({ ringkas, media: indeks }, null, 1), "utf8");

  logger.info(`backfill media MEMEBADI: ${dibaca} pesan, ${diunduh} foto terunduh (${ringkas.megabyte} MB)`);
  console.log(JSON.stringify(ringkas, null, 1));
}

if (process.argv[1]?.includes("backfill-badi-media")) {
  main().then(() => process.exit(0)).catch((e) => { console.error(String(e).slice(0, 400)); process.exit(1); });
}
