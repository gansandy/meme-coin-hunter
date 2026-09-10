import { TelegramClient } from "telegram";
import { StringSession } from "telegram/sessions/index.js";
import { NewMessage, type NewMessageEvent } from "telegram/events/index.js";
import { prosesAlertFomo } from "../belajar/alertFomo.js";
import { simpanThesisCopyfomo } from "../belajar/thesisKol.js";
import { getConfig } from "../config.js";
import { getDb } from "../db/database.js";
import { catatCallSmartMoney } from "../belajar/callSmartMoney.js";
import { notify, notifySinyal } from "../events.js";
import { logger } from "../util/logger.js";

// ============================================================================
// PEMBACA DM LEWAT SESI AKUN USER (MTProto / GramJS).
//
// Bot API tidak bisa membaca DM bot lain (copyfomo). Dengan STRING SESI yang dibuat
// user sendiri (scripts/buat-sesi-telegram.cjs), proses ini masuk sebagai akun user,
// HANYA MEMBACA pesan masuk dari pengirim yang terdaftar di telegram.dmPantau,
// menyimpannya mentah ke tabel dm_pantau, dan meneruskan CA yang ditemukan ke jalur
// "call smart money" (nama caller ikut bila terbaca). Tidak pernah mengirim pesan
// atau menekan tombol atas nama user.
// ============================================================================

const RE_EVM = /0x[a-fA-F0-9]{40}/g;
const RE_SOL = /\b[1-9A-HJ-NP-Za-km-z]{32,44}\b/g;

function ekstrakCa(teks: string): string[] {
  const out = new Set<string>();
  for (const m of teks.match(RE_EVM) ?? []) out.add(m);
  for (const m of teks.match(RE_SOL) ?? []) {
    // buang yang jelas bukan alamat (kata panjang huruf semua / angka semua)
    if (/^[0-9]+$/.test(m) || /^[a-zA-Z]+$/.test(m)) continue;
    out.add(m);
  }
  return [...out];
}

let klien: TelegramClient | null = null;

export async function mulaiSesiPengguna(): Promise<boolean> {
  const cfg = getConfig().telegram;
  if (!cfg.sesiPengguna || !cfg.apiId || !cfg.apiHash) return false;
  const pantau = new Set(cfg.dmPantau.map((u) => u.replace(/^@/, "").toLowerCase()));
  const chatPantau = new Set(cfg.chatPantau.map((u) => u.replace(/^@/, "").toLowerCase()));
  // Channel repost tweet (varian T, 10 Sep 2026): ikut dicatat ke dm_pantau seperti chatCatatSaja, lalu diurai tweetPemicu.ts
  const chatTweet = new Set(getConfig().tweet.chats.map((u) => u.replace(/^@/, "").toLowerCase()));
  const chatCatat = new Set([...cfg.chatCatatSaja.map((u) => u.replace(/^@/, "").toLowerCase()), ...chatTweet]);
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
    klien.addEventHandler(async (ev: NewMessageEvent) => {
      try {
        const msg = ev.message;
        const diterima = Date.now(); // sebelum getSender/getChat — dipakai ukur latensi channel repost tweet
        const teks = msg.message ?? "";
        if (!teks) return;
        const pengirim = (await msg.getSender().catch(() => null)) as { username?: string; firstName?: string; bot?: boolean } | null;
        const namaPengirim = (pengirim?.username ?? "").toLowerCase();
        // Channel/grup yang dipantau: cocokkan username chat-nya (pengirim bisa siapa saja)
        let namaChat = "";
        if (chatPantau.size > 0 || chatCatat.size > 0) {
          const chat = (await msg.getChat().catch(() => null)) as { username?: string; title?: string } | null;
          namaChat = (chat?.username ?? "").toLowerCase();
        }
        const dariDm = pantau.has(namaPengirim);
        const dariChat = namaChat !== "" && chatPantau.has(namaChat);
        const catatSaja = namaChat !== "" && chatCatat.has(namaChat);
        if (!dariDm && !dariChat && !catatSaja) return;
        const nama = dariDm ? namaPengirim : `${namaChat}/${namaPengirim || pengirim?.firstName || "?"}`;
        const ca = ekstrakCa(teks);
        const chatId = String(msg.chatId ?? "");
        const padaDm = Date.now();
        const rDm = getDb()
          .prepare("INSERT OR IGNORE INTO dm_pantau (pada, dari, chat_id, msg_id, teks, ca_json) VALUES (?, ?, ?, ?, ?, ?)")
          .run(padaDm, nama, chatId, msg.id, teks.slice(0, 4000), JSON.stringify(ca));
        if (namaChat !== "" && chatTweet.has(namaChat)) {
          // Varian T: urai tweet tokoh → kata kunci → token narasi (paper). Tidak ditunggu agar pembaca DM tidak tertahan.
          const { prosesPesanTweet } = await import("../belajar/tweetPemicu.js");
          void prosesPesanTweet({ pada: diterima, chat: namaChat, msgId: msg.id, teks }).catch((err) => logger.warn({ err: String(err) }, "tweet pemicu gagal"));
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
  if (klien) {
    await klien.disconnect().catch(() => {});
    klien = null;
  }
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
