// PEMBACA WHATSAPP (23 Sep 2026, pemilik: uji kertas grup WhatsApp, CA dari admin noin & hiieell).
// HANYA MEMBACA pesan grup — tidak pernah mengirim apa pun. Perangkat ditautkan lewat QR yang dipindai PEMILIK dari HP-nya
// (npx tsx src2/alat/wa-login.ts di konsol server); sesi disimpan di data/wa-auth (RAHASIA — jangan dicetak/diunggah).
// Pesan grup yang namanya cocok dengan config wa.grup dicatat ke dm_pantau sebagai "wa:<label>/<nama pengirim>"
// lalu langsung diteruskan ke uji kertas (belajar/ujiKertas.ts). Tidak masuk buku call / sinyal GanCrypto.
import path from "node:path";
import fs from "node:fs";
import crypto from "node:crypto";
import pino from "pino";
import { getDb } from "../db/database.js";
import { getConfig } from "../config.js";
import { logger } from "../util/logger.js";

export const DIR_AUTH = path.resolve("data/wa-auth");
const RE_CA = /(0x[0-9a-fA-F]{40}|[1-9A-HJ-NP-Za-km-z]{32,44})/g;

type Soket = { ev: { on: (e: string, fn: (x: any) => void) => void }; groupMetadata: (jid: string) => Promise<{ subject: string }>; end: (e?: Error) => void };

/** Buka koneksi WhatsApp. `onQr` dipanggil tiap QR baru (login pertama). Menyambung ulang sendiri kecuali logout. */
export async function sambungWa(opsi: { onQr?: (qr: string) => void; onTerbuka?: () => void; bacaPesan: boolean }): Promise<Soket> {
  const baileys = await import("@whiskeysockets/baileys");
  const makeWASocket = (baileys as any).default ?? (baileys as any).makeWASocket;
  const { useMultiFileAuthState, DisconnectReason, fetchLatestBaileysVersion, Browsers } = baileys as any;
  fs.mkdirSync(DIR_AUTH, { recursive: true });
  const { state, saveCreds } = await useMultiFileAuthState(DIR_AUTH);
  const { version } = await fetchLatestBaileysVersion().catch(() => ({ version: undefined }));
  const sock: Soket & { ev: any } = makeWASocket({
    auth: state, version, logger: pino({ level: "silent" }), browser: Browsers.ubuntu("MemeHunter"),
    markOnlineOnConnect: false, syncFullHistory: false, generateHighQualityLinkPreview: false,
  });
  sock.ev.on("creds.update", saveCreds);
  sock.ev.on("connection.update", (u: { connection?: string; lastDisconnect?: { error?: { output?: { statusCode?: number } } }; qr?: string }) => {
    if (u.qr) opsi.onQr?.(u.qr);
    if (u.connection === "open") { logger.info("WhatsApp: tersambung (hanya membaca)"); opsi.onTerbuka?.(); }
    if (u.connection === "close") {
      const kode = u.lastDisconnect?.error?.output?.statusCode;
      if (kode === DisconnectReason.loggedOut) { logger.warn("WhatsApp: perangkat dikeluarkan (logout) — perlu login QR ulang"); return; }
      logger.warn({ kode }, "WhatsApp: koneksi putus, menyambung ulang 10 dtk");
      setTimeout(() => { void sambungWa(opsi).catch((err) => logger.warn({ err: String(err) }, "WhatsApp: sambung ulang gagal")); }, 10_000);
    }
  });
  if (opsi.bacaPesan) {
    const namaGrup = new Map<string, string>();
    const adminGrup = new Map<string, Set<string>>();
    // DIAGNOSTIK (24 Sep): hitungan per jam + nama tampilan ADMIN grup yang tidak cocok daftar pengirim (isi pesan anggota tetap tidak disimpan)
    const hitung = { masuk: 0, grupCocok: 0, disimpan: 0, adminLain: new Map<string, number>(), sejak: Date.now() };
    const laporHitung = (): void => {
      if (Date.now() - hitung.sejak < 3_600_000) return;
      const lain = [...hitung.adminLain.entries()].map(([n, k]) => `${n}×${k}`).join(", ");
      logger.info(`WhatsApp 1 jam: ${hitung.masuk} pesan grup, ${hitung.grupCocok} di grup terpantau, ${hitung.disimpan} disimpan${lain ? ` · admin lain (tidak disimpan): ${lain}` : ""}`);
      hitung.masuk = 0; hitung.grupCocok = 0; hitung.disimpan = 0; hitung.adminLain.clear(); hitung.sejak = Date.now();
    };
    sock.ev.on("messages.upsert", async (ev: { messages: any[]; type: string }) => {
      if (ev.type !== "notify") return;
      const cfg = getConfig().wa;
      for (const m of ev.messages) {
        try {
          const jid: string = m.key?.remoteJid ?? "";
          if (!jid.endsWith("@g.us") || m.key?.fromMe) continue;
          // buka pembungkus pesan sementara / sekali lihat / suntingan sebelum membaca teks
          let isi = m.message ?? {};
          for (let i = 0; i < 4; i++) {
            const dalam = isi.ephemeralMessage?.message ?? isi.viewOnceMessage?.message ?? isi.viewOnceMessageV2?.message ?? isi.documentWithCaptionMessage?.message ?? isi.editedMessage?.message;
            if (!dalam) break;
            isi = dalam;
          }
          const teks: string = isi.conversation ?? isi.extendedTextMessage?.text ?? isi.imageMessage?.caption ?? isi.videoMessage?.caption ?? isi.documentMessage?.caption ?? "";
          hitung.masuk++;
          laporHitung();
          if (!teks) continue;
          let subjek = namaGrup.get(jid);
          if (subjek === undefined) {
            const meta = (await sock.groupMetadata(jid).catch(() => ({ subject: "", participants: [] }))) as { subject?: string; participants?: Array<{ id: string; admin?: string | null }> };
            subjek = meta.subject ?? ""; namaGrup.set(jid, subjek);
            adminGrup.set(jid, new Set((meta.participants ?? []).filter((p) => p.admin).map((p) => p.id)));
          }
          const cocok = cfg.grup.find((g) => subjek!.toLowerCase().includes(g.toLowerCase()));
          if (!cocok) continue;
          const pengirim = String(m.pushName ?? m.key?.participant ?? "?").replace(/\//g, " ");
          // PRIVASI (23 Sep): obrolan anggota lain = data pribadi orang lain → hanya pesan dari pengirim yang dipakai uji kertas
          // (admin noin & hiieell) yang disimpan. Daftar pengirim kosong = tidak ada yang disimpan.
          const izin = getConfig().ujiKertas.grup.filter((g) => g.chat.toLowerCase() === cfg.labelChat.toLowerCase()).flatMap((g) => g.pengirim);
          hitung.grupCocok++;
          // cocok lewat nama tampilan ATAU nomor/JID peserta (participant / participantPn / participantAlt — WA kini sering memakai LID)
          const idPeserta = [m.key?.participant, m.key?.participantPn, m.key?.participantAlt, m.participant].map((x) => String(x ?? "")).join(" ");
          if (!izin.some((x) => pengirim.toLowerCase().includes(x.toLowerCase()) || (/^\d{8,}$/.test(x) && idPeserta.includes(x)))) {
            if (adminGrup.get(jid)?.has(String(m.key?.participant ?? ""))) hitung.adminLain.set(pengirim, (hitung.adminLain.get(pengirim) ?? 0) + 1);
            continue;
          }
          hitung.disimpan++;
          const ca = [...new Set(teks.match(RE_CA) ?? [])];
          const dari = `${cfg.labelChat}/${pengirim}`;
          const msgId = parseInt(crypto.createHash("sha1").update(String(m.key?.id ?? "")).digest("hex").slice(0, 12), 16);
          const pada = Date.now();
          getDb().prepare("INSERT OR IGNORE INTO dm_pantau (pada, dari, chat_id, msg_id, teks, ca_json, topik_id) VALUES (?, ?, ?, ?, ?, ?, NULL)")
            .run(pada, dari, jid, msgId, `[${subjek}] ${teks}`.slice(0, 4000), JSON.stringify(ca));
          if (ca.length) {
            const { catatBarisUji } = await import("../belajar/ujiKertas.js");
            void catatBarisUji({ pada, dari, topik_id: null, ca_json: JSON.stringify(ca) }).catch((err) => logger.warn({ err: String(err) }, "WhatsApp → uji kertas gagal"));
          }
        } catch (err) { logger.warn({ err: String(err) }, "WhatsApp: pesan gagal diproses"); }
      }
    });
  }
  return sock;
}

/** Dipanggil sekali saat bot mulai: hanya bila wa.aktif DAN sesi login sudah ada (QR sudah dipindai). */
export async function mulaiPembacaWa(): Promise<void> {
  if (!getConfig().wa.aktif) return;
  if (!fs.existsSync(path.join(DIR_AUTH, "creds.json"))) { logger.warn("WhatsApp: belum login — jalankan npx tsx src2/alat/wa-login.ts di konsol server"); return; }
  await sambungWa({ bacaPesan: true });
}
