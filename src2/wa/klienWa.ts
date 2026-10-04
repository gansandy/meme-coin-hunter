// PEMBACA WHATSAPP (23 Sep 2026, pemilik: uji kertas grup WhatsApp, CA dari admin noin & hiieell).
// HANYA MEMBACA pesan grup — tidak pernah mengirim apa pun. Perangkat ditautkan lewat QR yang dipindai PEMILIK dari HP-nya
// (npx tsx src2/alat/wa-login.ts di konsol server); sesi disimpan di data/wa-auth (RAHASIA — jangan dicetak/diunggah).
// Pesan grup yang namanya cocok dengan config wa.grup dicatat ke dm_pantau sebagai "wa:<label>/<nama pengirim>"
// lalu langsung diteruskan ke uji kertas (belajar/ujiKertas.ts). Tidak masuk buku call / sinyal GanCrypto.
import path from "node:path";
import fs from "node:fs";
import crypto from "node:crypto";
import pino from "pino";
import { getDb, kvGetJson, kvSetJson } from "../db/database.js";
import { getConfig } from "../config.js";
import { logger } from "../util/logger.js";

import { REF_GMGN } from "../util/gmgnTautan.js";
export const DIR_AUTH = path.resolve("data/wa-auth");
const RE_CA = /(0x[0-9a-fA-F]{40}|[1-9A-HJ-NP-Za-km-z]{32,44})/g;

type Soket = { ev: { on: (e: string, fn: (x: any) => void) => void }; groupMetadata: (jid: string) => Promise<{ subject: string }>; end: (e?: Error) => void };
let putaranRiwayat: NodeJS.Timeout | null = null; // satu putaran permintaan riwayat per proses (sambung ulang mengganti yang lama)

/** Teks pesan setelah membuka pembungkus pesan sementara / sekali lihat / suntingan. */
function bacaTeks(m: any): string {
  let isi = m.message ?? {};
  for (let i = 0; i < 4; i++) {
    const dalam = isi.ephemeralMessage?.message ?? isi.viewOnceMessage?.message ?? isi.viewOnceMessageV2?.message ?? isi.documentWithCaptionMessage?.message ?? isi.editedMessage?.message;
    if (!dalam) break;
    isi = dalam;
  }
  return isi.conversation ?? isi.extendedTextMessage?.text ?? isi.imageMessage?.caption ?? isi.videoMessage?.caption ?? isi.documentMessage?.caption ?? "";
}

/** Buka koneksi WhatsApp. `onQr` dipanggil tiap QR baru (login pertama). Menyambung ulang sendiri kecuali logout. */
export async function sambungWa(opsi: { onQr?: (qr: string) => void; onTerbuka?: () => void; bacaPesan: boolean }): Promise<Soket> {
  const baileys = await import("@whiskeysockets/baileys");
  const makeWASocket = (baileys as any).default ?? (baileys as any).makeWASocket;
  const { useMultiFileAuthState, DisconnectReason, fetchLatestBaileysVersion, Browsers } = baileys as any;
  fs.mkdirSync(DIR_AUTH, { recursive: true });
  const { state, saveCreds } = await useMultiFileAuthState(DIR_AUTH);
  const { version } = await fetchLatestBaileysVersion().catch(() => ({ version: undefined }));
  const sock: Soket & { ev: any } = makeWASocket({
    auth: state, version, logger: pino({ level: "warn" }), browser: Browsers.ubuntu("MemeHunter"),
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
    const grupTerpantau = async (jid: string): Promise<boolean> => {
      let subjek = namaGrup.get(jid);
      if (subjek === undefined) {
        const meta = (await sock.groupMetadata(jid).catch(() => ({ subject: "", participants: [] }))) as { subject?: string; participants?: Array<{ id: string; admin?: string | null }> };
        subjek = meta.subject ?? ""; namaGrup.set(jid, subjek);
        adminGrup.set(jid, new Set((meta.participants ?? []).filter((p) => p.admin).map((p) => p.id)));
      }
      return getConfig().wa.grup.some((g) => subjek!.toLowerCase().includes(g.toLowerCase()));
    };
    const namaPengirim = (m: any): string => String(m.pushName ?? m.key?.participant ?? m.participant ?? "?").replace(/\//g, " ");
    // PRIVASI (23 Sep): obrolan anggota lain = data pribadi orang lain → hanya pesan dari pengirim yang dipakai uji kertas
    // (admin noid & hiieell) yang disimpan. Daftar pengirim kosong = tidak ada yang disimpan.
    // Cocok lewat nama tampilan, nomor/JID peserta (participant / participantPn / participantAlt — WA kini sering memakai LID),
    // JID yang sudah terbukti milik pengirim izin, atau pemetaan LID → nomor milik pustaka WA.
    const jidIzin = new Set<string>(kvGetJson<string[]>("wa_jid_izin", []));
    const dariIzin = async (m: any, pengirim: string): Promise<boolean> => {
      const cfg = getConfig().wa;
      const izin = getConfig().ujiKertas.grup.filter((g) => g.chat.toLowerCase() === cfg.labelChat.toLowerCase()).flatMap((g) => g.pengirim);
      if (izin.length === 0) return false;
      const peserta = String(m.key?.participant ?? m.participant ?? "");
      if (peserta && jidIzin.has(peserta)) return true;
      let idPeserta = [m.key?.participant, m.key?.participantPn, m.key?.participantAlt, m.participant].map((x) => String(x ?? "")).join(" ");
      if (peserta.endsWith("@lid")) {
        const pn = await Promise.resolve((sock as any).signalRepository?.lidMapping?.getPNForLID?.(peserta)).catch(() => null);
        idPeserta += " " + String(pn ?? "");
      }
      const ok = izin.some((x) => pengirim.toLowerCase().includes(x.toLowerCase()) || (/^\d{8,}$/.test(x) && idPeserta.includes(x)));
      if (ok && peserta && !jidIzin.has(peserta)) { jidIzin.add(peserta); kvSetJson("wa_jid_izin", [...jidIzin]); }
      return ok;
    };

    // RIWAYAT GRUP (24 Sep 2026, pemilik: "cek history grup wa … test dari group noid, banyak CA"): HP pemilik diminta mengirim
    // riwayat lama (on-demand, ≤ 50 pesan per permintaan, HP harus online) lewat kv wa_riwayat_minta = {"halaman": N}.
    // Pesan pengirim izin disimpan ke riset_riwayat_pesan (BUKAN dm_pantau → tidak memicu uji kertas / buku call dengan waktu salah).
    // Patokan halaman = kunci pesan TERLAMA per grup yang pernah terlihat (id + waktu saja; isi pesan anggota tidak disimpan).
    const terlama = new Map<string, { key: any; ts: number }>();
    const catatKunci = (m: any): void => {
      const ts = Number(m.messageTimestamp ?? 0);
      const jid = String(m.key?.remoteJid ?? "");
      if (!ts || !m.key?.id) return;
      const t = terlama.get(jid);
      if (!t || ts < t.ts) terlama.set(jid, { key: m.key, ts });
    };
    let menunggu = 0, tanpaJawab = 0;
    sock.ev.on("messaging-history.set", async (h: { messages?: any[]; syncType?: number }) => {
      let lihat = 0, simpan = 0, adaCa = 0;
      for (const m of h.messages ?? []) {
        try {
          const jid = String(m.key?.remoteJid ?? "");
          if (!jid.endsWith("@g.us") || !(await grupTerpantau(jid))) continue;
          lihat++; catatKunci(m);
          const teks = bacaTeks(m);
          if (!teks || m.key?.fromMe) continue;
          const pengirim = namaPengirim(m);
          if (!(await dariIzin(m, pengirim))) continue;
          const ca = [...new Set(teks.match(RE_CA) ?? [])];
          const msgId = parseInt(crypto.createHash("sha1").update(String(m.key?.id ?? "")).digest("hex").slice(0, 12), 16);
          getDb().prepare("INSERT OR IGNORE INTO riset_riwayat_pesan (chat, topik, msg_id, pada, teks, ca_json) VALUES (?, NULL, ?, ?, ?, ?)")
            .run(getConfig().wa.labelChat, msgId, Number(m.messageTimestamp) * 1000, `${pengirim}: ${teks}`.slice(0, 300), JSON.stringify(ca));
          simpan++; if (ca.length) adaCa++;
        } catch (err) { logger.warn({ err: String(err) }, "WhatsApp riwayat: pesan gagal diproses"); }
      }
      if (lihat) {
        menunggu = 0; tanpaJawab = 0;
        const tl = [...terlama.values()].map((t) => new Date(t.ts * 1000 + 7 * 3_600_000).toISOString().slice(0, 16)).join(", ");
        logger.info(`WhatsApp riwayat (jenis ${h.syncType ?? "?"}): ${lihat} pesan grup terpantau, ${simpan} dari admin disimpan (${adaCa} ber-CA) · terlama ${tl} WIB`);
      }
    });
    if (putaranRiwayat) clearInterval(putaranRiwayat);
    putaranRiwayat = setInterval(() => {
      const minta = kvGetJson<{ halaman?: number; satuan?: "ms" | "s" } | null>("wa_riwayat_minta", null);
      if (!minta?.halaman || minta.halaman <= 0 || terlama.size === 0) return;
      if (menunggu && Date.now() - menunggu < 90_000) return; // tunggu jawaban HP
      if (menunggu) {
        tanpaJawab++;
        logger.warn(`WhatsApp riwayat: HP tidak menjawab dalam 90 dtk (${tanpaJawab}×)`);
        if (tanpaJawab >= 3) { kvSetJson("wa_riwayat_minta", { ...minta, halaman: 0 }); menunggu = 0; return; }
      }
      for (const [jid, t] of terlama) {
        if (!namaGrup.get(jid)) continue;
        void Promise.resolve((sock as any).fetchMessageHistory(50, t.key, minta.satuan === "s" ? t.ts : t.ts * 1000))
          .catch((err: unknown) => logger.warn({ err: String(err) }, "WhatsApp riwayat: permintaan gagal"));
      }
      menunggu = Date.now();
      kvSetJson("wa_riwayat_minta", { ...minta, halaman: minta.halaman - 1 });
    }, 20_000);

    sock.ev.on("messages.upsert", async (ev: { messages: any[]; type: string }) => {
      // DIAGNOSA 28 Sep 19:3x: sejak 17:14 tidak ada pesan WA tersimpan padahal grup ramai — catat tiap kiriman event (sementara).
      logger.info(`WhatsApp event: ${ev.type} · ${ev.messages?.length ?? 0} pesan · ${[...new Set((ev.messages ?? []).map((x: any) => String(x.key?.remoteJid ?? "").split("@")[1] ?? "?"))].join(",")}`);
      for (const m of ev.messages) {
        try {
          const jid: string = m.key?.remoteJid ?? "";
          if (!jid.endsWith("@g.us") || m.key?.fromMe) continue;
          if (ev.type !== "notify") { if (await grupTerpantau(jid)) catatKunci(m); continue; } // pesan susulan: kunci saja (patokan riwayat)
          const teks = bacaTeks(m);
          hitung.masuk++;
          laporHitung();
          if (!teks) continue;
          if (!(await grupTerpantau(jid))) continue;
          catatKunci(m);
          const pengirim = namaPengirim(m);
          hitung.grupCocok++;
          if (!(await dariIzin(m, pengirim))) {
            if (adminGrup.get(jid)?.has(String(m.key?.participant ?? ""))) hitung.adminLain.set(pengirim, (hitung.adminLain.get(pengirim) ?? 0) + 1);
            continue;
          }
          hitung.disimpan++;
          const ca = [...new Set(teks.match(RE_CA) ?? [])];
          const dari = `${getConfig().wa.labelChat}/${pengirim}`;
          const msgId = parseInt(crypto.createHash("sha1").update(String(m.key?.id ?? "")).digest("hex").slice(0, 12), 16);
          const pada = Date.now();
          getDb().prepare("INSERT OR IGNORE INTO dm_pantau (pada, dari, chat_id, msg_id, teks, ca_json, topik_id) VALUES (?, ?, ?, ?, ?, ?, NULL)")
            .run(pada, dari, jid, msgId, `[${namaGrup.get(jid) ?? ""}] ${teks}`.slice(0, 4000), JSON.stringify(ca));
          if (ca.length) {
            const { catatBarisUji } = await import("../belajar/ujiKertas.js");
            void catatBarisUji({ pada, dari, topik_id: null, ca_json: JSON.stringify(ca) }).catch((err) => logger.warn({ err: String(err) }, "WhatsApp → uji kertas gagal"));
            // PAPER NOID (24 Sep): call admin noid (bukan hiieell) → tiga aturan beku di belajar/noidKertas.ts
            if (!/hiieell/i.test(pengirim)) {
              // TERUSKAN KE TOPIK EARLY (28 Sep 2026, boss: "setiap noid bagi CA langsung diteruskan ke early topik, hitungan detik,
              // dikasi keterangan dari noid"): tanpa panggilan jaringan sebelum kirim — teks noid + CA + tautan, detik yang sama.
              void import("../events.js").then(({ notifyPipa }) => notifyPipa("early", kartuNoid(teks, ca, pengirim))).catch(() => undefined);
              const { catatCallNoid } = await import("../belajar/noidKertas.js");
              void catatCallNoid(ca[0]!, pada).catch((err) => logger.warn({ err: String(err) }, "WhatsApp → paper noid gagal"));
            }
          }
        } catch (err) { logger.warn({ err: String(err) }, "WhatsApp: pesan gagal diproses"); }
      }
    });
  }
  return sock;
}

const escH = (s: string): string => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** FUNGSI MURNI: kartu topik early untuk CA yang dibagikan noid (WA) — keterangan asli noid + CA + tautan grafik. */
export function kartuNoid(teks: string, ca: string[], pengirim: string): string {
  const baris = [`📲 <b>CALL NOID (WA)</b> · ${escH(pengirim)}`, `"${escH(teks.slice(0, 600))}"`];
  for (const c of ca.slice(0, 3)) {
    baris.push(`<code>${c}</code>`);
    if (!c.startsWith("0x")) { baris.push(`GMGN: https://gmgn.ai/sol/token/${REF_GMGN}_${c}`); continue; }
    // EVM: chain dari tabel tokens bila sudah dikenal (indeks chain+address, tanpa jaringan); selain itu tautan BSC & Robinhood
    let chain: string | null = null;
    try {
      const q = getDb().prepare("SELECT chain FROM tokens WHERE address IN (?, ?) LIMIT 1").get(c, c.toLowerCase()) as { chain: string } | undefined;
      chain = q?.chain ?? null;
    } catch { chain = null; }
    const slug: Record<string, string> = { bsc: "bsc", base: "base", robinhood: "robinhood", arc: "arc" };
    if (chain && slug[chain]) baris.push(`GMGN: https://gmgn.ai/${slug[chain]}/token/${REF_GMGN}_${c}`);
    else baris.push(`GMGN BSC: https://gmgn.ai/bsc/token/${REF_GMGN}_${c}`, `GMGN Robinhood: https://gmgn.ai/robinhood/token/${REF_GMGN}_${c}`);
  }
  baris.push("⚠ Diteruskan otomatis dari grup WA — data, bukan saran beli.");
  return baris.join("\n");
}

/** Dipanggil sekali saat bot mulai: hanya bila wa.aktif DAN sesi login sudah ada (QR sudah dipindai). */
export async function mulaiPembacaWa(): Promise<void> {
  if (!getConfig().wa.aktif) return;
  if (!fs.existsSync(path.join(DIR_AUTH, "creds.json"))) { logger.warn("WhatsApp: belum login — jalankan npx tsx src2/alat/wa-login.ts di konsol server"); return; }
  await sambungWa({ bacaPesan: true });
}
