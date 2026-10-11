import fs from "node:fs";
import path from "node:path";
import { Api, TelegramClient, utils } from "telegram";
import { StringSession } from "telegram/sessions/index.js";
import { NewMessage, type NewMessageEvent } from "telegram/events/index.js";
import { prosesAlertFomo } from "../belajar/alertFomo.js";
import { simpanThesisCopyfomo } from "../belajar/thesisKol.js";
import { getConfig } from "../config.js";
import { getDb, kvGet, kvSet, kvSetJson } from "../db/database.js";
import { catatCallSmartMoney } from "../belajar/callSmartMoney.js";
import {
  chatScanAktif, pasangScanGrup, terimaBalasanScan,
  type DialogRingkas, type KlienScan, type PesertaRingkas,
} from "../belajar/scanGrup.js";
import { notify, notifyArc, notifySinyal } from "../events.js";
import { ekstrakCa } from "../util/ca.js";
import { logger } from "../util/logger.js";

// ============================================================================
// PEMBACA DM LEWAT SESI AKUN USER (MTProto / GramJS).
//
// Bot API tidak bisa membaca DM bot lain (copyfomo). Dengan STRING SESI yang dibuat
// user sendiri (scripts/buat-sesi-telegram.cjs), proses ini masuk sebagai akun user,
// HANYA MEMBACA pesan masuk dari pengirim yang terdaftar di telegram.dmPantau,
// menyimpannya mentah ke tabel dm_pantau, dan meneruskan CA yang ditemukan ke jalur
// "call smart money" (nama caller ikut bila terbaca). Menulis HANYA lewat dua jalur berpagar: scan grup dan
// kirimKartuLewatAkun (kartu ke topik GanCrypto, disetujui pemilik 24 Sep 2026). Tidak pernah menekan tombol.
// ============================================================================

let klien: TelegramClient | null = null;
let timerReaksi: NodeJS.Timeout | null = null;
// Entitas dialog (id bertanda Bot API, mis. -100…) → dipakai jalur KIRIM KARTU ke grup pipa (lihat kirimKartuLewatAkun).
const entitasDialog = new Map<string, unknown>();
const riwayatKirim: number[] = [];
let antreanKirim: Promise<unknown> = Promise.resolve();

/**
 * KIRIM KARTU LEWAT AKUN PEMILIK ke topik grup GanCrypto (24 Sep 2026, perintah & persetujuan pemilik: Phanes tidak membaca
 * pesan bot — bot Telegram tidak bisa membaca pesan bot lain — jadi kartu Conviction/Top Tier/Early dikirim oleh akun
 * manusia; Phanes membaca CA di dalamnya). JALUR MENULIS KEDUA sesi ini (pertama: scan grup). Pagar keras:
 *   - hanya chat telegram.grupPipa.chatId, hanya topik di telegram.kirimLewatAkun.topik;
 *   - isi = kartu buatan bot sendiri (HTML), wajib memuat satu CA sah; tidak ada teks bebas dari luar;
 *   - maks telegram.kirimLewatAkun.maksPerJam per jam, antre berurutan dengan jeda ≥ 3 dtk; saklar .aktif.
 * Mengembalikan false bila tidak dikirim → pemanggil (bot.ts) mengirim lewat bot sebagai cadangan.
 */
export function kirimKartuLewatAkun(topik: string, threadId: number, teksHtml: string): Promise<boolean> {
  const tugas = antreanKirim.then(() => kirimSatu(topik, threadId, teksHtml));
  antreanKirim = tugas.catch(() => undefined);
  return tugas;
}
async function kirimSatu(topik: string, threadId: number, teksHtml: string): Promise<boolean> {
  const tg = getConfig().telegram;
  const cfgK = tg.kirimLewatAkun;
  if (!cfgK.aktif || !klien || !tg.grupPipa.chatId || !cfgK.topik.includes(topik)) return false;
  if (!/<code>(0x[0-9a-fA-F]{40}|[1-9A-HJ-NP-Za-km-z]{32,44})<\/code>/.test(teksHtml)) return false; // hanya kartu ber-CA
  const now = Date.now();
  while (riwayatKirim.length && now - riwayatKirim[0]! > 3_600_000) riwayatKirim.shift();
  if (riwayatKirim.length >= cfgK.maksPerJam) { logger.warn("kirim lewat akun: batas per jam tercapai → bot"); return false; }
  const terakhir = riwayatKirim[riwayatKirim.length - 1] ?? 0;
  if (now - terakhir < 3000) await new Promise((r) => setTimeout(r, 3000 - (now - terakhir)));
  let peer = entitasDialog.get(String(tg.grupPipa.chatId));
  if (!peer) {
    // akun mungkin baru ditambahkan ke grup sesudah bot mulai → coba resolve langsung, simpan bila berhasil
    try { peer = await klien.getEntity(tg.grupPipa.chatId as never); entitasDialog.set(String(tg.grupPipa.chatId), peer); } catch { peer = undefined; }
  }
  if (!peer) { logger.warn(`kirim lewat akun: grup ${tg.grupPipa.chatId} tidak ada di dialog akun (akun belum join?) → bot`); return false; }
  try {
    const hasil = await klien.sendMessage(peer as never, { message: teksHtml, replyTo: threadId, parseMode: "html", linkPreview: false }) as { id?: number } | undefined;
    riwayatKirim.push(Date.now());
    // 28 Sep 2026: boss tidak melihat kartu early 2 jam padahal job mencatat 44 kartu → catat tautan pesan supaya bisa dilacak.
    const idGrup = String(tg.grupPipa.chatId).replace(/^-100/, "");
    logger.info(`kirim lewat akun: ${topik} → https://t.me/c/${idGrup}/${threadId}/${hasil?.id ?? "?"}`);
    return true;
  } catch (err) { logger.warn({ err: String(err) }, "kirim lewat akun gagal → bot"); return false; }
}

export async function mulaiSesiPengguna(): Promise<boolean> {
  const cfg = getConfig().telegram;
  if (!cfg.sesiPengguna || !cfg.apiId || !cfg.apiHash) return false;
  const pantau = new Set(cfg.dmPantau.map((u) => u.replace(/^@/, "").toLowerCase()));
  const chatPantau = new Set(cfg.chatPantau.map((u) => u.replace(/^@/, "").toLowerCase()));
  // Channel repost tweet (varian T, 10 Sep 2026): ikut dicatat ke dm_pantau seperti chatCatatSaja, lalu diurai tweetPemicu.ts
  const chatTweet = new Set(getConfig().tweet.chats.map((u) => u.replace(/^@/, "").toLowerCase()));
  // Varian AP (17 Sep 2026, riset hasil-b): grup alpha yang postingan pertamanya dipakai sebagai titik masuk paper
  const chatAp = new Set(getConfig().ap.chats.map((u) => u.replace(/^@/, "").toLowerCase()));
  // Sumber BADI (18 Sep 2026): grup MEMEBADI hanya DICATAT & DIUKUR (badi_pesan/badi_call). Tidak pernah
  // memicu posisi/kartu/antrean call — lihat belajar/sumberBadi.ts dan docs/riset/sumber-badi.md.
  const cfgBadi = getConfig().badi;
  const chatBadi = new Set(cfgBadi.aktif ? cfgBadi.chats.map((u) => u.replace(/^@/, "").toLowerCase()) : []);
  const chatCatat = new Set([...cfg.chatCatatSaja.map((u) => u.replace(/^@/, "").toLowerCase()), ...chatTweet, ...chatBadi]);
  // alias → label: grup tanpa username dicocokkan lewat chat id atau judul persis (config telegram.chatIdAlias)
  const aliasKeLabel = new Map<string, string>();
  for (const [label, daftar] of Object.entries(cfg.chatIdAlias ?? {})) {
    const l = label.replace(/^@/, "").toLowerCase();
    for (const v of daftar) { const k = String(v).trim().toLowerCase(); if (k) aliasKeLabel.set(k, l); }
  }
  try {
    klien = new TelegramClient(new StringSession(cfg.sesiPengguna), cfg.apiId, cfg.apiHash, {
      connectionRetries: 10,
      deviceModel: "MemeCoinHunter",
      appVersion: "v2",
    });
    await klien.connect();
    if (!(await klien.isUserAuthorized())) {
      logger.warn("Sesi pengguna Telegram tidak sah/kedaluwarsa — buat ulang dengan scripts/buat-sesi-telegram.cjs");
      await klien.disconnect();
      klien = null;
      return false;
    }
    const me = await klien.getMe();
    const namaSaya = (me as { username?: string; firstName?: string }).username ?? (me as { firstName?: string }).firstName ?? "?";
    // KESEHATAN CHAT (10 Sep 2026 malam, user: "pembaca alpha kok ga keliatan"): Whale_AI_net/elonalert/elonvitalikalerts
    // tidak pernah masuk dm_pantau. Saat mulai, daftar dialog akun dibaca sekali (juga mengisi cache entity GramJS) dan tiap
    // chat yang dikonfigurasi ditandai ditemukan/tidak → kv sesi_chat_status (tab Alpha dashboard) + log peringatan.
    // GRUP SCAN: daftar dialog dipakai ulang untuk me-resolve chat whitelist (belajar/scanGrup.ts).
    const daftarDialog: DialogRingkas[] = [];
    try {
      const dialogs = await klien.getDialogs({ limit: 500 });
      const peta = new Map<string, { jenis: string; judul: string | null }>();
      for (const d of dialogs) {
        const e = d.entity as unknown as { username?: string; title?: string; firstName?: string; broadcast?: boolean; megagroup?: boolean; className?: string } | undefined;
        const jenis = e?.broadcast ? "channel" : e?.megagroup ? "supergroup" : e?.className === "User" ? "user" : "grup";
        const info = { jenis, judul: e?.title ?? e?.firstName ?? null };
        // Sisa migrasi grup→supergrup ikut muncul dengan judul yang SAMA (kasus nyata "Scan Group", 18 Sep 2026)
        // dan akan membuat resolusi ambigu. Yang mati/ditinggalkan dibuang di sini, bukan ditebak belakangan.
        const mati = (e as unknown as { deactivated?: boolean; left?: boolean } | undefined);
        if (e?.title && !mati?.deactivated && !mati?.left) daftarDialog.push({ id: String((d as { id?: unknown }).id ?? ""), judul: e.title, entity: d.entity });
        if (e?.title && !mati?.deactivated && !mati?.left) entitasDialog.set(String((d as { id?: unknown }).id ?? ""), d.entity);
        if (e?.username) peta.set(e.username.toLowerCase(), info);
        // grup tanpa username: kenali lewat alias (chat id atau judul persis)
        const idStr = String((d as { id?: unknown }).id ?? "").toLowerCase();
        const lbl = aliasKeLabel.get(idStr) ?? aliasKeLabel.get((e?.title ?? "").trim().toLowerCase());
        if (lbl) peta.set(lbl, info);
      }
      const semua = new Set([...pantau, ...chatPantau, ...chatCatat]);
      const status: Record<string, { ditemukan: boolean; jenis: string | null; judul: string | null }> = {};
      const hilang: string[] = [];
      for (const c of semua) { const p = peta.get(c); status[c] = { ditemukan: !!p, jenis: p?.jenis ?? null, judul: p?.judul ?? null }; if (!p) hilang.push("@" + c); }
      // Yang tidak ada di dialog: coba RESOLVE username (baca saja, tidak join) supaya jelas bedanya
      // "username salah/tidak ada" vs "ada tapi akun belum join". User memutuskan sendiri untuk join.
      for (const c of hilang.map((h) => h.slice(1))) {
        try {
          const e = (await klien.getEntity(c)) as unknown as { title?: string; firstName?: string; broadcast?: boolean; megagroup?: boolean; participantsCount?: number; className?: string };
          const jenis = e.broadcast ? "channel" : e.megagroup ? "supergroup" : e.className === "User" ? "user" : "grup";
          status[c] = { ditemukan: false, jenis, judul: e.title ?? e.firstName ?? null };
          logger.warn(`Sesi pengguna: @${c} ADA di Telegram ("${e.title ?? e.firstName ?? "?"}", ${jenis}${e.participantsCount ? `, ${e.participantsCount} anggota` : ""}) tapi AKUN BELUM JOIN — buka t.me/${c} lalu Join, pesannya baru bisa terbaca`);
        } catch (err) {
          status[c] = { ditemukan: false, jenis: null, judul: null };
          logger.warn(`Sesi pengguna: @${c} TIDAK BISA di-resolve (${String(err).slice(0, 80)}) — username salah, grup privat, atau butuh tautan undangan`);
        }
      }
      kvSetJson("sesi_chat_status", status);
      kvSet("sesi_chat_status_pada", String(Date.now()));
      if (hilang.length > 0) logger.warn(`Sesi pengguna: ${hilang.length} chat yang dikonfigurasi TIDAK ADA di daftar dialog akun (belum join / username salah): ${hilang.join(", ")} — pesannya tidak akan pernah terbaca`);
      logger.info(`Sesi pengguna: ${dialogs.length} dialog dibaca, ${semua.size - hilang.length}/${semua.size} chat konfigurasi ditemukan`);
    } catch (err) { logger.warn({ err: String(err) }, "Sesi pengguna: gagal membaca daftar dialog"); }

    // ── GRUP SCAN (Rick/TokenScan) — SATU-SATUNYA jalur MENULIS lewat sesi ini ──────────────────
    // Pagar keras & alasannya ada di `belajar/scanGrup.ts`. Di sini hanya: serahkan klien yang SUDAH hidup
    // (tidak pernah membuat koneksi sesi kedua) + daftar dialog + cara membaca peserta. Gagal resolve /
    // verifikasi → fitur mati sendiri, sesi pembaca tetap jalan seperti biasa.
    try {
      const klienScan = klien as unknown as KlienScan;
      await pasangScanGrup(klienScan, daftarDialog, async (peer): Promise<PesertaRingkas[]> => {
        const ps = await klien!.getParticipants(peer as never, { limit: 100 });
        return [...ps].map((p) => {
          const u = p as unknown as { username?: string; usernames?: Array<{ username?: string }>; firstName?: string; title?: string; bot?: boolean };
          return {
            username: u.username ?? u.usernames?.[0]?.username ?? null,
            nama: u.firstName ?? u.title ?? null,
            bot: !!u.bot,
          };
        });
      });
    } catch (err) { logger.warn({ err: String(err) }, "Sesi pengguna: grup scan gagal dipasang (fitur mati, pembaca tetap jalan)"); }

    const chatAsingDicatat = new Set<string>();
    // 11 Okt 2026 (boss: "di dalam group itu banyak pesan woi"): channel @sambelikanlabs (PHOENIX) ditemukan & di-join, tetapi
    // Telegram TIDAK mengirim update NewMessage untuk channel itu (0 pesan sejak 5 Okt) → riwayat channel phoenix.chats DITARIK tiap
    // 60 dtk (getMessages 30 terakhir) dan dicatat ke dm_pantau dengan format sama; UNIQUE(chat_id, msg_id) mencegah dobel.
    const tarikChannel = async (): Promise<void> => {
      const pc = getConfig().phoenix;
      if (!pc.aktif || !klien) return;
      for (const c of pc.chats.map((u) => u.replace(/^@/, "").toLowerCase())) {
        try {
          const ent = await klien.getEntity(c);
          const pesan = await klien.getMessages(ent, { limit: 30 });
          const st = getDb().prepare("INSERT OR IGNORE INTO dm_pantau (pada, dari, chat_id, msg_id, teks, ca_json, topik_id) VALUES (?, ?, ?, ?, ?, ?, NULL)");
          let baru = 0;
          for (const m of [...pesan].reverse()) {
            const teks = m.message ?? "";
            if (!teks) continue;
            const r = st.run(Number(m.date) * 1000 || Date.now(), `${c}/?`, String(m.chatId ?? ""), m.id, teks.slice(0, 4000), JSON.stringify(ekstrakCa(teks)));
            baru += r.changes;
          }
          if (baru) { kvSet(`sesi_chat_terakhir_${c}`, String(Date.now())); logger.info(`Sesi pengguna: tarik @${c} → ${baru} pesan baru`); }
        } catch (err) { logger.warn({ err: String(err).slice(0, 120) }, `Sesi pengguna: tarik @${c} gagal`); }
      }
    };
    void tarikChannel();
    setInterval(() => { void tarikChannel(); }, 60_000);
    klien.addEventHandler(async (ev: NewMessageEvent) => {
      try {
        const msg = ev.message;
        const diterima = Date.now(); // sebelum getSender/getChat — dipakai ukur latensi channel repost tweet
        const teks = msg.message ?? "";
        if (!teks) return;
        const pengirim = (await msg.getSender().catch(() => null)) as { username?: string; firstName?: string; bot?: boolean } | null;
        const namaPengirim = (pengirim?.username ?? "").toLowerCase();
        // GRUP SCAN: kartu balasan Rick/TokenScan ditempel ke permintaan yang menunggu di belajar/scanGrup.ts.
        // Tidak memicu posisi, kartu, atau antrean call apa pun — grup ini bukan sumber sinyal, hanya alat ukur.
        if (chatScanAktif(String(msg.chatId ?? ""))) {
          const rt = (msg as unknown as { replyTo?: { replyToMsgId?: number } }).replyTo;
          terimaBalasanScan({
            chatId: String(msg.chatId ?? ""), msgId: msg.id, balasKe: rt?.replyToMsgId ?? null,
            pengirim: pengirim?.username ?? pengirim?.firstName ?? null, teks, pada: diterima,
          });
          return;
        }
        // Channel/grup yang dipantau: cocokkan username chat-nya (pengirim bisa siapa saja)
        let namaChat = "";
        type ChatInfo = { username?: string; title?: string; broadcast?: boolean; megagroup?: boolean };
        let chatInfo: ChatInfo | null = null;
        if (chatPantau.size > 0 || chatCatat.size > 0) {
          chatInfo = (await msg.getChat().catch(() => null)) as unknown as ChatInfo | null;
          namaChat = (chatInfo?.username ?? "").toLowerCase();
          // tanpa username → coba alias lewat chat id atau judul persis
          if (!namaChat) namaChat = aliasKeLabel.get(String(msg.chatId ?? "").toLowerCase()) ?? aliasKeLabel.get((chatInfo?.title ?? "").trim().toLowerCase()) ?? "";
        }
        const dariDm = pantau.has(namaPengirim);
        const dariChat = namaChat !== "" && chatPantau.has(namaChat);
        const catatSaja = namaChat !== "" && chatCatat.has(namaChat);
        if (!dariDm && !dariChat && !catatSaja) {
          // channel/supergroup lain yang akunnya ikuti tapi tidak dikonfigurasi → catat sekali per proses (bahan cek username)
          if (chatInfo && (chatInfo.broadcast || chatInfo.megagroup) && !chatAsingDicatat.has(namaChat || chatInfo.title || "?")) {
            chatAsingDicatat.add(namaChat || chatInfo.title || "?");
            logger.info(`Sesi pengguna: pesan dari ${namaChat ? "@" + namaChat : "(tanpa username)"} "${chatInfo.title ?? "?"}" id ${String(msg.chatId ?? "?")} tidak dipantau — tambahkan username/id ini ke telegram.chatCatatSaja atau telegram.chatIdAlias bila ingin dibaca`);
          }
          return;
        }
        kvSet(`sesi_chat_terakhir_${dariDm ? namaPengirim : namaChat}`, String(Date.now()));
        const nama = dariDm ? namaPengirim : `${namaChat}/${namaPengirim || pengirim?.firstName || "?"}`;
        const ca = ekstrakCa(teks);
        const chatId = String(msg.chatId ?? "");
        const padaDm = Date.now();
        // Topik forum (23 Sep 2026, uji kertas AWSnum topik gmgn): sama dengan logika Badi di bawah; NULL bila bukan grup forum.
        const rtTopik = (msg as unknown as { replyTo?: { replyToTopId?: number; replyToMsgId?: number; forumTopic?: boolean } }).replyTo;
        const topikId = (chatInfo as { forum?: boolean } | null)?.forum ? (rtTopik?.replyToTopId ?? (rtTopik?.forumTopic ? rtTopik.replyToMsgId : undefined) ?? 1) : null;
        const rDm = getDb()
          .prepare("INSERT OR IGNORE INTO dm_pantau (pada, dari, chat_id, msg_id, teks, ca_json, topik_id) VALUES (?, ?, ?, ?, ?, ?, ?)")
          .run(padaDm, nama, chatId, msg.id, teks.slice(0, 4000), JSON.stringify(ca), topikId);
        // UJI KERTAS grup early (AWSnum): proses LANGSUNG saat pesan tiba → harga "aped" ±1 dtk sesudah pesan. Tidak ditunggu.
        if (namaChat !== "" && ca.length > 0 && getConfig().ujiKertas.aktif && getConfig().ujiKertas.grup.some((g) => g.aktif && g.chat.toLowerCase() === namaChat)) {
          const { catatBarisUji } = await import("../belajar/ujiKertas.js");
          void catatBarisUji({ pada: diterima, dari: nama, topik_id: topikId, ca_json: JSON.stringify(ca), teks }).catch((err) => logger.warn({ err: String(err) }, "uji kertas langsung gagal"));
        }
        if (namaChat !== "" && chatTweet.has(namaChat)) {
          // Varian T: urai tweet tokoh → kata kunci → token narasi (paper). Tidak ditunggu agar pembaca DM tidak tertahan.
          const { prosesPesanTweet } = await import("../belajar/tweetPemicu.js");
          void prosesPesanTweet({ pada: diterima, chat: namaChat, msgId: msg.id, teks }).catch((err) => logger.warn({ err: String(err) }, "tweet pemicu gagal"));
          return;
        }
        // VARIAN AP — JALUR CEPAT POST PERTAMA GRUP ALPHA (17 Sep 2026, riset docs/riset/hasil-b.md): satu-satunya aturan
        // masuk yang lolos uji fee nyata adalah post PERTAMA sebuah token di @fomomulti (Solana), dan edge-nya habis
        // dalam beberapa menit (45 dtk tanpa-terbaik +1110.6 → 3 mnt +539.8 → 10 mnt −226.6). Karena itu keputusan
        // diambil DI SINI dari regex CA — tanpa menunggu tick pembacaAlpha (5 mnt) dan tanpa panggilan LLM.
        // Tidak ditunggu (void) supaya pembaca DM tidak tertahan penyegaran harga di bukaPosisiUji.
        if (namaChat !== "" && chatAp.has(namaChat) && ca.length > 0) {
          const { prosesPostAlphaAp } = await import("../belajar/apPostAlpha.js");
          void prosesPostAlphaAp({ pada: diterima, chat: namaChat, msgId: msg.id, teks }).catch((err) => logger.warn({ err: String(err) }, "varian AP gagal"));
        }
        // SUMBER BADI — catat & ukur saja (tidak ada posisi, kartu, atau antrean call). Topik forum dibaca dari
        // replyTo: pesan langsung di topik memakai replyToMsgId, balasan di dalamnya memakai replyToTopId.
        // Pesan TANPA replyTo di grup forum berarti topik umum (General, id 1) — 18 Sep 2026: tiga pesan live
        // pertama tercatat dengan kanal NULL karena ini, padahal backfill memetakannya ke General.
        if (namaChat !== "" && chatBadi.has(namaChat)) {
          const rt = (msg as unknown as { replyTo?: { replyToTopId?: number; replyToMsgId?: number; forumTopic?: boolean } }).replyTo;
          const topId = rt?.replyToTopId ?? (rt?.forumTopic ? rt.replyToMsgId : undefined) ?? 1;
          const { prosesPesanBadi, samarkanPengirim } = await import("../belajar/sumberBadi.js");
          const konteks = await konteksBadi(msg, chatId, ca.length > 0);
          void prosesPesanBadi({
            ...konteks,
            padaPesan: Number(msg.date) * 1000, padaTerima: diterima, chat: namaChat, chatId,
            topId, msgId: msg.id,
            // percakapan anggota = data pribadi orang lain: hanya handle bot/pemilik grup yang disimpan apa
            // adanya, sisanya jadi anggota#<hash> yang konsisten dengan backfill (backfill-badi.ts).
            pengirim: samarkanPengirim(namaPengirim || null, String((msg as unknown as { senderId?: unknown }).senderId ?? "") || null),
            teks,
            // 18 Sep 2026 (migrasi 094): media/edit/forward ikut direkam. Rencana entri pemilik grup sering
            // berupa GAMBAR chart ber-zona, dan ringkasan harian mereka disunting berkali-kali dalam sehari.
            ...jejakMediaBadi(msg),
          }).catch((err) => logger.warn({ err: String(err) }, "sumber BADI gagal"));
          // REAKSI (26 Sep 2026, migrasi 152): baris badi_pesan sudah tertulis sinkron di awal prosesPesanBadi → reaksi yang sudah ada
          // saat pesan dibaca ikut dicatat (hanya pesan badidogbot di 3 topik; disaring rekamReaksiBadi). Biasanya kosong — reaksi
          // datang belakangan dan ditangkap update UpdateMessageReactions + pindai ulang 5 mnt.
          if ((msg as unknown as { reactions?: unknown }).reactions) void rekamReaksiLive(chatId, msg.id, (msg as unknown as { reactions?: unknown }).reactions, "pesan");
          return;
        }
        if (catatSaja) return; // sumber riset (user 7 Sep 2026: channel Cielo/topfomo/alpha) — dicatat saja, tidak memicu apa pun
        if (ca.length === 0) {
          logger.debug(`DM @${nama} tanpa CA: ${teks.slice(0, 80).replace(/\s+/g, " ")}`);
          return;
        }
        // Alert transaksi copyfomo punya format tetap → parser khusus (beli → antrean call +
        // uji F; jual → peringatan bila kita pegang; semua → tabel kol_alert untuk riset)
        if (namaPengirim === "copyfomo_bot") {
          const ringkas = await prosesAlertFomo(teks);
          if (ringkas) { notify(`📨 copyfomo: ${ringkas}`); return; }
          // THESIS KOL (10 Sep 2026, rencana cari-runner §7): thesis copyfomo → tabel thesis_kol (bahan conviction &
          // thesisToken). dm_id dari INSERT di atas; bila pesan sudah ada (OR IGNORE) → cari id-nya.
          if (/posted a thesis on|updated their thesis/i.test(teks)) {
            try {
              const dmId = rDm.changes > 0
                ? Number(rDm.lastInsertRowid)
                : ((getDb().prepare("SELECT id FROM dm_pantau WHERE chat_id = ? AND msg_id = ?").get(chatId, msg.id) as { id: number } | undefined)?.id ?? null);
              simpanThesisCopyfomo(teks, { dmId, pada: padaDm });
            } catch (err) {
              logger.warn({ err: String(err) }, "simpan thesis copyfomo gagal");
            }
          }
          // THESIS COPYFOMO → chat penerima sinyal (user 8 Sep 2026 15:20 WIB "biar tau thesisnya, ga asal ambil").
          // ±320 thesis/hari, jadi hanya untuk token yang sedang/baru kita ambil (posisi varian sinyal ≤ 24 jam atau live).
          if (/posted a thesis on|updated their thesis/i.test(teks) && ca.some((c) => tokenPunyaPosisiSinyal(c))) {
            notifySinyal(ringkasThesis(teks));
          }
          // GRUP ARC (user 16 Sep 2026: "thesis untuk arc cari di mana?"): SETIAP thesis chain arc diteruskan ke grup ARC,
          // tanpa syarat punya posisi — di Arc belum ada posisi sama sekali, dan thesis KOL adalah sinyal terkuat yang ada
          // (contoh 16 Sep: loganlim_x thesis #2–#6 di $PI "Pi is Cashcat of Arc", bag $2,4k → $45,9k).
          // Chain dikenali dari baris "⛓ chain arc"; bila copyfomo menulis "chain ?" dipakai chain token di DB.
          if (/posted a thesis on|updated their thesis/i.test(teks)) {
            const arcTeks = /chain\s*\??\s*arc\b/i.test(teks);
            const arcDb = !arcTeks && ca.some((c) => {
              try { return (getDb().prepare("SELECT chain FROM tokens WHERE lower(address) = lower(?) LIMIT 1").get(c) as { chain?: string } | undefined)?.chain === "arc"; } catch { return false; }
            });
            // CA ditempel penuh dalam backtick supaya bisa disalin sekali ketuk (ringkasThesis membuang baris CA)
            if (arcTeks || arcDb) notifyArc(`💭 ARC · ${ringkasThesis(teks)}` + (ca.length ? `\nCA:\n${ca.map((c) => `\`${c}\``).join("\n")}` : ""));
          }
        }
        const hasil = await catatCallSmartMoney(ca, `[${nama}] ${teks}`);
        if (hasil.length > 0) {
          notify(
            `📨 DM @${nama} → ${hasil.map((h) => `$${h.symbol ?? "?"} (${h.chain})${h.oleh ? " oleh " + h.oleh : ""}`).join(", ")} ` +
              `dicatat sebagai call smart money — masuk antrean penilaian prioritas.`,
          );
        }
      } catch (err) {
        logger.warn({ err: String(err) }, "pembaca DM gagal memproses pesan");
      }
    }, new NewMessage({ incoming: true }));

    // ── MEMEBADI: SUNTINGAN & PESAN MEDIA-SAJA (18 Sep 2026, migrasi 094) ───────────────────────
    // Pembaca utama di atas berhenti pada `if (!teks) return`, jadi dua hal penting hilang:
    //   (a) pesan MEDIA-SAJA — rencana entri pemilik grup sering hanya gambar chart ber-zona;
    //   (b) SUNTINGAN — "RINGKASAN HARIAN" mereka diedit berkali-kali dalam satu hari, dan hasil
    //       🟢/🔴/🟡 sebuah call bisa berubah setelah pertama ditulis.
    // Dua handler tambahan di bawah HANYA berlaku untuk chat MEMEBADI dan tetap catat-saja: tidak ada
    // posisi, kartu, antrean call, dan tidak ada `badi_call` baru dari suntingan.
    if (chatBadi.size > 0) {
      const labelBadi = async (m: { chatId?: unknown; getChat?: () => Promise<unknown> }): Promise<string | null> => {
        const info = (await m.getChat?.().catch(() => null)) as { username?: string; title?: string } | null;
        const label = (info?.username ?? "").toLowerCase()
          || aliasKeLabel.get(String(m.chatId ?? "").toLowerCase())
          || aliasKeLabel.get((info?.title ?? "").trim().toLowerCase())
          || "";
        return label && chatBadi.has(label) ? label : null;
      };
      const { EditedMessage } = await import("telegram/events/EditedMessage.js");
      klien.addEventHandler(async (ev: NewMessageEvent) => {
        try {
          const msg = ev.message;
          const namaChat = await labelBadi(msg as never);
          if (!namaChat) return;
          // INTAKE-1 (19 Sep 2026): suntingan yang kini memuat CA membangun badi_call (idempoten); versi lama tetap disimpan;
          // TIDAK memanggil mesinBp — order/rencana historis tidak pernah diputar ulang.
          const { prosesSuntinganBadi, konteksDariPesanTelegram } = await import("../belajar/sumberBadi.js");
          const j = jejakMediaBadi(msg);
          await prosesSuntinganBadi({
            chatId: String(msg.chatId ?? ""), msgId: msg.id, teks: msg.message ?? "",
            editDate: j.editDate, punyaMedia: j.punyaMedia, groupedId: j.groupedId, urlEntitas: konteksDariPesanTelegram(msg).urlEntitas,
          });
        } catch (err) { logger.warn({ err: String(err) }, "suntingan BADI gagal dicatat"); }
      }, new EditedMessage({}));

      klien.addEventHandler(async (ev: NewMessageEvent) => {
        try {
          const msg = ev.message;
          if (msg.message) return; // sudah ditangani pembaca utama
          if (!jejakMediaBadi(msg).punyaMedia) return;
          const namaChat = await labelBadi(msg as never);
          if (!namaChat) return;
          const rt = (msg as unknown as { replyTo?: { replyToTopId?: number; replyToMsgId?: number; forumTopic?: boolean } }).replyTo;
          const { prosesPesanBadi, samarkanPengirim } = await import("../belajar/sumberBadi.js");
          const pengirim = (await msg.getSender().catch(() => null)) as { username?: string } | null;
          // CAPTION: di MTProto caption media ADA di `msg.message` → pesan ber-caption sudah lewat pembaca utama sebagai teks.
          // Yang sampai ke sini benar-benar TANPA teks; CA hanya bisa datang dari KONTEKS (balasan / URL tombol). Isi gambar = OCR, belum ada.
          const konteks = await konteksBadi(msg, String(msg.chatId ?? ""), false);
          await prosesPesanBadi({
            ...konteks,
            padaPesan: Number(msg.date) * 1000, padaTerima: Date.now(), chat: namaChat,
            chatId: String(msg.chatId ?? ""),
            topId: rt?.replyToTopId ?? (rt?.forumTopic ? rt.replyToMsgId : undefined) ?? 1,
            msgId: msg.id,
            pengirim: samarkanPengirim((pengirim?.username ?? "").toLowerCase() || null, String((msg as unknown as { senderId?: unknown }).senderId ?? "") || null),
            teks: "", // gambar tanpa caption: isinya dibaca terpisah dari data/badi-media/ (backfill-badi-media.ts)
            ...jejakMediaBadi(msg),
          });
        } catch (err) { logger.warn({ err: String(err) }, "media BADI gagal dicatat"); }
      }, new NewMessage({ incoming: true }));

      // ── MEMEBADI: BACA GAMBAR BADIDOYO (27 Sep 2026, boss: "harus bisa baca gambar") ─────────────────────────────
      // Foto dari Badidoyo (ber-caption atau tidak) di grup Badi → unduh ukuran sedang ke data/badi-media/<topik>/<msg>.jpg →
      // belajar/gambarBadi.ts (label kuning dari piksel + angka dibaca model vision NIM) → badi_pesan.teks_gambar/gambar_json.
      // BDY mode level membaca teks + teks_gambar. Tidak mengirim apa pun ke grup.
      klien.addEventHandler(async (ev: NewMessageEvent) => {
        try {
          const msg = ev.message;
          const foto = (msg as unknown as { photo?: { sizes?: Array<{ className?: string; w?: number; h?: number; type?: string }> } }).photo;
          if (!foto) return;
          const namaChat = await labelBadi(msg as never);
          if (!namaChat) return;
          const { samarkanPengirim } = await import("../belajar/sumberBadi.js");
          const orang = (await msg.getSender().catch(() => null)) as { username?: string } | null;
          const pengirim = samarkanPengirim((orang?.username ?? "").toLowerCase() || null, String((msg as unknown as { senderId?: unknown }).senderId ?? "") || null) ?? "";
          const badi = new Set([...getConfig().bdy.pengirim, "mrbadidoyo"].map((x) => x.toLowerCase()));
          if (!badi.has(pengirim.toLowerCase())) return;
          await new Promise((r) => setTimeout(r, 4000)); // baris badi_pesan ditulis pembaca utama / pembaca media lebih dulu
          const chatId = String(msg.chatId ?? "");
          const baris = getDb().prepare("SELECT kanal FROM badi_pesan WHERE chat_id = ? AND msg_id = ?").get(chatId, msg.id) as { kanal: string | null } | undefined;
          const g = await import("../belajar/gambarBadi.js");
          const berkas = g.berkasGambar(baris?.kanal ?? null, msg.id);
          fs.mkdirSync(path.dirname(berkas), { recursive: true });
          const uk = g.pilihUkuranFoto(foto.sizes ?? []);
          await klien!.downloadMedia(msg as never, uk?.type ? { outputFile: berkas, thumb: uk.type as never } : { outputFile: berkas });
          if (!fs.existsSync(berkas) || fs.statSync(berkas).size === 0) { logger.warn(`gambar Badidoyo #${msg.id}: unduhan kosong`); return; }
          const b = await g.bacaGambarBadi(berkas);
          g.simpanBacaanGambar(chatId, msg.id, berkas, b);
          logger.info(`gambar Badidoyo #${msg.id} (${baris?.kanal ?? "?"}): ${b.teks ?? "tanpa level kuning"} · ${b.deskripsi ?? "-"}`);
        } catch (err) { logger.warn({ err: String(err) }, "gambar BADI gagal dibaca"); }
      }, new NewMessage({ incoming: true }));

      // ── MEMEBADI: REAKSI (26 Sep 2026, migrasi 152) ─────────────────────────────────────────────────────────
      // 👍 Badidoyo pada pesan badidogbot (TOKEN HOT DI X / BADI ALPHA / CA grade A) = pilihannya. Dua jalur, klien yang SAMA:
      //   (a) update Raw UpdateMessageReactions (seketika, bila Telegram mengirimnya ke akun ini);
      //   (b) pindai ulang tiap 5 mnt pesan badidogbot ≤ 24 jam lewat getMessages(ids) (reaksi datang belakangan / update terlewat).
      // HANYA MEMBACA — tidak pernah memberi reaksi. Pemicu BDY/early dibaca dari badi_reaksi oleh job masing-masing.
      const { Raw } = await import("telegram/events/index.js");
      klien.addEventHandler(async (u: unknown) => {
        try {
          const up = u as { className?: string; peer?: unknown; msgId?: number; reactions?: unknown };
          if (up?.className !== "UpdateMessageReactions" || !up.peer || typeof up.msgId !== "number") return;
          await rekamReaksiLive(String(utils.getPeerId(up.peer as never)), up.msgId, up.reactions, "update");
        } catch (err) { logger.warn({ err: String(err) }, "reaksi BADI (update) gagal dicatat"); }
      }, new Raw({ types: [Api.UpdateMessageReactions] }));
      const { INTERVAL_PINDAI_MS } = await import("../belajar/badiReaksi.js");
      const pindai = (): void => {
        if (!klien) return;
        void import("../belajar/badiReaksi.js").then((m) => m.pindaiReaksiBadi(klienReaksi())).catch((err) => logger.warn({ err: String(err) }, "pindai reaksi BADI gagal"));
      };
      if (timerReaksi) clearInterval(timerReaksi);
      setTimeout(pindai, 90_000).unref();
      timerReaksi = setInterval(pindai, INTERVAL_PINDAI_MS);
      timerReaksi.unref();
    }

    logger.info(
      `Sesi pengguna Telegram aktif sebagai ${namaSaya} — membaca DM dari: ${[...pantau].map((u) => "@" + u).join(", ")}` +
        (chatPantau.size > 0 ? ` | channel/grup: ${[...chatPantau].map((u) => "@" + u).join(", ")}` : ""),
    );
    return true;
  } catch (err) {
    logger.warn({ err: String(err) }, "Sesi pengguna Telegram gagal dimulai");
    klien = null;
    return false;
  }
}

export async function hentikanSesiPengguna(): Promise<void> {
  if (timerReaksi) { clearInterval(timerReaksi); timerReaksi = null; }
  if (klien) {
    await klien.disconnect().catch(() => {});
    klien = null;
  }
}


/** Peer MEMEBADI dari cache dialog (id bertanda -100…), cadangan getInputEntity. */
async function peerChat(chatId: string): Promise<unknown> {
  return entitasDialog.get(chatId) ?? (await klien!.getInputEntity(Number(chatId) as never));
}
/** Adaptor klien produksi untuk badiReaksi (getMessages ids + messages.GetMessageReactionsList). HANYA MEMBACA. */
function klienReaksi(): import("../belajar/badiReaksi.js").KlienReaksi {
  return {
    ambilPesan: async (chatId, ids) => {
      if (!klien) throw new Error("sesi pengguna mati");
      return (await klien.getMessages((await peerChat(chatId)) as never, { ids })) as unknown as Array<{ id?: number; reactions?: unknown } | undefined>;
    },
    daftarReaksi: async (chatId, msgId, emoji) => {
      if (!klien) throw new Error("sesi pengguna mati");
      return klien.invoke(new Api.messages.GetMessageReactionsList({ peer: (await peerChat(chatId)) as never, id: msgId, reaction: new Api.ReactionEmoji({ emoticon: emoji }), limit: 100 }));
    },
  };
}
/** Catat reaksi satu pesan (jalur pesan baru / update Raw). Pesan yang bukan badidogbot di 3 topik diabaikan oleh rekamReaksiBadi. */
async function rekamReaksiLive(chatId: string, msgId: number, reactions: unknown, sumber: "pesan" | "update"): Promise<void> {
  try {
    const m = await import("../belajar/badiReaksi.js");
    const urai = m.uraiReaksiTelegram(reactions);
    if (!urai) return;
    const h = await m.rekamReaksiBadi(getDb(), {
      chatId, msgId, reaksi: urai, sumber, now: Date.now(),
      ambilDaftar: async (emoji) => { try { return m.uraiDaftarReaksi(await klienReaksi().daftarReaksi(chatId, msgId, emoji)); } catch { return null; } },
    });
    if (h.jempolPemilikBaru) logger.info(`MEMEBADI: 👍 Badidoyo terlihat pada pesan ${msgId} (${sumber})`);
  } catch (err) { logger.warn({ err: String(err) }, "reaksi BADI gagal dicatat"); }
}

/**
 * Jejak media/edit/forward satu pesan MEMEBADI (migrasi 094) — dipakai pembaca utama, handler media-saja,
 * dan handler suntingan. Asal forward diringkas TANPA panggilan API tambahan dan tanpa membuka identitas
 * anggota: kanal memakai id-nya, pengguna menjadi `anggota#<hash>` lewat samarkanPengirim di backfill.
 * Pratinjau tautan (MessageMediaWebPage) BUKAN media — kalau dihitung, hampir semua pesan berisi link
 * akan tercatat "punya media" dan kolom itu kehilangan artinya.
 */
/**
 * INTAKE-1: konteks CA pesan MEMEBADI — pesan yang DIBALAS + URL entitas. Pesan yang dibalas dicari di DB (`badi_pesan`) oleh
 * sumberBadi; HANYA bila pesan itu belum tercatat dan teks sendiri tanpa CA, teksnya diambil dari Telegram (1 panggilan baca).
 */
async function konteksBadi(msg: unknown, chatId: string, adaCaDiTeks: boolean): Promise<{ balasKeMsgId: number | null; teksBalasan: string | null; urlEntitas: string[] }> {
  const { konteksDariPesanTelegram } = await import("../belajar/sumberBadi.js");
  const k = konteksDariPesanTelegram(msg);
  let teksBalasan: string | null = null;
  if (k.balasKeMsgId !== null && !adaCaDiTeks) {
    let adaDiDb = false;
    try { adaDiDb = !!getDb().prepare("SELECT 1 FROM badi_pesan WHERE chat_id = ? AND msg_id = ?").get(chatId, k.balasKeMsgId); } catch { adaDiDb = false; }
    if (!adaDiDb) {
      const asal = (await (msg as { getReplyMessage?: () => Promise<{ message?: string } | undefined> }).getReplyMessage?.().catch(() => undefined)) ?? undefined;
      teksBalasan = asal?.message ? asal.message.slice(0, 4000) : null;
    }
  }
  return { ...k, teksBalasan };
}

function jejakMediaBadi(msg: unknown): { editDate: number | null; fwdDari: string | null; punyaMedia: boolean; groupedId: string | null } {
  const m = msg as {
    editDate?: number; groupedId?: unknown; media?: { className?: string };
    fwdFrom?: { fromName?: string; postAuthor?: string; date?: number; fromId?: { channelId?: unknown; chatId?: unknown; userId?: unknown } };
  };
  const f = m.fwdFrom;
  let fwdDari: string | null = null;
  if (f) {
    const ch = f.fromId?.channelId ?? f.fromId?.chatId;
    const asal = ch != null ? `kanal:${String(ch)}`
      : f.fromId?.userId != null ? `pengguna:${String(f.fromId.userId).slice(-4)}`
      : f.fromName ? "tersembunyi" : "tak-dikenal";
    fwdDari = [asal, f.postAuthor ? `oleh:${f.postAuthor.slice(0, 40)}` : ""].filter(Boolean).join(" ").slice(0, 200);
  }
  return {
    editDate: m.editDate ? Number(m.editDate) * 1000 : null,
    fwdDari,
    punyaMedia: !!m.media && m.media.className !== "MessageMediaWebPage",
    groupedId: m.groupedId != null ? String(m.groupedId) : null,
  };
}

/** Token ini sedang/baru kita ambil: posisi paper varian sinyal (telegram.varianSinyal) ≤ 24 jam, atau posisi live. */
function tokenPunyaPosisiSinyal(ca: string): boolean {
  const db = getDb();
  const varian = new Set(getConfig().telegram.varianSinyal);
  if (db.prepare("SELECT 1 FROM live_positions WHERE lower(token_address) = lower(?) AND opened_at > ? LIMIT 1").get(ca, Date.now() - 24 * 3600e3)) return true;
  const rows = db.prepare("SELECT p.id FROM positions p JOIN tokens t ON t.id = p.token_id WHERE lower(t.address) = lower(?) AND (p.status = 'OPEN' OR p.opened_at > ?)").all(ca, Date.now() - 24 * 3600e3) as Array<{ id: number }>;
  for (const r of rows) {
    const v = db.prepare("SELECT value FROM kv WHERE key = ?").get(`varian_posisi_${r.id}`) as { value: string } | undefined;
    if (v && varian.has(v.value)) return true;
  }
  return false;
}

/** "💭 X posted a thesis on Y / mcap / bag / chain / <isi> / CA" → kartu ringkas untuk chat sinyal. */
function ringkasThesis(teks: string): string {
  const baris = teks.split("\n").map((b) => b.trim());
  const judul = baris[0]?.replace(/^💭\s*/, "") ?? "thesis";
  const ambil = (label: string) => { const b = baris.find((x) => x.toLowerCase().includes(label)); return b ? b.replace(/^[^a-zA-Z0-9$]*/, "").replace(/\s{2,}/g, " ") : ""; };
  const mcap = ambil("mcap"), bag = ambil("bag"), chain = ambil("chain");
  const isi = baris.filter((b, i) => i > 0 && b && !/^[📊💰⛓]/.test(b) && !/^(0x[0-9a-fA-F]{40}|[1-9A-HJ-NP-Za-km-z]{32,44})$/.test(b)).join("\n");
  return `💭 THESIS — ${judul}\n${[mcap, bag, chain].filter(Boolean).join(" · ")}\n${isi}`;
}

/**
 * RISET SEKALI JALAN (24 Sep 2026): baca riwayat satu topik grup lewat sesi pengguna yang SUDAH berjalan (tanpa klien kedua →
 * tidak ada risiko sesi ganda). Dipicu kv `riset_riwayat_minta` = {"chat":"awsnumsignal","topik":6845,"batas":3000,"pola":"^🎯"}
 * (dibaca oleh job uji-kertas), lalu kv dihapus. Hanya pesan cocok pola & ber-CA yang disimpan ke riset_riwayat_pesan (tidak memicu apa pun).
 * `"unduh": true` (24 Sep, pemilik menaruh ekspor chat WA di grup GanCrypto): DOKUMEN yang nama berkasnya cocok pola (tanpa beda
 * huruf besar/kecil, ≤ 30 MB) diunduh ke data/riset/<msg_id>-<nama>. `"chat": "grupPipa"` = grup GanCrypto (telegram.grupPipa.chatId).
 */
let risetJalan = false;
export async function risetRiwayatTick(): Promise<void> {
  if (risetJalan || !klien) return;
  const minta = kvGet("riset_riwayat_minta");
  if (!minta) return;
  risetJalan = true;
  kvSet("riset_riwayat_minta", "");
  try {
    const p = JSON.parse(minta) as { chat: string; topik: number | null; batas: number; pola: string | null; unduh?: boolean };
    const re = p.pola ? new RegExp(p.pola, p.unduh ? "iu" : "u") : null;
    const ent = await klien.getEntity((p.chat === "grupPipa" ? getConfig().telegram.grupPipa.chatId : p.chat) as never);
    const simpan = getDb().prepare("INSERT OR IGNORE INTO riset_riwayat_pesan (chat, topik, msg_id, pada, teks, ca_json) VALUES (?, ?, ?, ?, ?, ?)");
    let n = 0, cocok = 0;
    for await (const m of klien.iterMessages(ent, { limit: Math.min(p.batas, 10_000), ...(p.topik ? { replyTo: p.topik } : {}) })) {
      n++;
      if (p.unduh) {
        const dok = (m as { media?: { document?: { size?: unknown; attributes?: Array<{ fileName?: string }> } } }).media?.document;
        const nama = dok?.attributes?.find((a) => a.fileName)?.fileName;
        if (!dok || !nama || (re && !re.test(nama)) || Number(dok.size ?? 0) > 30e6) continue;
        const berkas = path.join("data", "riset", `${(m as { id: number }).id}-${nama.replace(/[^\w.-]/g, "_")}`);
        fs.mkdirSync(path.dirname(berkas), { recursive: true });
        await klien.downloadMedia(m as never, { outputFile: berkas });
        logger.info(`riset unduh: ${berkas} (${fs.existsSync(berkas) ? fs.statSync(berkas).size : 0} byte)`);
        cocok++;
        continue;
      }
      const teks = (m as { message?: string }).message ?? "";
      if (re && !re.test(teks)) continue;
      const ca = ekstrakCa(teks);
      if (!ca.length) continue;
      simpan.run(p.chat.toLowerCase(), p.topik, (m as { id: number }).id, ((m as { date?: number }).date ?? 0) * 1000, teks.slice(0, 300), JSON.stringify(ca));
      cocok++;
    }
    logger.info(`riset riwayat ${p.chat}/${p.topik ?? "-"}: ${n} pesan dibaca, ${cocok} sinyal ber-CA disimpan`);
  } catch (err) {
    logger.warn({ err: String(err) }, "riset riwayat gagal");
  } finally {
    risetJalan = false;
  }
}
