import { AsyncLocalStorage } from "node:async_hooks";
import { Bot, InlineKeyboard, GrammyError } from "grammy";
import { getConfig, saveConfig } from "../config.js";
import { getDb, kvGet, kvSet } from "../db/database.js";
import {
  getProposal,
  getPosition,
  getTokenById,
  listOpenPositions,
  listClosedPositions,
  listRecentProposals,
  setProposalStatus,
  setProposalTelegramMsg,
  countProposalsSince,
} from "../db/repos.js";
import { onNewProposal, setPaused, isPaused, type NewProposalEvent } from "../mesin/penilaian.js";
import { activateProposal, manualSell, emergencyStop, tutupSemuaUji } from "../dagang/posisi.js";
import { cekLive, eksekusiTunda, hentikanLive, jualLiveManual, jualSemuaLive, modalUntuk, semuaVarianLive, statusLiveTeks, tesBeliLive, varianLiveUntuk } from "../dagang/eksekutorLive.js";
import { siapTrade } from "../dagang/gmgnTrade.js";
import { batalStopGmgn, teksDaftarStopGmgn } from "../dagang/stopGmgn.js";
import { kvGetJson, kvSetJson } from "../db/database.js";
import type { Chain } from "../collectors/types.js";
import { getSummary, resetPortfolio } from "../dagang/portofolio.js";
import { onNotify, onNotifyArc, onNotifyPipa, onNotifySinyal } from "../events.js";
import { logger } from "../util/logger.js";
import { laporanCekToken, pecahTeksTelegram } from "../belajar/cekToken.js";
import { barisHarianPraPump } from "../belajar/bukuPraPump.js";
import {
  gmgnUrl,
  pesanBantuan,
  pesanBotAktif,
  pesanDetailPosisi,
  pesanLaporanHarian,
  pesanPosisi,
  pesanProposal,
  pesanRingkasanProposal,
  pesanStatus,
} from "./messages.js";
import { jakartaDateKey } from "../util/time.js";
import type { TradePlan } from "../dagang/strategi.js";

let bot: Bot | null = null;
let chatId = 0;
let backtestBerjalan = false;

// CHAT RINGKAS (25 Sep 2026, pemilik: "itu yang ga perlu ga perlu di buang saja di chat itu"). BAWAAN MENYALA: chat utama hanya
// menerima (a) balasan perintah & tombol pemilik (semua yang terjadi selama update Telegram diproses), (b) pesan PENTING —
// uang nyata (notifyPenting: eksekutor live/Jupiter, TJ, CV, penjaga harga) & laporan profit (laporan harian, laporan PM),
// (c) pesan bertombol (konfirmasi beli live). Kartu riset/paper/radar TIDAK dikirim ke chat utama — datanya tetap tercatat di DB,
// grup/topik lain tidak berubah. /kartu = jumlah yang disaring per jenis; /kartu semua = kirim semua lagi; /kartu ringkas = saring.
const konteksKirim = new AsyncLocalStorage<true>();
/** Jalankan pengiriman sebagai pesan PENTING (lolos saringan chat ringkas). */
export function kirimPenting<T>(fn: () => T): T { return konteksKirim.run(true, fn); }
const disaring = new Map<string, number>();
const tanyaTerakhir = new Map<string, number>(); // /tanya & pertanyaan status di grup pipa: maks 1 jawaban per token per 30 dtk
let disaringSejak = Date.now();
const chatRingkas = (): boolean => kvGet("chat_ringkas") !== "0";
/** UJI SAJA: saringan chat ringkas (true = dikirim ke chat utama). */
export const _lolosChatUtamaUntukUji = (text: string): boolean => lolosChatUtama(text);
function lolosChatUtama(text: string): boolean {
  if (!chatRingkas() || konteksKirim.getStore()) return true;
  const jenis = (text.split("\n")[0] ?? "").replace(/<[^>]*>|[*_`]/g, "").replace(/\$[A-Za-z0-9_.]+/g, "$X").replace(/[0-9][0-9.,:%]*/g, "#").trim().slice(0, 48) || "(kosong)";
  if (disaring.size >= 300 && !disaring.has(jenis)) { disaring.clear(); disaringSejak = Date.now(); }
  disaring.set(jenis, (disaring.get(jenis) ?? 0) + 1);
  return false;
}

export async function startBot(): Promise<boolean> {
  const cfg = getConfig();
  if (!cfg.telegram.botToken) {
    logger.warn("Telegram belum dikonfigurasi (token kosong) — bot chat dinonaktifkan.");
    return false;
  }
  chatId = cfg.telegram.chatId;
  bot = new Bot(cfg.telegram.botToken);

  // JARING PENGAMAN FORMAT: kalau Telegram menolak sebuah pesan karena penanda
  // Markdown tidak seimbang (nama token aneh, alasan AI berisi _ atau *), kirim
  // ulang tanpa format daripada pesannya hilang. Berlaku untuk SEMUA pengiriman,
  // termasuk ctx.reply yang tidak punya fallback sendiri.
  bot.api.config.use(async (prev, method, payload, signal) => {
    const res = await prev(method, payload, signal);
    if (
      !res.ok &&
      typeof res.description === "string" &&
      res.description.includes("can't parse entities") &&
      "parse_mode" in payload
    ) {
      logger.warn({ method, alasan: res.description }, "Markdown ditolak Telegram — dikirim ulang polos");
      const polos: Record<string, unknown> = { ...payload };
      delete polos.parse_mode;
      return prev(method, polos as typeof payload, signal);
    }
    return res;
  });

  // Menu perintah "/" di Telegram (user 4 Sep 2026: "/live_on ini di mana?") — daftar
  // perintah utama agar muncul saat mengetik "/"; gagal mendaftar tidak menghentikan bot.
  // 3 Okt 2026 (boss setuju menyederhanakan yang tidak terpakai): menu diringkas ke perintah inti. Handler lain TETAP jalan bila
  // diketik (/status, /posisi, /scan, /thesis, /pantau, /walletq, /pemenang, /hasil, /trader, /live_on, /live_cek, /live_tes,
  // /live_jual, /stop_gmgn, /live_konfirmasi, /kode_sinyal, /sinyal, /narasi, /papan, /kol, /rapor, /fomowallet, dst.).
  // KOL = wallet (boss: "fitur ini dijadikan 1 saja dengan data wallet"): /kol, /rapor, /fomowallet keluar dari menu — /wallet kol memuat
  // handle, kelas, rapor, X & follower per wallet. SAKLAR MATI uang nyata (/uji20_off, /live_off, /live_jual_semua, /stop_darurat) WAJIB
  // tetap di menu (temuan peninjau 3 Okt: menu sempat menulis "/uji20 … | off" padahal handler /uji20 tidak mengenal "off").
  void bot.api
    .setMyCommands([
      { command: "cek", description: "Cek CA: filter, wallet bagus di dalam, X & proyek: /cek <CA> [chain]" },
      { command: "kartu", description: "Chat ringkas: kartu yang disaring (/kartu semua | ringkas)" },
      { command: "conviction", description: "Ringkasan kartu conviction" },
      { command: "wallet", description: "Wallet bagus per chain (vonis untung beli sendiri) & beli di mana: /wallet [bagus|kol|semua] [chain]" },
      { command: "laporan", description: "Laporan harian" },
      { command: "jobs", description: "Status job bot & kueri lambat" },
      { command: "live", description: "Status dagang LIVE (uang sungguhan)" },
      { command: "live_off", description: "Matikan dagang LIVE" },
      { command: "live_jual_semua", description: "Jual SEMUA posisi live" },
      { command: "stop_darurat", description: "Batalkan order / jual semua (paper)" },
      { command: "uji20", description: "Uji pemilik: /uji20 <CA> token pilihan → beli di support; /uji20 on" },
      { command: "uji20_off", description: "Matikan uji $20 (posisi tetap dijual di resistance)" },
      { command: "bdy", description: "Ikuti pilihan Badidoyo: posisi & PnL; /bdy on | /bdy off (live)" },
    ])
    .catch((err) => logger.warn({ err: String(err) }, "setMyCommands gagal"));

  if (chatId === 0) {
    logger.warn(
      "Telegram: chatId belum diketahui. Buka bot Anda di Telegram lalu kirim /start — chat PERTAMA yang mengirim /start akan dijadikan pemilik.",
    );
  }

  // CHAT RINGKAS: semua balasan selama satu update Telegram (perintah/tombol pemilik) lolos saringan.
  bot.use((_ctx, next) => konteksKirim.run(true, next));

  // KEAMANAN: hanya layani chat pemilik. Orang lain diabaikan total.
  // Pengecualian sekali pakai: selama pemilik belum ditetapkan (chatId 0), /start
  // pertama dari chat pribadi akan memasangkan bot ke chat tersebut, lalu
  // gerbang ini langsung mengunci seperti biasa.
  bot.use(async (ctx, next) => {
    if (chatId === 0) {
      const teks = ctx.message?.text ?? "";
      const pribadi = ctx.chat?.type === "private";
      if (!pribadi || !/^\/(start|mulai)\b/.test(teks) || !ctx.chat?.id) return;
      chatId = ctx.chat.id;
      const c = getConfig();
      c.telegram.chatId = chatId;
      saveConfig(c);
      logger.info(`Telegram dipasangkan ke chat ${chatId} (${ctx.from?.username ?? "?"}).`);
      await ctx.reply(`✅ Bot terhubung ke chat ini. Semua sinyal akan dikirim ke sini.`);
    }
    // Pesan dari chat lain hanya diterima dari (a) grup yang diizinkan pemilik lewat
    // /izinkan, atau (b) post channel tempat bot dijadikan admin oleh pemilik.
    // Di sanalah alert copyfomo/Cielo dibaca otomatis — bot tidak bisa membaca DM
    // bot lain, tapi bisa membaca grup/channel tempat ia diundang.
    if (ctx.chat?.id !== chatId) {
      if (ctx.channelPost) { await next(); return; }
      const teksMasuk = ctx.message?.text ?? "";
      const dariPemilik = ctx.from?.id === chatId;
      // Akun KEDUA pemilik (penerima sinyal, dipasangkan lewat kode /kode_sinyal dari chat utama → terbukti miliknya).
      // Pemilik 19 Sep: akun inilah yang ia pakai di grup pipa. Wewenangnya TERBATAS pada grup pipa (/pasang, /pipa,
      // /entry, /keluar) — TIDAK termasuk perintah uang (/live_on, /live_off, /live_jual_semua, config) yang tetap
      // hanya dari chat utama pemilik.
      const idSinyal = Number(getConfig().telegram.chatIdSinyal) || 0;
      const pemilikPipa = dariPemilik || (idSinyal > 0 && ctx.from?.id === idSinyal);
      // Pemasangan chat kedua penerima sinyal (akun lain user): butuh kode dari /kode_sinyal di chat utama
      if (ctx.chat?.type === "private" && teksMasuk.startsWith("/pasang_sinyal")) {
        const kode = teksMasuk.split(/\s+/)[1] ?? "";
        const simpan = kvGetJson<{ kode: string; sampai: number } | null>("kode_sinyal", null);
        if (!simpan || !kode || simpan.kode !== kode || Date.now() > simpan.sampai) {
          await ctx.reply("Kode salah atau kedaluwarsa. Minta kode baru dengan /kode_sinyal di chat utama bot, lalu kirim /pasang_sinyal <kode> di sini dalam 10 menit.");
          return;
        }
        const c = getConfig();
        c.telegram.chatIdSinyal = ctx.chat.id;
        saveConfig(c);
        kvSet("kode_sinyal", "");
        await ctx.reply(`✅ Chat ini terpasang sebagai penerima sinyal ${c.telegram.varianSinyal.join("/")}. Kartu sinyal masuk saat posisi paper varian itu dibuka, TP tercapai, dan ditutup.`);
        await sendMessage(`📡 Sinyal ${c.telegram.varianSinyal.join("/")} kini juga dikirim ke @${ctx.from?.username ?? String(ctx.chat.id)}.`);
        return;
      }
      if (ctx.chat?.type === "private" && ctx.chat.id === getConfig().telegram.chatIdSinyal && teksMasuk.startsWith("/")) {
        await ctx.reply("Chat ini hanya menerima kartu sinyal. Perintah bot dijalankan dari chat utama.");
        return;
      }
      // GRUP ARC (user 16 Sep 2026): dijalankan pemilik DI DALAM grup ARC → semua sinyal & info chain arc ke grup itu
      if (dariPemilik && ctx.chat && teksMasuk.startsWith("/pasang_arc")) {
        const c = getConfig();
        c.telegram.chatIdArc = ctx.chat.id;
        saveConfig(c);
        await ctx.reply(
          `✅ Grup ini terpasang sebagai GRUP ARC (chat ${ctx.chat.id}).\n` +
            `Masuk ke sini: semua alert copyfomo chain arc (termasuk yang tidak lolos saringan, dengan alasannya), kartu posisi paper F4A, ` +
            `konfluensi Arc, exit posisi Arc, status kesiapan live Arc, ringkasan pasar Arc tiap jam, dan papan wallet Arc.\n` +
            `Cabut dengan /cabut_arc.`,
        );
        return;
      }
      if (dariPemilik && ctx.chat && teksMasuk.startsWith("/cabut_arc")) {
        const c = getConfig();
        c.telegram.chatIdArc = 0;
        saveConfig(c);
        await ctx.reply("✅ Grup ARC dicabut — pesan Arc kembali ke chat utama bot.");
        return;
      }
      // GRUP PIPA ber-topik (19 Sep 2026): /pasang <topik> diketik pemilik DI DALAM topik → simpan chat id + message_thread_id.
      // Pola ketat (spasi wajib sesudah /pasang) supaya /pasang_arc & /pasang_sinyal di atas tidak pernah tertangkap di sini.
      // Diagnosa (19 Sep): /pasang yang sampai tetapi BUKAN dari akun pemilik dulu diabaikan diam-diam → pemilik
      // tidak tahu kenapa "tidak ada reaksi". Sekarang dicatat dan dijawab singkat (admin anonim = id 1087968824).
      if (!pemilikPipa && ctx.chat && /^\/pasang(@\w+)?(\s|$)/.test(teksMasuk)) {
        const anonim = ctx.from?.id === 1087968824 || !!ctx.message?.sender_chat;
        logger.warn(`/pasang DITOLAK di chat ${ctx.chat.id} (${ctx.chat.title ?? "?"}): pengirim ${ctx.from?.id ?? "?"} @${ctx.from?.username ?? "?"}${anonim ? " (ADMIN ANONIM)" : ""} ≠ pemilik`);
        await ctx.reply(anonim
          ? "Perintah ini terkirim sebagai ADMIN ANONIM, jadi bot tidak bisa mengenali pemilik. Matikan 'Remain anonymous' di hak adminmu lalu ulangi."
          : "Perintah /pasang hanya diterima dari akun pemilik bot (akun yang dipakai di chat utama bot).").catch(() => undefined);
        return;
      }
      if (pemilikPipa && ctx.chat && /^\/pasang(@\w+)?(\s|$)/.test(teksMasuk)) {
        const m = await import("../pipa/kartu.js");
        const h = m.pasangTopik(teksMasuk, ctx.chat.id, ctx.message?.message_thread_id ?? null);
        await ctx.reply(h.pesan);
        return;
      }
      // MUTE CONVICTION (23 Sep 2026, pemilik): di grup pipa, HANYA username di conviction.muteUser (globalsquad) yang boleh
      // /mute <CA> (atau balas kartu dengan /mute) → token itu tidak dapat kartu Conviction/UPDATE lagi. /unmute, /mutelist.
      if (ctx.chat && ctx.chat.id === getConfig().telegram.grupPipa.chatId && /^\/(mute|unmute|mutelist)(@\w+)?(\s|$)/i.test(teksMasuk)) {
        const izin = getConfig().conviction.muteUser.map((u) => u.toLowerCase().replace(/^@/, ""));
        if (!izin.includes((ctx.from?.username ?? "").toLowerCase())) { await ctx.reply("Hanya " + izin.map((u) => "@" + u).join(", ") + " yang boleh memakai /mute.").catch(() => undefined); return; }
        const m = await import("../belajar/conviction.js");
        const balasan = (ctx.message?.reply_to_message as { text?: string } | undefined)?.text ?? "";
        const h = m.perintahMute(teksMasuk, balasan, ctx.from?.username ?? "?");
        await ctx.reply(h, { reply_parameters: ctx.message ? { message_id: ctx.message.message_id } : undefined }).catch(() => undefined);
        return;
      }
      // TANYA STATUS (26 Sep 2026, pemilik: "Di group conviction aku juga bisa tanya. Misal quanta ini statusnya gimana?
      // Convictionnya siapa saja yang hold"): di grup pipa, /tanya <ticker|CA> atau pesan biasa yang menyebut token (balas kartu,
      // CA, $TICKER, nama token berkartu 7 hari) + kata tanya → jawaban status di topik yang sama. Maks 1 jawaban/token/30 dtk.
      if (ctx.chat && ctx.chat.id === getConfig().telegram.grupPipa.chatId && !ctx.from?.is_bot && teksMasuk
        && (/^\/tanya(@\w+)?(\s|$)/i.test(teksMasuk) || !teksMasuk.startsWith("/"))) {
        const perintah = teksMasuk.startsWith("/");
        const m = await import("../belajar/tanyaConviction.js");
        const balasan = (ctx.message?.reply_to_message as { text?: string } | undefined)?.text ?? "";
        const isi = perintah ? teksMasuk.replace(/^\/\S+\s*/, "") : teksMasuk;
        const t = (() => { try { return m.cariTokenDitanya(perintah && isi && !isi.startsWith("$") && !m.adaKataTanya(isi) && !/^(0x|[1-9A-HJ-NP-Za-km-z]{32})/.test(isi) ? `$${isi}` : isi, balasan, Date.now(), !perintah); } catch (err) { logger.warn({ err: String(err) }, "tanya: cari token gagal"); return null; } })();
        const opsi = { parse_mode: "HTML" as const, link_preview_options: { is_disabled: true }, reply_parameters: ctx.message ? { message_id: ctx.message.message_id } : undefined };
        if (!t) { if (perintah) await ctx.reply("Token tidak ketemu. Kirim /tanya <CA> atau /tanya $TICKER, atau balas kartunya dengan pertanyaan.", opsi).catch(() => undefined); return; }
        const kunciTanya = `tanya_${t.ca}`;
        if (Date.now() - (tanyaTerakhir.get(kunciTanya) ?? 0) < 30_000) return;
        tanyaTerakhir.set(kunciTanya, Date.now());
        try { await ctx.reply(await m.jawabStatus(t), opsi); }
        catch (err) { logger.warn({ err: String(err) }, "tanya: jawab gagal"); await ctx.reply("Gagal menyusun status token ini, coba lagi sebentar.", opsi).catch(() => undefined); }
        return;
      }
      // Perintah pipa boleh dijalankan pemilik dari DALAM grup pipa (dijawab di topik yang sama).
      if (pemilikPipa && ctx.chat && ctx.chat.id === getConfig().telegram.grupPipa.chatId && /^\/(pipa|entry|keluar|rd|rs|banding)(@\w+)?(\s|$)/.test(teksMasuk)) {
        await next();
        return;
      }
      if (dariPemilik && ctx.chat && teksMasuk.startsWith("/izinkan")) {
        kvSet("grup_izin_" + ctx.chat.id, ctx.chat.title ?? String(ctx.chat.id));
        await ctx.reply("✅ Grup ini diizinkan — CA yang muncul di sini dinilai sebagai call smart money. Pastikan privacy mode bot DIMATIKAN di BotFather (/setprivacy → Disable) agar bot membaca semua pesan, bukan hanya perintah.");
        return;
      }
      if (dariPemilik && ctx.chat && teksMasuk.startsWith("/cabut")) {
        kvSet("grup_izin_" + ctx.chat.id, "0");
        await ctx.reply("Grup ini tidak lagi dipantau.");
        return;
      }
      const izin = ctx.chat ? kvGet("grup_izin_" + ctx.chat.id) : null;
      if (izin === null || izin === "0") return;
    }
    await next();
  });

  bot.command("mulai", (ctx) => ctx.reply(pesanBantuan(), { parse_mode: "Markdown" }));
  bot.command("start", (ctx) => ctx.reply(pesanBantuan(), { parse_mode: "Markdown" }));

  bot.command("status", (ctx) => ctx.reply(pesanStatus(getSummary()), { parse_mode: "Markdown" }));

  // /cek: teks lama + 3 baris baru (👛 Wallet, 💭 Thesis, 🏃 Runner) + tautan dashboard #cek=<chain>:<ca> (10 Sep 2026, §8).
  // Pemisah argumen dibetulkan: sebelumnya /s+/ (tanpa backslash) memotong alamat Solana yang mengandung huruf "s".
  bot.command("cek", async (ctx) => {
    const arg = (ctx.match ?? "").toString().trim().split(/\s+/).filter(Boolean);
    if (!arg[0]) { await ctx.reply("Pakai: /cek <alamat kontrak> [robinhood|bsc|base|solana]"); return; }
    await ctx.reply("Memeriksa…");
    // 3 Okt 2026: teks V2 (FILTER → ⭐ WALLET BAGUS → 𝕏 & PROYEK) dipecah per blok ≤ 3900 huruf — dulu .slice(0, 4000) diam-diam
    // memotong blok wallet bagus di akhir pesan.
    try { for (const bagian of pecahTeksTelegram(await laporanCekToken(arg[0], arg[1]))) await ctx.reply(bagian, { link_preview_options: { is_disabled: true } }); } catch (err) { await ctx.reply(`Gagal memeriksa: ${String(err).slice(0, 200)}`); }
  });
  // /apikey (5 Okt 2026): kunci API luar untuk aplikasi lain milik boss — daftar / baru <nama> / hapus <nama> (dashboard/apiLuar.ts).
  // Hanya chat utama pemilik: kunci asli tampil sekali di sini, config hanya menyimpan sha256-nya.
  bot.command("apikey", async (ctx) => {
    if (ctx.chat?.id !== chatId) { await ctx.reply("Perintah ini hanya di chat pribadi pemilik."); return; }
    const { kelolaKunciApi } = await import("../dashboard/apiLuar.js");
    await ctx.reply(kelolaKunciApi((ctx.match ?? "").toString().trim().split(/\s+/).filter(Boolean)), { parse_mode: "HTML", link_preview_options: { is_disabled: true } });
  });
  // /fundamental <CA> [chain] [baru] (4 Okt 2026): agen fundamental — pasar, X, situs, holder, ringkasan AI (belajar/fundamental.ts).
  bot.command("fundamental", async (ctx) => {
    const arg = (ctx.match ?? "").toString().trim().split(/\s+/).filter(Boolean);
    if (!arg[0]) { await ctx.reply("Pakai: /fundamental <alamat kontrak> [solana|bsc|robinhood|base] [baru] · /fundamental rapor [hari]"); return; }
    if (arg[0].toLowerCase() === "rapor") {
      const { raporFundamental } = await import("../belajar/fundamental.js");
      await ctx.reply(raporFundamental(undefined, Math.max(1, Math.min(90, Number(arg[1]) || 14))), { parse_mode: "HTML" });
      return;
    }
    const paksa = arg.includes("baru");
    const chain = arg.slice(1).find((x) => x !== "baru") ?? null;
    await ctx.reply("Menganalisis fundamental (±1 menit)…");
    try {
      const { analisaFundamental, susunKartuFundamental } = await import("../belajar/fundamental.js");
      const h = await analisaFundamental(arg[0], chain, { paksa });
      for (const bagian of pecahTeksTelegram(susunKartuFundamental(h, Date.now()))) await ctx.reply(bagian, { parse_mode: "HTML", link_preview_options: { is_disabled: true } });
    } catch (err) { await ctx.reply(`Gagal: ${String(err).slice(0, 200)}`); }
  });
  // /penjaga <CA> [chain] (14 Okt 2026, boss: fitur wallet penjaga ala cryptoiz): status penjaga harga + mulai pantau 48 jam.
  // /papanpenjaga: peringkat token dipantau (belajar/penjaga.ts). Data pantauan, bukan saran beli.
  bot.command("penjaga", async (ctx) => {
    const arg = (ctx.match ?? "").toString().trim().split(/\s+/).filter(Boolean);
    if (!arg[0]) { await ctx.reply("Pakai: /penjaga <alamat kontrak> [solana|bsc|robinhood] · /papanpenjaga"); return; }
    try {
      const { statusPenjaga, pantauPenjaga, susunKartuPenjaga } = await import("../belajar/penjaga.js");
      const ca = arg[0].startsWith("0x") ? arg[0].toLowerCase() : arg[0];
      const chain = (arg[1] ?? (ca.startsWith("0x") ? "bsc" : "solana")).toLowerCase();
      const { alamatSah, CHAIN_PENJAGA } = await import("../belajar/penjaga.js");
      if (!CHAIN_PENJAGA.includes(chain) || !alamatSah(chain, ca)) { await ctx.reply(`Alamat/chain tidak sah. Chain: ${CHAIN_PENJAGA.join(", ")}`); return; }
      pantauPenjaga(chain, ca, "perintah");
      const sym = (getDb().prepare("SELECT symbol FROM tokens WHERE chain = ? AND address = ?").get(chain, ca) as { symbol?: string } | undefined)?.symbol ?? null;
      await ctx.reply(susunKartuPenjaga(statusPenjaga(chain, ca), sym), { parse_mode: "HTML", link_preview_options: { is_disabled: true } });
      if (chain === "solana") {
        // 24 Okt 2026: dompet penjaga lintas token (riset cryptoiz) yang MASIH memegang token ini — saldo RPC
        const { cekDompetPenjagaToken } = await import("../cepat/pantauPenjaga.js");
        const h = await cekDompetPenjagaToken(ca);
        const daftar = h.pegang.slice(0, 15).map((p) => `• tier ${p.tier}\n<code>${p.w}</code>`).join("\n");
        await ctx.reply([`🛡 <b>Dompet penjaga (riset) yang masih pegang</b>: ${h.pegang.length} dari ${h.dicek} dicek`,
          `A ${h.tier.A} · B ${h.tier.B} · C ${h.tier.C} · trader dip ${h.tier.T}`, daftar,
          "<i>Patokan cryptoiz: ≥ 10 penjaga sesudah turun 50–80 % biasanya memantul. Data pantauan, bukan saran beli.</i>"].filter(Boolean).join("\n"),
          { parse_mode: "HTML", link_preview_options: { is_disabled: true } });
      }
    } catch (err) { await ctx.reply(`Gagal: ${String(err).slice(0, 200)}`); }
  });
  // /tokendijaga (24 Okt 2026): papan token yang sedang dipegang ≥ 2 dompet penjaga (job penjaga-pindai 15 mnt)
  bot.command("tokendijaga", async (ctx) => {
    try {
      const p = kvGetJson<{ pada: number; dompetDicek: number; token: Array<{ mint: string; nPenjaga: number; tier: Record<string, number>; usd: number | null; simbol: string | null; mcap: number | null }> } | null>("penjaga_token_dijaga", null);
      if (!p) { await ctx.reply("Papan token dijaga belum ada (job penjaga-pindai jalan tiap 15 mnt)."); return; }
      const f = (x: number | null) => x === null ? "?" : x >= 1e6 ? `$${(x / 1e6).toFixed(2)} jt` : x >= 1e3 ? `$${(x / 1e3).toFixed(1)}K` : `$${Math.round(x)}`;
      const baris = p.token.slice(0, 15).map((t, i) => `${i + 1}. <b>${(t.simbol ?? "?").replace(/[<>&]/g, "")}</b> · ${t.nPenjaga} penjaga (A ${t.tier.A}/B ${t.tier.B}/C ${t.tier.C}) · MC ${f(t.mcap)} · dipegang ${f(t.usd)}\n<code>${t.mint}</code>`);
      await ctx.reply([`🛡 <b>TOKEN DIJAGA</b> · ${new Date(p.pada + 7 * 3_600_000).toISOString().slice(11, 16)} WIB · ${p.dompetDicek} dompet dicek`, ...(baris.length ? baris : ["(belum ada token dipegang ≥ 2 penjaga)"]), "<i>Data pantauan, bukan saran beli</i>"].join("\n"),
        { parse_mode: "HTML", link_preview_options: { is_disabled: true } });
    } catch (err) { await ctx.reply(`Gagal: ${String(err).slice(0, 200)}`); }
  });
  // /dompetpenjaga (24 Okt 2026): daftar dompet penjaga lintas token + beli terakhir mereka (belajar/penjagaDompet.ts)
  bot.command("dompetpenjaga", async (ctx) => {
    try {
      const { daftarDompetPenjaga } = await import("../belajar/penjagaDompet.js");
      const { statPenjagaDompet } = await import("../cepat/pantauPenjaga.js");
      const d = daftarDompetPenjaga();
      const beli = kvGetJson<Array<{ w: string; tier: string; mint: string; usd: number | null; ts: number }>>("penjaga_dompet_beli", []).slice(-8).reverse();
      const per = (t: string) => d.filter((x) => x.tier === t).length;
      const teks = [`🛡 <b>DOMPET PENJAGA</b>: ${d.length} (A ${per("A")} · B ${per("B")} · C ${per("C")} · trader dip ${per("T")})`,
        `Pemantau: ${statPenjagaDompet.sambung ? "tersambung" : "belum tersambung"} · beli tercatat ${statPenjagaDompet.beli} · alarm ${statPenjagaDompet.alarm}`,
        "<b>Beli terakhir:</b>", ...(beli.length ? beli.map((b) => `• ${new Date(b.ts + 7 * 3_600_000).toISOString().slice(5, 16).replace("T", " ")} tier ${b.tier} $${b.usd ?? "?"}\n<code>${b.mint}</code>`) : ["(belum ada)"]),
        "<i>Data pantauan, bukan saran beli</i>"].join("\n");
      await ctx.reply(teks, { parse_mode: "HTML", link_preview_options: { is_disabled: true } });
    } catch (err) { await ctx.reply(`Gagal: ${String(err).slice(0, 200)}`); }
  });
  bot.command("papanpenjaga", async (ctx) => {
    try { const { papanPenjaga } = await import("../belajar/penjaga.js"); await ctx.reply(papanPenjaga(10), { parse_mode: "HTML", link_preview_options: { is_disabled: true } }); }
    catch (err) { await ctx.reply(`Gagal: ${String(err).slice(0, 200)}`); }
  });
  // /rotasi (4 Okt 2026): laporan terakhir papan bukti rotasi modal BSC vs Solana vs Base (belajar/papanRotasi.ts, job 6 jam).
  // Hanya membaca DB — tidak memicu pengambilan. Data riset, bukan sinyal beli.
  bot.command("rotasi", async (ctx) => {
    try {
      const { laporanTerakhir } = await import("../belajar/papanRotasi.js");
      const l = laporanTerakhir();
      if (!l) { await ctx.reply("Belum ada laporan papan rotasi (job papan-rotasi tiap 6 jam)."); return; }
      for (const bagian of pecahTeksTelegram(l.teks)) await ctx.reply(bagian, { link_preview_options: { is_disabled: true } });
    } catch (err) { await ctx.reply(`Gagal: ${String(err).slice(0, 200)}`); }
  });
  // /scan <CA> [chain] — minta kartu Rick/TokenScan lewat grup scan (belajar/scanGrup.ts) lalu tampilkan HASIL
  // TERURAI + TEKS MENTAH. Teks mentah sengaja ikut supaya alias parser bisa diperbaiki dari kartu yang nyata.
  // Tanpa argumen: status rem/kuota/chat yang terpasang. Ini satu-satunya perintah yang memicu pengiriman.
  bot.command("scan", async (ctx) => {
    const arg = (ctx.match ?? "").toString().trim().split(/\s+/).filter(Boolean);
    const { blokScanCek, mintaScan, teksStatusScan } = await import("../belajar/scanGrup.js");
    if (!arg[0]) { await ctx.reply(teksStatusScan().slice(0, 4000)); return; }
    await ctx.reply("Meminta kartu ke grup scan…");
    try {
      const h = await mintaScan(arg[0], arg[1] ?? null, "cek");
      if (!h) { await ctx.reply(`Tidak ada permintaan yang dikirim.\n\n${teksStatusScan().slice(0, 3000)}`); return; }
      const mentah = h.teksMentah ? `\n\n--- TEKS MENTAH (${h.bot ?? "?"}) ---\n${h.teksMentah}` : "";
      await ctx.reply((blokScanCek(h) + mentah).slice(0, 4000), { link_preview_options: { is_disabled: true } });
    } catch (err) { await ctx.reply(`Gagal: ${String(err).slice(0, 200)}`); }
  });
  // /walletq <CA> [chain] — lapisan wallet (kualitasWalletToken) saja, DB tanpa jaringan (10 Sep 2026, §8)
  bot.command("walletq", async (ctx) => {
    const arg = (ctx.match ?? "").toString().trim().split(/\s+/).filter(Boolean);
    if (!arg[0]) { await ctx.reply("Pakai: /walletq <alamat kontrak> [robinhood|bsc|base|solana]"); return; }
    try {
      const { getTokenByAddress } = await import("../db/repos.js");
      const { kualitasWalletToken } = await import("../belajar/walletKonfirmasi.js");
      const { teksWalletRingkas, tautanDashboardCek, chainSah } = await import("../belajar/cekToken.js");
      const chains = arg[1] && chainSah(arg[1]) ? [arg[1]] : (["robinhood", "bsc", "base", "solana"] as const);
      let token: { id: number; chain: string; symbol: string | null } | undefined;
      for (const c of chains) { token = getTokenByAddress(c, arg[0]); if (token) break; }
      if (!token) { await ctx.reply(`Token ${arg[0].slice(0, 10)}… belum ada di DB bot — jalankan /pantau <CA> [chain] dulu supaya dibuat & direkam.`); return; }
      const w = kualitasWalletToken(token.id);
      const tier = (t: string) => w.walletDikenal.filter((x) => x.tier === t);
      const baris = [
        `👛 WALLET $${token.symbol ?? "?"} (${token.chain}) ${arg[0].slice(0, 8)}…`,
        teksWalletRingkas(w),
        ...Object.entries(w.komponen).map(([k, v]) => `• ${k}: ${v.adaData ? `${Math.round(v.nilai)}/${v.maks}` : `–/${v.maks}`} ${v.catatan}`),
        ...["A", "B", "C"].flatMap((t) => tier(t).slice(0, 5).map((x) => `  ${t} ${x.handle ?? x.wallet.slice(0, 8) + "…"} edge ${Math.round(x.skorEdge)} hit ${x.hitRate === null ? "?" : Math.round(x.hitRate * 100) + "%"} runner ${x.nRunner}/${x.nToken}${x.retensi === "beliTeramati" ? " beli-teramati" : x.retensi === "unknown" ? "" : ` ${x.retensi}`}`)),
        ...w.repeatBuyers.slice(0, 5).map((x) => `  repeat ${x.handle ?? x.wallet.slice(0, 8) + "…"} beli ${x.nBeli}× $${Math.round(x.usdBeli)} jual ${x.nJual}×${x.menambah ? " menambah" : ""}`),
        ...(w.catatan.length ? ["Catatan: " + w.catatan.join("; ")] : []),
        tautanDashboardCek(token.chain, arg[0]),
      ];
      await ctx.reply(baris.join("\n").slice(0, 3900), { link_preview_options: { is_disabled: true } });
    } catch (err) { await ctx.reply(`Gagal membaca wallet: ${String(err).slice(0, 200)}`); }
  });
  // /pantau <CA> [chain] — masukkan token ke mikro_watch tier 1 (sama dengan tombol "📡 Pantau 15 menit" di dashboard); tidak membuka posisi
  bot.command("pantau", async (ctx) => {
    const arg = (ctx.match ?? "").toString().trim().split(/\s+/).filter(Boolean);
    if (!arg[0]) { await ctx.reply("Pakai: /pantau <alamat kontrak> [robinhood|bsc|base|solana] — token masuk watchlist runner tier 1, data mikro direkam per menit; cek lagi dengan /cek setelah 5–15 menit."); return; }
    try {
      const { pantauTokenManual, tautanDashboardCek } = await import("../belajar/cekToken.js");
      const h = await pantauTokenManual(arg[0], arg[1], "telegram");
      if (!h.ok) { await ctx.reply(`✕ Tidak bisa memantau: ${h.alasan}`); return; }
      // 3 Okt 2026: kolektor mikro bisa MATI (MODE HANYA DATA) — jangan menjanjikan data yang tidak akan terkumpul
      const ekor = h.peringatan ? `⚠️ ${h.peringatan}.` : "Data mikro terkumpul per menit — /cek lagi setelah 5–15 menit untuk Entry Score.";
      await ctx.reply(`📡 ${h.sudahDipantau ? "Sudah dipantau" : "Dipantau"} (${h.chain}, token #${h.tokenId}${h.baru ? ", baru dibuat dari DexScreener" : ""}): ${h.alasan}. ${ekor}\n${tautanDashboardCek(h.chain ?? "auto", arg[0])}`, { link_preview_options: { is_disabled: true } });
    } catch (err) { await ctx.reply(`Gagal memantau: ${String(err).slice(0, 200)}`); }
  });
  // Thesis KOL (10 Sep 2026, rencana cari-runner §7): /thesis <CA> [chain] → gabungan caller lintas sumber, DB saja
  // /saran → narasi yang sedang jalan & saran entry agen alpha; /saran ulang → jalankan agen sekarang (1 panggilan model)
  bot.command("saran", async (ctx) => {
    const arg = (ctx.match ?? "").toString().trim().toLowerCase();
    try {
      const { jalankanSaranAlpha, saranTerakhir, formatKartuSaran } = await import("../belajar/saranAlpha.js");
      const h = arg === "ulang" ? await jalankanSaranAlpha({ kirim: false }) : saranTerakhir();
      if (!h) { await ctx.reply("Agen saran belum pernah jalan. Ketik /saran ulang untuk menjalankannya sekarang."); return; }
      await ctx.reply((h.gagal ? `✗ ${h.gagal}\n\n` : "") + formatKartuSaran(h).slice(0, 3900));
    } catch (err) { await ctx.reply(`Gagal: ${String(err).slice(0, 200)}`); }
  });
  // KOLplus (11 Sep 2026 malam): /kolplus → status & posisi; /kolplus tambah <handle> | hapus <handle> → daftar handle tambahan (kv)
  bot.command("kolplus", async (ctx) => {
    const arg = (ctx.match ?? "").toString().trim();
    try {
      const { ringkasKolPlus } = await import("../belajar/kolPlus.js");
      const m = arg.match(/^(tambah|hapus)\s+@?([A-Za-z0-9_]+)/i);
      if (m) {
        const h = m[2]!.toLowerCase();
        const daftar = kvGetJson<string[]>("kolplus_handles_tambahan", []);
        kvSetJson("kolplus_handles_tambahan", m[1]!.toLowerCase() === "tambah" ? [...new Set([...daftar, h])] : daftar.filter((x) => x !== h));
      }
      await ctx.reply(ringkasKolPlus().slice(0, 3900));
    } catch (err) { await ctx.reply(`Gagal: ${String(err).slice(0, 200)}`); }
  });
  // KESEHATAN JOB (18 Sep 2026, bug rh-swap beku): /jobs → umur tick terakhir, p50/p95 durasi, jumlah `hang`
  //   (tick yang dilepas paksa oleh watchdog), gagal beruntun, dan LAG EVENT LOOP. Job paling bermasalah di atas.
  //   /jobs <n> → batasi jumlah baris. Hanya MEMBACA statistik in-memory scheduler (juga tersimpan di kv job_stat_*).
  bot.command("jobs", async (ctx) => {
    const maks = Math.max(5, Math.min(60, Number(String(ctx.match ?? "").trim()) || 25));
    try {
      const { teksJobs } = await import("../scheduler.js");
      const { kueriLambat } = await import("../db/database.js");
      // Kueri SQLite lambat = event loop berhenti selama itu (better-sqlite3 sinkron). Tersangka nomor satu
      // kalau lag loop tinggi, jadi ditempel langsung di bawah daftar job.
      const lambat = kueriLambat(5);
      const ekor = lambat.length
        ? "\n\n🐌 SQL paling lambat:\n" + lambat.map((q) => `${q.msMaks}ms maks / ${q.msRata}ms rata (${q.n}×) — ${q.sql.slice(0, 90)}`).join("\n")
        : "";
      await ctx.reply((teksJobs(maks) + ekor).slice(0, 3900));
    } catch (err) { await ctx.reply(`Gagal: ${String(err).slice(0, 200)}`); }
  });
  // ROSTER KOL (17 Sep 2026, perintah pemilik "influencer-influencer kripto yang valid kamu harus punya Twitter-nya"):
  //   /kol → daftar handle X + JENIS MAIN (horizon harian/mingguan/bulanan · tier mcap · drawdown setelah zona ·
  //   chain) + rekam jejak call (n call, ≥2×/24 j, ≥2×/7 h, rug 7 hari, zona tersentuh) dan kolom TERPISAH alert
  //   copyfomo. Status: valid / belum dinilai (<minCall call — kekurangan data, bukan vonis) / ditolak.
  //   /kol <n> → batasi jumlah baris per bagian. Perintah ini hanya MEMBACA tabel kol_roster (diisi tick harian).
  bot.command("kol", async (ctx) => {
    const maks = Math.max(3, Math.min(40, Number(String(ctx.match ?? "").trim()) || 15));
    try { const { ringkasKolRoster } = await import("../belajar/kolRoster.js"); await ctx.reply(ringkasKolRoster(maks).slice(0, 3900)); }
    catch (err) { await ctx.reply(`Gagal: ${String(err).slice(0, 200)}`); }
  });
  // PAPAN CALLER (23 Sep 2026, MODE HANYA DATA — buku_call): /papan [hari] [chain] [24j|7h] → top 20 caller,
  //   peringkat urut median kelipatan_pengikut (24j secara default, atau 7h bila diminta — keduanya SELALU
  //   ditampilkan berdampingan; 7h = trader yang profit memegang berhari-hari, jendela 24j saja memotong
  //   runner yang baru meledak belakangan, minimal 5 call). /papan <nama caller> → rincian call caller itu.
  //   Hanya MEMBACA buku_call/buku_call_hasil (diisi job buku-call/buku-call-hasil).
  bot.command("papan", async (ctx) => {
    const arg = String(ctx.match ?? "").trim();
    try {
      const { papanCaller, rincianCaller } = await import("../belajar/bukuCall.js");
      const bagian = arg.split(/\s+/).filter(Boolean);
      const angkaAtauChain = new Set(["solana", "bsc", "base", "robinhood", "arc"]);
      const horizonSet = new Set(["24j", "7h"]);
      if (bagian.length > 0 && !/^\d+$/.test(bagian[0]!) && !angkaAtauChain.has(bagian[0]!.toLowerCase()) && !horizonSet.has(bagian[0]!.toLowerCase())) {
        const baris = rincianCaller(bagian.join(" "));
        if (baris.length === 0) { await ctx.reply(`Belum ada call tercatat untuk "${arg}".`); return; }
        const teks = [`Rincian call "${arg}" (${baris.length} baris):`, ...baris.slice(0, 25).map((b) => {
          const t = new Date(b.pada).toISOString().slice(0, 16).replace("T", " ");
          return `${t} [${b.sumber}] ${b.aksi} ${b.ca.slice(0, 10)}… puncak24j ${b.puncak24j?.toFixed(2) ?? "?"}x/pengikut ${b.kelipatanPengikut24j?.toFixed(2) ?? "?"}x, ` +
            `puncak7h ${b.puncak7h?.toFixed(2) ?? "?"}x/pengikut ${b.kelipatanPengikut7h?.toFixed(2) ?? "?"}x (${b.cakupan ?? "?"})`;
        })].join("\n");
        await ctx.reply(teks.slice(0, 3900));
        return;
      }
      let sejakHari = 30, chain: string | undefined, horizon: "24j" | "7h" = "24j";
      for (const b of bagian) {
        if (/^\d+$/.test(b)) sejakHari = Number(b);
        else if (angkaAtauChain.has(b.toLowerCase())) chain = b.toLowerCase();
        else if (horizonSet.has(b.toLowerCase())) horizon = b.toLowerCase() as "24j" | "7h";
      }
      const papan = papanCaller({ sejakHari, chain, minCall: 5, horizon });
      if (papan.length === 0) { await ctx.reply("Belum ada caller dengan ≥5 call di jendela ini."); return; }
      const teks = [`Papan caller — ${sejakHari} hari terakhir${chain ? `, ${chain}` : ""} (≥5 call, urut ${horizon}):`, ...papan.slice(0, 20).map((b, i) =>
        `${i + 1}. ${b.caller} [${b.sumber}] n=${b.nCall} · 24j: median ${b.medianKelipatanPengikut24j?.toFixed(2) ?? "?"}x` +
        ` (tanpa3 ${b.medianTanpa3Terbaik?.toFixed(2) ?? "?"}x, ≥2x ${b.pctPuncak24Ge2x?.toFixed(0) ?? "?"}%)` +
        ` · 7h (n=${b.nCall7h}): median ${b.medianKelipatanPengikut7h?.toFixed(2) ?? "?"}x (tanpa3 ${b.medianTanpa3Terbaik7h?.toFixed(2) ?? "?"}x, ≥2x ${b.pctPuncak7hGe2x?.toFixed(0) ?? "?"}%)`)].join("\n");
      await ctx.reply(teks.slice(0, 3900));
    } catch (err) { await ctx.reply(`Gagal: ${String(err).slice(0, 200)}`); }
  });
  // BUKU CALL WALLET (23 Sep 2026, pemilik sesudah Space Ponyin) — hanya membaca tabel migrasi 113:
  //   /samping [hari] → wallet samping caller (beli 1–10 mnt sebelum call, jual ≤30 mnt sesudah, berulang ≥2 call)
  //   /ssw [minRunner] → Super Smart Wallet (beli 2–15 mnt sebelum pump di ≥2 runner, ROI realisasi)
  //   /jamcall [hari] [chain] → hasil call per jam WIB & hari, 5/15 mnt, dan per label token (new pair/lanjutan/holder/fee)
  bot.command("samping", async (ctx) => {
    try { const { laporanSamping } = await import("../belajar/bukuCallWallet.js"); const n = Number(String(ctx.match ?? "").trim()) || 30; await ctx.reply(laporanSamping(n).slice(0, 3900)); }
    catch (err) { await ctx.reply(`Gagal: ${String(err).slice(0, 200)}`); }
  });
  bot.command("ssw", async (ctx) => {
    try { const { laporanSsw } = await import("../belajar/bukuCallWallet.js"); const n = Number(String(ctx.match ?? "").trim()) || 2; await ctx.reply(laporanSsw(n).slice(0, 3900)); }
    catch (err) { await ctx.reply(`Gagal: ${String(err).slice(0, 200)}`); }
  });
  // /kawanan → hasil uji gaya masuk pada sinyal kawanan dompet bagus (paper)
  bot.command("kawanan", async (ctx) => {
    try { const { ringkasKawanan } = await import("../belajar/kawananDompet.js"); await ctx.reply(ringkasKawanan().slice(0, 3900)); }
    catch (err) { await ctx.reply(`Gagal: ${String(err).slice(0, 200)}`); }
  });
  // /ujikertas → hasil uji kertas grup early (AWSnum, WhatsApp): semua CA vs lolos filter early
  bot.command("ujikertas", async (ctx) => {
    try { const { ringkasUjiKertas } = await import("../belajar/ujiKertas.js"); const { ringkasDipKertas } = await import("../belajar/dipKonfluensi.js"); const { ringkasNoidKertas } = await import("../belajar/noidKertas.js"); const { ringkasRisetNp } = await import("../belajar/risetNp.js"); const { ringkasTanggaKol } = await import("../belajar/tanggaKol.js"); const { ringkasKatalis } = await import("../belajar/katalis.js"); const { ringkasNadir } = await import("../belajar/nadir.js"); const { ringkasPraPump } = await import("../belajar/bukuPraPump.js");
      // tiap bagian dikirim sendiri, dipecah per baris ≤ 3900 karakter (potong di tengah tag HTML = pesan ditolak)
      for (const bagian of [ringkasUjiKertas(), ringkasDipKertas(), ringkasNoidKertas(), ringkasRisetNp(), ringkasTanggaKol(), ringkasKatalis(), ringkasNadir(), ringkasPraPump()]) {
        const potong: string[] = []; let cur = "";
        for (const l of bagian.split("\n")) { const calon = cur ? `${cur}\n${l}` : l; if (calon.length > 3900) { if (cur.trim()) potong.push(cur); cur = l.slice(0, 3900); } else cur = calon; }
        if (cur.trim()) potong.push(cur);
        for (const t of potong) await ctx.reply(t, { parse_mode: "HTML" }).catch(() => ctx.reply(t.replace(/<\/?b>/g, "")));
      } }
    catch (err) { await ctx.reply(`Gagal: ${String(err).slice(0, 200)}`); }
  });
  // /conviction → kartu conviction 24 jam + hitungan token yang ditolak saringan hari ini (per alasan)
  bot.command("conviction", async (ctx) => {
    try { const { ringkasConviction } = await import("../belajar/conviction.js"); await ctx.reply(ringkasConviction()); }
    catch (err) { await ctx.reply(`Gagal: ${String(err).slice(0, 200)}`); }
  });
  // /rapor <handle> → rapor KOL (label bagus/sampah/cepat jual + angka); tanpa argumen → ringkasan per label
  bot.command("rapor", async (ctx) => {
    try {
      const { bacaRaporKol } = await import("../belajar/kolRapor.js");
      const r = bacaRaporKol(); const h = String(ctx.match ?? "").trim().replace(/^@/, "").toLowerCase();
      if (h) { const x = r[h]; await ctx.reply(x ? `${h}: ${x.teks}\nn token ${x.n}, dinilai ${x.nDinilai}, median pengikut ${x.medPengikut?.toFixed(2) ?? "?"}×, median pegang ${x.medPegangMnt?.toFixed(0) ?? "?"} mnt (jual terukur ${x.nJualTerukur})` : `Belum ada rapor untuk ${h}.`); return; }
      const grup: Record<string, string[]> = {}; for (const [k, x] of Object.entries(r)) (grup[x.label] ??= []).push(k);
      await ctx.reply(["bagus", "cepatJual", "sampah"].map((l) => `${l} (${grup[l]?.length ?? 0}): ${(grup[l] ?? []).slice(0, 40).join(", ")}`).join("\n\n").slice(0, 3900));
    } catch (err) { await ctx.reply(`Gagal: ${String(err).slice(0, 200)}`); }
  });
  bot.command("jamcall", async (ctx) => {
    try {
      const { laporanJamDanLabel } = await import("../belajar/bukuCallWallet.js");
      let hari = 14, chain: string | undefined;
      for (const b of String(ctx.match ?? "").trim().split(/\s+/).filter(Boolean)) { if (/^\d+$/.test(b)) hari = Number(b); else chain = b.toLowerCase(); }
      await ctx.reply(laporanJamDanLabel(hari, chain).slice(0, 3900));
    } catch (err) { await ctx.reply(`Gagal: ${String(err).slice(0, 200)}`); }
  });
  // KLAN ELIT (17 Sep 2026, perintah pemilik): /klan → profil klan, konfluensi 24 jam, token yang masih dipegang
  //   ≥2 anggota (CA penuh), posisi paper KE, side wallet terdeteksi.
  //   /klan tambah <handle> | hapus <handle> → daftar handle tambahan (kv klanelit_handles_tambahan)
  bot.command("klan", async (ctx) => {
    const arg = (ctx.match ?? "").toString().trim();
    try {
      const { ringkasKlanElit } = await import("../belajar/klanElit.js");
      const m = arg.match(/^(tambah|hapus)\s+@?([A-Za-z0-9_]+)/i);
      if (m) {
        const h = m[2]!.toLowerCase();
        const daftar = kvGetJson<string[]>("klanelit_handles_tambahan", []);
        kvSetJson("klanelit_handles_tambahan", m[1]!.toLowerCase() === "tambah" ? [...new Set([...daftar, h])] : daftar.filter((x) => x !== h));
      }
      await ctx.reply(ringkasKlanElit().slice(0, 3900));
    } catch (err) { await ctx.reply(`Gagal: ${String(err).slice(0, 200)}`); }
  });
  // WALLET PROFIT (17 Sep 2026, perintah pemilik "cari yang memang profit trade-nya, tidak harus mereka"):
  //   /walletprofit → papan tersimpan terakhir per chain (alamat PENUH + handle bila ada), stabilitas rank
  //   D→D+1, ledger seluruh kesempatan (termasuk no-fill) dan hitungan token unik menuju vonis 24 Sep.
  //   Perintah ini TIDAK menghitung ulang papan — kohort hari ini sengaja dibekukan dari papan kemarin.
  bot.command("walletprofit", async (ctx) => {
    try { const { ringkasWalletProfit } = await import("../belajar/walletProfit.js"); await ctx.reply(ringkasWalletProfit().slice(0, 3900)); }
    catch (err) { await ctx.reply(`Gagal: ${String(err).slice(0, 200)}`); }
  });
  // TESIS → SUPPORT (varian TS, 17 Sep 2026, alur pemilik: "proyek bagus, tunggu harga jatuh ke support"):
  //   /ts → watchlist aktif (zona bawah + berikutnya, uji selesai, invalidasi, TP1/TP2, horizon, CA penuh) +
  //   rapor n kandidat per STATE, ledger entry per lengan, net tiap (lengan × kebijakan exit) pada cabang
  //   pusat & stres, dan label diagnostik runner. Tiap lengan = rekening $40 TERPISAH, jangan dijumlahkan.
  // BP ("Badi Plan", 18 Sep 2026): rencana antre, posisi terisi, hasil, dan status saklar live + rem.
  bot.command("bp", async (ctx) => {
    try { const { teksBp } = await import("../belajar/mesinBp.js"); await ctx.reply(teksBp(), { parse_mode: "HTML" }); }
    catch (err) { await ctx.reply(`Gagal: ${String(err).slice(0, 200)}`); }
  });
  bot.command("ts", async (ctx) => {
    try { const { teksTs } = await import("../belajar/ts.js"); await ctx.reply(teksTs().slice(0, 3900), { parse_mode: "HTML" }); }
    catch (err) { await ctx.reply(`Gagal: ${String(err).slice(0, 200)}`); }
  });
  // VARIAN BD (18 Sep 2026) — alur MEMEBADI apa adanya: /bd → n kandidat per STATE, vonis gerbang fast
  //   (LOLOS/UNKNOWN/REJECT), sumber kandidat, entry terisi, dan vonis backtest. Paper saja.
  bot.command("bd", async (ctx) => {
    try { const { teksBd } = await import("../belajar/bd.js"); await ctx.reply(teksBd().slice(0, 3900)); }
    catch (err) { await ctx.reply(`Gagal: ${String(err).slice(0, 200)}`); }
  });
  // PENULIS RENCANA (19 Sep 2026): /rencana → 5 rencana terakhir + rekap hasil per skenario;
  //   /rencana <CA> → bot menulis trading plan (level + fib, satuan market cap) untuk token itu saat itu juga.
  //   Paper & kartu saja — modul ini tidak pernah membuka posisi.
  // PIPA TERPADU Fase 1 (19 Sep 2026): /pipa ringkasan corong hari ini · /pipa <CA> jejak satu token ·
  // /entry <CA> [harga] [chain] & /keluar <CA> [harga] = CATATAN keputusan manual pemilik (tidak ada order).
  bot.command("pipa", async (ctx) => {
    const arg = String(ctx.match ?? "").trim();
    try {
      const m = await import("../pipa/perintah.js");
      await ctx.reply((arg.length >= 32 ? m.teksPipaCa(arg) : m.teksPipa()).slice(0, 3900), { parse_mode: "Markdown" }).catch(async () => { await ctx.reply((arg.length >= 32 ? m.teksPipaCa(arg) : m.teksPipa()).slice(0, 3900)); });
    } catch (err) { await ctx.reply(`Gagal: ${String(err).slice(0, 200)}`); }
  });
  // /banding — 10 banding MEMEBADI vs pipa terakhir + rekap (vonis berbeda, siapa benar 24 j, cek mereka yang tidak kita punya)
  bot.command("banding", async (ctx) => {
    try { const m = await import("../pipa/bandingBadi.js"); const t = m.teksBanding().slice(0, 3900); await ctx.reply(t, { parse_mode: "Markdown" }).catch(async () => { await ctx.reply(t); }); }
    catch (err) { await ctx.reply(`Gagal: ${String(err).slice(0, 200)}`); }
  });
  bot.command("rd", async (ctx) => {
    try { const m = await import("../pipa/perintah.js"); await ctx.reply(m.teksRd().slice(0, 3900)); }
    catch (err) { await ctx.reply(`Gagal: ${String(err).slice(0, 200)}`); }
  });
  bot.command("rs", async (ctx) => {
    try { const m = await import("../pipa/perintah.js"); await ctx.reply(m.teksRs().slice(0, 3900)); }
    catch (err) { await ctx.reply(`Gagal: ${String(err).slice(0, 200)}`); }
  });
  bot.command("entry", async (ctx) => {
    try { const m = await import("../pipa/perintah.js"); await ctx.reply(m.entryManual(String(ctx.match ?? "")).pesan); }
    catch (err) { await ctx.reply(`Gagal: ${String(err).slice(0, 200)}`); }
  });
  bot.command("keluar", async (ctx) => {
    try { const m = await import("../pipa/perintah.js"); await ctx.reply(m.keluarManual(String(ctx.match ?? "")).pesan); }
    catch (err) { await ctx.reply(`Gagal: ${String(err).slice(0, 200)}`); }
  });
  bot.command("rencana", async (ctx) => {
    const arg = String(ctx.match ?? "").trim();
    try {
      const m = await import("../belajar/penulisRencana.js");
      if (arg.length >= 32) { await ctx.reply((await m.rencanaSekarang(arg)).slice(0, 3900), { parse_mode: "Markdown" }); return; }
      await ctx.reply(m.teksRencana().slice(0, 3900));
    } catch (err) { await ctx.reply(`Gagal: ${String(err).slice(0, 200)}`); }
  });
  // SHADOW LEDGER OBSERVASI (18 Sep 2026, Astra §3 "shadow observasi"): /observasi [hari] → rapor SELURUH
  //   kandidat SW/AB/MP/TS yang memenuhi definisi beku, termasuk yang TIDAK pernah dikirim sebagai kartu.
  //   Isi: lulus/observasi/ditolak, kandidat unik vs total baris, kehilangan harga/CA/tape/depth,
  //   fill/no-fill/unpriced, net pada horizon beku, BIAYA DIAM (tidak dikirim tetapi naik), dan studi pendamping
  //   TS dengan/tanpa konfirmasi cohort (lengan ANALITIK, bukan lengan aktif baru).
  bot.command("observasi", async (ctx) => {
    const hari = Math.max(1, Math.min(60, Number(String(ctx.match ?? "").trim()) || 14));
    try {
      const { teksObservasi } = await import("../belajar/observasiLedger.js");
      const { studiKohortTs, teksStudiKohort } = await import("../belajar/tsBukti.js");
      const teks = [teksObservasi(undefined, Date.now(), hari), "", ...teksStudiKohort(studiKohortTs(undefined, Date.now(), hari))].join("\n");
      await ctx.reply(teks.slice(0, 3900));
    } catch (err) { await ctx.reply(`Gagal: ${String(err).slice(0, 200)}`); }
  });
  // SCREENING LOG (18 Sep 2026): /log [n] → n keputusan terakhir dari TIGA jalur (pipa gerbang, shadow
  //   observasi, rekening paper) — waktu WIB, CA penuh, sumber/varian, verdict LULUS/OBSERVASI/TOLAK, skor,
  //   gerbang yang menahan + berapa gerbang tercatat, plus penyebut 24 jam. TANPA harga mentah.
  //   Ini transparansi penyebut: selama ini pemilik hanya melihat KARTU (yang lulus), bukan yang ditolak.
  bot.command("log", async (ctx) => {
    const n = Math.max(1, Math.min(50, Number(String(ctx.match ?? "").trim()) || 20));
    try {
      const { teksScreeningLog } = await import("../belajar/screeningLog.js");
      await ctx.reply(teksScreeningLog(undefined, n).slice(0, 3900), { parse_mode: "HTML" });
    } catch (err) { await ctx.reply(`Gagal: ${String(err).slice(0, 200)}`); }
  });
  // leak.me (12 Sep 2026): /leakme [jam] → pos KOL-follow terbaru, pemetaan CA, hasil 1/6/24 jam
  // wallet hebat (12 Sep 2026): /wallethebat [minBeli] → penilaian on-chain per handle (hit ≥1,8× 24 jam, early), tanda INTI/FWT
  bot.command("wallethebat", async (ctx) => {
    const min = Math.max(1, Math.min(50, Number(String(ctx.match ?? "").trim()) || 5));
    try { const { ringkasWalletHebat } = await import("../belajar/walletHebat.js"); await ctx.reply(ringkasWalletHebat(min).slice(0, 3900)); }
    catch (err) { await ctx.reply(`Gagal: ${String(err).slice(0, 200)}`); }
  });
  // Profit v1: /rug <CA> — skor risiko rug token + kalibrasi 7 hari; /hijau — daftar trader yang boleh memicu beli live
  bot.command("rug", async (ctx) => {
    const ca = String(ctx.match ?? "").trim().split(/\s+/)[0] ?? "";
    if (!/^(0x[0-9a-fA-F]{40}|[1-9A-HJ-NP-Za-km-z]{32,44})$/.test(ca)) { await ctx.reply("Pakai: /rug <alamat token>"); return; }
    try { const { ringkasSkorRug } = await import("../belajar/skorRugToken.js"); await ctx.reply(ringkasSkorRug(ca).slice(0, 3900)); }
    catch (err) { await ctx.reply(`Gagal: ${String(err).slice(0, 200)}`); }
  });
  bot.command("hijau", async (ctx) => {
    try { const { ringkasDaftarHijau } = await import("../belajar/daftarHijau.js"); await ctx.reply(ringkasDaftarHijau().slice(0, 3900)); }
    catch (err) { await ctx.reply(`Gagal: ${String(err).slice(0, 200)}`); }
  });
  // Profit v1 A7: /pm [jam] — laporan project manager (live per chain, gerbang & bayangan, paper pembanding, skor rug, daftar trader)
  // Papan edge trader (uji ulang tiap trader dengan fee nyata & pecah-waktu): /edge [solana|robinhood]
  bot.command("edge", async (ctx) => {
    const chain = String(ctx.match ?? "").trim().toLowerCase();
    try {
      const { teksPapanEdge } = await import("../belajar/edgeTrader.js");
      const chains = chain ? [chain] : getConfig().pt.chains;
      for (const c of chains) await ctx.reply(teksPapanEdge(c));
    } catch (err) { await ctx.reply(`Gagal: ${String(err).slice(0, 200)}`); }
  });
  // DOMPET PEMENANG PEGANG LAMA (26 Sep 2026): /pemenang [solana|robinhood] → 15 dompet "pegang lama berulang" (HANYA DATA).
  bot.command("pemenang", async (ctx) => {
    const arg = String(ctx.match ?? "").trim().toLowerCase();
    try {
      const { teksPemenang, CHAIN_PEMENANG } = await import("../belajar/pemenangLama.js");
      const chains = (CHAIN_PEMENANG as readonly string[]).includes(arg) ? [arg] : [...CHAIN_PEMENANG];
      for (const c of chains) await ctx.reply(teksPemenang(c).slice(0, 3900), { link_preview_options: { is_disabled: true } });
    } catch (err) { await ctx.reply(`Gagal: ${String(err).slice(0, 200)}`); }
  });
  // SEMESTA 30 (17 Sep 2026): /semesta → 30 token yang sedang diperhatikan pasar; /semesta hasil [hari] → rapor ukur
  bot.command("semesta", async (ctx) => {
    const arg = String(ctx.match ?? "").trim();
    try {
      const { ringkasSemesta } = await import("../belajar/semesta30.js");
      const teks = ringkasSemesta(arg).slice(0, 3900);
      // Markdown dipakai supaya CA bisa disalin sekali sentuh; nama token sering memuat _ atau * → jatuh ke polos
      try { await ctx.reply(teks, { parse_mode: "Markdown" }); } catch { await ctx.reply(teks); }
    } catch (err) { await ctx.reply(`Gagal: ${String(err).slice(0, 200)}`); }
  });
  // ARC (17 Sep 2026, sesudah audit-arc-30): /arc peluncur → siapa yang meluncurkan pool Arc & berapa yang rug.
  // Pengamatan saja — tidak ada kartu otomatis dan tidak ada varian paper di belakangnya.
  bot.command("arc", async (ctx) => {
    const arg = String(ctx.match ?? "").trim().toLowerCase();
    if (!arg.startsWith("peluncur")) { await ctx.reply("Pakai: /arc peluncur [jumlah]"); return; }
    const n = Number(arg.split(/\s+/)[1]) || 10;
    try {
      const { teksPeluncur } = await import("../belajar/arcPeluncur.js");
      await ctx.reply(teksPeluncur(n).slice(0, 3900));
    } catch (err) { await ctx.reply(`Gagal: ${String(err).slice(0, 200)}`); }
  });
  // LEDGER TESIS (17 Sep 2026): /tesis [n] → 10 tesis terbaru (CA penuh, mcap saat tesis, sumber);
  // /tesis hasil [hari] → uji tesis pemilik (puncak 6/24/72 jam per jenis narasi & kepercayaan vs baseline).
  bot.command("tesis", async (ctx) => {
    const arg = String(ctx.match ?? "").trim();
    try {
      const m = arg.match(/^hasil\s*(\d+)?/i);
      if (m) {
        const { teksRaporTesis } = await import("../belajar/tesisLedger.js");
        await ctx.reply(teksRaporTesis(Math.max(1, Math.min(30, Number(m[1]) || 7))).slice(0, 3900));
        return;
      }
      const { ringkasTesis } = await import("../belajar/tesisLedger.js");
      const teks = ringkasTesis(Number(arg) || 10).slice(0, 3900);
      try { await ctx.reply(teks, { parse_mode: "HTML" }); } catch { await ctx.reply(teks.replace(/<[^>]+>/g, "")); }
    } catch (err) { await ctx.reply(`Gagal: ${String(err).slice(0, 200)}`); }
  });
  bot.command("pm", async (ctx) => {
    const jam = Math.max(1, Math.min(168, Number(String(ctx.match ?? "").trim()) || 24));
    // Laporan dipotong jadi beberapa pesan (batas Telegram) supaya blok rekening paper $40 di ujung tidak hilang.
    try { const { bagianLaporanPm } = await import("../belajar/laporanPm.js"); for (const b of bagianLaporanPm(jam)) await ctx.reply(b); }
    catch (err) { await ctx.reply(`Gagal: ${String(err).slice(0, 200)}`); }
  });
  // Profit v1 A6: /walletemas — wallet dengan PnL terealisasi terbaik dari tape + hasil paper varian WE
  bot.command("walletemas", async (ctx) => {
    try { const { ringkasWalletEmas } = await import("../belajar/walletEmas.js"); await ctx.reply(ringkasWalletEmas()); }
    catch (err) { await ctx.reply(`Gagal: ${String(err).slice(0, 200)}`); }
  });
  bot.command("leakme", async (ctx) => {
    const jam = Math.max(1, Math.min(168, Number(String(ctx.match ?? "").trim()) || 24));
    try { const { ringkasLeakMe } = await import("../belajar/leakMe.js"); await ctx.reply(ringkasLeakMe(jam).slice(0, 3900)); }
    catch (err) { await ctx.reply(`Gagal: ${String(err).slice(0, 200)}`); }
  });
  bot.command("thesis", async (ctx) => {
    const arg = (ctx.match ?? "").toString().trim().split(/\s+/).filter(Boolean);
    if (!arg[0]) { await ctx.reply("Pakai: /thesis <alamat kontrak> [robinhood|bsc|base|solana]"); return; }
    try {
      const { thesisToken, formatThesisToken } = await import("../belajar/thesisKol.js");
      await ctx.reply(formatThesisToken(thesisToken(arg[0], arg[1])).slice(0, 3900));
    } catch (err) { await ctx.reply(`Gagal membaca thesis: ${String(err).slice(0, 200)}`); }
  });
  bot.command("posisi", async (ctx) => {
    const open = listOpenPositions();
    if (open.length === 0) {
      await ctx.reply("Tidak ada posisi terbuka.");
      return;
    }
    for (const p of open) {
      await ctx.reply(pesanPosisi(p), { parse_mode: "Markdown", reply_markup: keyboardPosisi(p.id) });
    }
  });

  bot.command("sinyal", async (ctx) => {
    const props = listRecentProposals(8);
    if (props.length === 0) {
      await ctx.reply("Belum ada sinyal. Bot masih memantau pasar…");
      return;
    }
    await ctx.reply(["*Sinyal terakhir:*", ...props.map(pesanRingkasanProposal)].join("\n"), {
      parse_mode: "Markdown",
    });
  });

  bot.command("mode_auto", async (ctx) => {
    const c = getConfig();
    c.umum.modeEksekusi = "AUTO";
    saveConfig(c);
    await ctx.reply("⚡ Mode AUTO aktif — sinyal baru langsung dieksekusi tanpa konfirmasi.\n(Ubah kembali dengan /mode_semi)");
  });

  bot.command("mode_semi", async (ctx) => {
    const c = getConfig();
    c.umum.modeEksekusi = "SEMI_AUTO";
    saveConfig(c);
    await ctx.reply("🤝 Mode SEMI-AUTO aktif — bot akan minta persetujuan Anda untuk tiap sinyal.");
  });

  // Mulai dari nol: kas paper kembali ke saldo awal, riwayat dihitung dari sekarang.
  bot.command("reset_paper", async (ctx) => {
    const r = resetPortfolio();
    await ctx.reply((r.ok ? "🧹 Reset paper selesai. " : "⚠️ Reset dibatalkan. ") + r.pesan);
  });

  bot.command("jeda", async (ctx) => {
    setPaused(true);
    await ctx.reply("⏸ Screening dijeda. Posisi terbuka TETAP dipantau (SL/TP tetap jalan). /lanjut untuk melanjutkan.");
  });

  bot.command("lanjut", async (ctx) => {
    setPaused(false);
    await ctx.reply("▶️ Screening dilanjutkan.");
  });

  bot.command("laporan", (ctx) => ctx.reply(buatLaporan(), { parse_mode: "Markdown" }));

  bot.command("backtest", async (ctx) => {
    if (backtestBerjalan) {
      await ctx.reply("Backtest masih berjalan — tunggu hasilnya dulu ya.");
      return;
    }
    backtestBerjalan = true;
    await ctx.reply("🧪 Backtest dimulai (±1–3 menit, menguji strategi pada candle 3 hari terakhir)…");
    try {
      const { runBacktest, formatReport } = await import("../belajar/backtest.js");
      const report = await runBacktest(10);
      await sendMessage(formatReport(report));
    } catch (err) {
      logger.warn({ err: String(err) }, "backtest gagal");
      await sendMessage("❌ Backtest gagal. Coba lagi beberapa menit lagi (kemungkinan rate limit API).");
    } finally {
      backtestBerjalan = false;
    }
  });

  bot.command("stop_darurat", async (ctx) => {
    const kb = new InlineKeyboard()
      .text("🛑 Batalkan order saja", "stop:orders")
      .row()
      .text("🔥 Batalkan + JUAL SEMUA", "stop:all")
      .row()
      .text("↩️ Tidak jadi", "stop:cancel");
    await ctx.reply("Stop darurat — pilih tindakan:", { reply_markup: kb });
  });

  // Kode sekali pakai untuk memasang chat kedua penerima sinyal (berlaku 10 menit)
  bot.command("kode_sinyal", async (ctx) => {
    const kode = String(Math.floor(100000 + Math.random() * 900000));
    kvSetJson("kode_sinyal", { kode, sampai: Date.now() + 10 * 60_000 });
    const c = getConfig();
    await ctx.reply(
      `Kode pemasangan sinyal: ${kode} (berlaku 10 menit).\n` +
        `Dari akun Telegram yang lain, buka bot ini lalu kirim:\n/pasang_sinyal ${kode}\n` +
        `Yang dikirim ke sana: pembukaan, TP tercapai, dan penutupan posisi paper varian ${c.telegram.varianSinyal.join("/")}.` +
        (c.telegram.chatIdSinyal ? `\nSaat ini terpasang ke chat ${c.telegram.chatIdSinyal}; pemasangan baru menggantikannya.` : ""),
    );
  });

  // Batalkan posisi paper dari statistik (harga glitch dsb): /posisi_batal 825 833 [alasan]
  bot.command("posisi_batal", async (ctx) => {
    const bagian = String(ctx.match ?? "").trim().split(/\s+/);
    const ids = bagian.filter((b) => /^\d+$/.test(b)).map(Number);
    const alasan = bagian.filter((b) => !/^\d+$/.test(b)).join(" ") || "harga tick glitch";
    if (ids.length === 0) {
      await ctx.reply("Pakai: /posisi_batal <id> [id …] [alasan]\nContoh: /posisi_batal 825 833 839 842 harga glitch");
      return;
    }
    const { batalkanPosisi } = await import("../db/repos.js");
    const hasil = ids.map((id) => `#${id} ${batalkanPosisi(id, alasan) ? "dibatalkan" : "tidak ditemukan"}`);
    await ctx.reply(hasil.join("\n") + "\nPosisi CANCELLED tidak ikut dihitung di /hasil.");
  });

  // Uji pembanding FW vs alert copyfomo: /fw_banding [jam]
  bot.command("fw_banding", async (ctx) => {
    const jam = Number((ctx.message?.text ?? "").split(/\s+/)[1] ?? 24) || 24;
    const { laporanBandingFw } = await import("../belajar/bandingFw.js");
    await ctx.reply(laporanBandingFw(jam).slice(0, 3900));
  });

  // Wallet trader Fomo yang ditemukan + keunggulan waktu FW terhadap alert copyfomo: /fomowallet
  bot.command("fomowallet", async (ctx) => {
    const { listWalletFomo, statistikKeunggulan, statistikVerifikasi } = await import("../db/fomoWallet.js");
    const c = getConfig().fomoWallet;
    const rows = listWalletFomo();
    const st = statistikKeunggulan(24);
    const baris = [`👛 Wallet trader Fomo: ${rows.length} kandidat, ${rows.filter((r) => r.hits >= c.minHits).length} terkonfirmasi (≥${c.minHits} token cocok)`];
    for (const r of rows.slice(0, 25)) {
      const bukti = JSON.parse(r.bukti ?? "[]") as Array<{ verifikasi?: string }>;
      const onchain = bukti.some((b) => b.verifikasi === "onchain");
      baris.push(`${onchain || r.hits >= c.minHits ? "★" : "☆"} ${r.handle} ${r.chain} ${r.wallet.slice(0, 8)}…${r.wallet.slice(-4)} (${r.hits} token${onchain ? ", tx beli terverifikasi" : ""})`);
    }
    const sv = statistikVerifikasi(24);
    if (sv.length) baris.push(`\n🔎 Transfer masuk 24 jam → verifikasi struk: ${sv.map((x) => `${x.verifikasi} ×${x.n}`).join("; ")}`);
    baris.push(`\n⏱ 24 jam: ${st.n} deteksi FW disusul alert copyfomo, rata-rata kita ${st.rataDetik >= 0 ? "mendahului" : "tertinggal"} ${Math.abs(st.rataDetik).toFixed(0)} dtk (median ${Math.abs(st.medianDetik).toFixed(0)} dtk); ${st.nBelumAlert} deteksi belum/tidak disusul alert.`);
    await ctx.reply(baris.join("\n").slice(0, 3900));
  });

  // Papan skor per trader copyfomo: /trader 24
  bot.command("trader", async (ctx) => {
    const jam = Math.max(1, Math.min(168, Number(String(ctx.match ?? "").trim()) || 24));
    const { ringkasTrader } = await import("../dagang/ringkasUji.js");
    await ctx.reply(ringkasTrader(jam));
  });

  // Rekam jejak caller grup alpha (pembaca alpha, 10 Sep 2026): /caller [min CA ternilai, default 3]
  bot.command("caller", async (ctx) => {
    const min = Math.max(1, Math.min(50, Number(String(ctx.match ?? "").trim()) || 3));
    const { laporanCaller } = await import("../belajar/pembacaAlpha.js");
    await ctx.reply(laporanCaller(min));
  });

  // Narasi/tema yang beredar di grup alpha: /narasi [jam, default 6]
  bot.command("narasi", async (ctx) => {
    const jam = Math.max(1, Math.min(168, Number(String(ctx.match ?? "").trim()) || 6));
    const { laporanNarasi } = await import("../belajar/pembacaAlpha.js");
    await ctx.reply(laporanNarasi(jam));
  });

  // WALLET GABUNGAN (3 Okt 2026, boss: "kol ini sama aja fungsinya dengan wallet ... intinya wallet"):
  //   /wallet [bagus|kol|semua] [chain]  — kandidat (pilihan ∪ roster Fomo ∪ KOL dipercaya) dengan vonis NILAI-POSISI-1 PER CHAIN (bagus =
  //                                        untung beli sendiri, atau pilihan boss) + beli terakhir + beli 24 jam.
  //   /wallet <chain>                     — sama dengan /wallet bagus <chain> (kebiasaan lama: argumen pertama = chain).
  //   /wallet smart <chain>               — perilaku LAMA (wallet_watch walletSmart).
  bot.command("wallet", async (ctx) => {
    const arg = String(ctx.match ?? "").trim().toLowerCase().split(/\s+/).filter(Boolean);
    const CHAIN = ["solana", "bsc", "base", "robinhood", "arc"];
    if (arg[0] === "smart") {
      const chain = arg[1] || "bsc";
      if (!["solana", "bsc", "base", "robinhood"].includes(chain)) { await ctx.reply("Pakai: /wallet smart <bsc|robinhood|solana|base>"); return; }
      const { daftarWalletSmart } = await import("../belajar/walletSmart.js");
      await ctx.reply(daftarWalletSmart(chain));
      return;
    }
    let filter: "bagus" | "kol" | "semua" = "bagus";
    let chain = "semua", adaFilter = false;
    for (const a of arg) {
      if (!adaFilter && (a === "bagus" || a === "kol" || a === "semua")) { filter = a; adaFilter = true; }
      else if (a === "semua" || CHAIN.includes(a)) chain = a; // "/wallet kol semua" = filter kol, semua chain
      else { await ctx.reply("Pakai: /wallet [bagus|kol|semua] [solana|bsc|robinhood|base]\nPerilaku lama: /wallet smart <chain>"); return; }
    }
    try {
      const { kumpulkanWalletGabungAsync, teksWalletGabung } = await import("../belajar/walletBagus.js");
      for (const bagian of pecahTeksTelegram(teksWalletGabung(await kumpulkanWalletGabungAsync({ filter, chain })))) await ctx.reply(bagian, { link_preview_options: { is_disabled: true } });
    } catch (err) { await ctx.reply(`Gagal membaca wallet: ${String(err).slice(0, 200)}`); }
  });

  // Ringkasan hasil per varian per chain: /hasil bsc 12  (user 4 Sep 2026: "bsc pastikan dicek")
  bot.command("hasil", async (ctx) => {
    const [chainArg, jamArg] = String(ctx.match ?? "").trim().split(/\s+/);
    const chain = chainArg && chainArg !== "semua" ? chainArg.toLowerCase() : null;
    if (chain && !["solana", "bsc", "base", "robinhood"].includes(chain)) {
      await ctx.reply("Pakai: /hasil <bsc|robinhood|solana|base|semua> [jam]\nContoh: /hasil bsc 12");
      return;
    }
    const jam = Math.max(1, Math.min(168, Number(jamArg ?? 12) || 12));
    const { ringkasHasil } = await import("../dagang/ringkasUji.js");
    await ctx.reply(ringkasHasil(chain, jam));
  });

  // Tutup semua posisi uji paper lama selain varian yang dicerminkan live (F3/W3)
  bot.command("uji_tutup", async (ctx) => {
    const kecuali = semuaVarianLive();
    const kb = new InlineKeyboard().text("✅ Ya, tutup semua uji lama", "uji:tutup").text("↩️ Batal", "live:batal");
    await ctx.reply(`Tutup SEMUA posisi uji paper yang masih terbuka, kecuali varian ${kecuali.join("/")} dan posisi proposal utama? (paper saja, di harga sekarang)`, { reply_markup: kb });
  });

  // ---- DAGANG LIVE via GMGN (uang sungguhan, kecil) — hanya pemilik, hanya lewat perintah ini ----
  bot.command("live", (ctx) => ctx.reply(statusLiveTeks()));

  // ---- UJI $20 PEMILIK (25 Sep 2026: "pakai conviction dan support", Solana) — saklar live varian TJ, HANYA ditekan pemilik ----
  // /kenapa <CA> (26 Sep, pemilik: "CA ini di Badi ada kok ga dikirim?") — keputusan EARLY terakhir untuk CA itu: dicek atau tidak, pemicu, alasan tolak/bendera.
  bot.command("kenapa", async (ctx) => {
    const ca = String(ctx.match ?? "").trim().split(/\s+/)[0] ?? "";
    if (!ca) { await ctx.reply("Pakai: /kenapa <CA>"); return; }
    const w = (t: number) => new Date(t + 7 * 3_600_000).toISOString().slice(5, 16).replace("T", " ");
    const baris: string[] = [];
    for (const ch of ["solana", "robinhood", "bsc", "base"]) {
      const j = kvGetJson<{ pada: number; hasil: string; pemicu: string; alasan: string[]; bendera?: string[]; nBendera?: number } | null>(`early_alasan_${ch}|${ca}`, null);
      if (!j) continue;
      const hasil = j.hasil === "kartu" ? "✅ kartu EARLY dikirim" : j.hasil === "tua" ? "⏳ tidak dicek: token terlalu tua" : "❌ ditolak saringan early";
      baris.push(`${ch.toUpperCase()} · ${w(j.pada)} WIB · ${hasil}`, `pemicu: ${j.pemicu}`);
      if (j.alasan?.length) baris.push(`alasan: ${j.alasan.join("; ")}`);
      if (j.bendera?.length) baris.push(`bendera (${j.nBendera ?? j.bendera.length}): ${j.bendera.join(" · ")}`);
    }
    if (!baris.length) baris.push("Early belum pernah memeriksa CA ini: tidak ada pemicu (beli KOL/call grup ≤ 10 mnt, atau pilihan Badidoyo: CA grade A / First Call / 👍).");
    await ctx.reply(baris.join("\n"));
  });

  bot.command("uji20", async (ctx) => {
    // /uji20            → status + tombol nyalakan
    // /uji20 on         → tombol nyalakan
    // /uji20 <CA> [chain] → token PILIHAN PEMILIK: zona support 1H → tangga beli + kartu RENCANA (bot mengambil posisi di support)
    const arg = String(ctx.match ?? "").trim();
    const [ca, chainPilihan] = arg.split(/\s+/);
    if (ca && ca.toLowerCase() !== "on") {
      const { buatTanggaPemilik } = await import("../belajar/tanggaPemilik.js");
      await ctx.reply("Menghitung zona support…");
      const h = await buatTanggaPemilik({ ca, chainPilihan, catatan: `pilihan pemilik via /uji20 ${new Date().toISOString().slice(0, 16)}` });
      await ctx.reply(h.ok ? `✅ Tangga dibuat: ${h.pesan}. Kartu RENCANA menyusul; bot membeli saat harga menyentuh support${getConfig().tanggaLive.aktif ? "" : " (SETELAH uji dinyalakan: /uji20 on)"}.` : `❌ ${h.pesan}`);
      return;
    }
    const kb = new InlineKeyboard().text("✅ Nyalakan uji ($15/token, maks 2)", "uji20:on").text("↩️ Batal", "live:batal");
    await ctx.reply(await teksUji20(), { reply_markup: getConfig().tanggaLive.aktif ? undefined : kb });
  });
  bot.command("uji20_off", async (ctx) => {
    const c = getConfig();
    c.tanggaLive.aktif = false;
    c.tanggaLive.dariConvictionChains = [];
    c.hanyaData.varianIzin = c.hanyaData.varianIzin.filter((v) => v !== "TJ");
    saveConfig(c);
    hentikanLive("perintah /uji20_off");
    await ctx.reply("🔴 Uji $20 dimatikan: tidak ada beli baru. Posisi TJ yang masih terbuka tetap dijual di zona resistance (bag inti ditahan). Status: /uji20");
  });
  // ---- BDY (26 Sep 2026): ikuti pilihan Badidoyo (MEMEBADI) — paper selalu jalan; saklar live HANYA ditekan pemilik ----
  bot.command("bdy", async (ctx) => {
    // /bdy      → ringkasan semua posisi paper & live + total PnL
    // /bdy on   → tombol nyalakan live (uang nyata) — hanya pemilik
    // /bdy off  → matikan live (posisi yang terbuka tetap dijaga exit-nya)
    const arg = String(ctx.match ?? "").trim().toLowerCase();
    const { teksBdy } = await import("../dagang/bdy.js");
    if (arg === "on") {
      if (ctx.chat?.id !== chatId || (ctx.from && ctx.from.id !== chatId)) return; // uang nyata: hanya chat & akun pemilik
      const c = getConfig();
      const kb = new InlineKeyboard().text(`✅ Nyalakan live BDY ($${c.bdy.modalUsd}/pilihan, maks ${c.bdy.maksTerbuka})`, "bdy:on").text("↩️ Batal", "live:batal");
      await ctx.reply(`Nyalakan LIVE BDY (uang nyata, Solana GMGN)? Mode masuk: ${c.bdy.modeMasuk}${c.bdy.modeMasuk === "duaLangkah" ? ` (Entry 1 $${(c.bdy.modalUsd / 3).toFixed(2)} + Entry 2 bila konfirmasi)` : ""}. Keluar: 50 % di 2×, sisa SL impas, END OF RUN = habis, tanpa SL lain.

${teksBdy(10)}`, { reply_markup: c.bdy.liveAktif ? undefined : kb });
      return;
    }
    if (arg === "off") {
      if (ctx.chat?.id !== chatId || (ctx.from && ctx.from.id !== chatId)) return;
      await ctx.reply(matikanBdy());
      return;
    }
    await ctx.reply(teksBdy());
  });
  // ---- CHAT RINGKAS: /kartu (jumlah yang disaring), /kartu semua, /kartu ringkas ----
  bot.command("kartu", async (ctx) => {
    const arg = String(ctx.match ?? "").trim().toLowerCase();
    if (arg === "semua") { kvSet("chat_ringkas", "0"); await ctx.reply("Chat utama kembali menerima SEMUA kartu. Ringkas lagi: /kartu ringkas"); return; }
    if (arg === "ringkas") { kvSet("chat_ringkas", "1"); await ctx.reply("Chat utama RINGKAS: hanya transaksi live, laporan profit, dan balasan perintah. Semua kartu: /kartu semua"); return; }
    const top = [...disaring.entries()].sort((a, b) => b[1] - a[1]).slice(0, 15);
    const total = [...disaring.values()].reduce((a, b) => a + b, 0);
    await ctx.reply([
      `🧹 Chat utama: ${chatRingkas() ? "RINGKAS (hanya transaksi live, laporan profit, balasan perintah)" : "SEMUA kartu"}`,
      `Disaring sejak ${new Date(disaringSejak).toLocaleString("id-ID", { timeZone: "Asia/Jakarta" })}: ${total} pesan`,
      ...top.map(([j, n]) => `• ${n}× ${j}`),
      `Ubah: /kartu semua · /kartu ringkas`,
    ].join("\n"));
  });
  bot.command("live_on", async (ctx) => {
    const s = siapTrade();
    if (!s.siap) {
      await ctx.reply("Belum siap:\n• " + s.alasan.join("\n• "));
      return;
    }
    const t = getConfig().gmgnTrade;
    const kb = new InlineKeyboard().text("✅ Ya, aktifkan LIVE", "live:on").text("↩️ Batal", "live:batal");
    await ctx.reply(
      `Aktifkan dagang LIVE (uang sungguhan)?\nVarian: ${t.chains.map((c) => `${c}=${varianLiveUntuk(c).join("/")}`).join(", ")}\n` +
        `${t.chains.map((c) => `${c} $${modalUntuk(c)}`).join(", ")}/posisi, maks ${t.maksPosisiLive} posisi, ${t.maksBeliPerJam} beli/jam, rugi harian ≤ $${t.maksRugiHarianUsd}\n` +
        (t.konfirmasi ? "Setiap beli minta konfirmasi tombol (3 menit)." : "Beli otomatis mengikuti paper, tanpa konfirmasi."),
      { reply_markup: kb },
    );
  });
  bot.command("live_off", async (ctx) => {
    hentikanLive("perintah /live_off");
    await ctx.reply("🔴 Dagang LIVE dimatikan. Posisi live yang masih ada tetap dijual mengikuti paper (TP/SL/thesis).");
  });
  bot.command("live_konfirmasi", async (ctx) => {
    const c = getConfig();
    c.gmgnTrade.konfirmasi = !c.gmgnTrade.konfirmasi;
    saveConfig(c);
    await ctx.reply(c.gmgnTrade.konfirmasi ? "Setiap beli live kini MINTA konfirmasi tombol (3 menit)." : "Beli live kini OTOMATIS tanpa konfirmasi.");
  });
  bot.command("live_jual_semua", async (ctx) => {
    const kb = new InlineKeyboard().text("🔥 Ya, jual semua LIVE", "live:jualsemua").text("↩️ Batal", "live:batal");
    await ctx.reply("Jual SEMUA posisi live sekarang (market, slippage longgar)?", { reply_markup: kb });
  });
  bot.command("live_cek", async (ctx) => {
    const arg = String(ctx.match ?? "").trim();
    await ctx.reply("Memeriksa kesiapan live…");
    await ctx.reply(await cekLive(arg || null));
  });
  bot.command("live_tes", async (ctx) => {
    const [chainArg, ca, usdArg] = String(ctx.match ?? "").trim().split(/\s+/);
    const chain = chainArg as Chain;
    const usd = Number(usdArg);
    if (!["solana", "bsc", "base", "robinhood"].includes(chain) || !ca || !Number.isFinite(usd) || usd <= 0) {
      await ctx.reply("Pakai: /live_tes <solana|bsc|base|robinhood> <CA> <usd>\nContoh: /live_tes robinhood 0xabc… 3");
      return;
    }
    kvSetJson("live_tes", { chain, ca, usd, sampai: Date.now() + 5 * 60_000 });
    const kb = new InlineKeyboard().text(`💸 Ya, beli $${usd}`, "live:tes").text("↩️ Batal", "live:batal");
    await ctx.reply(`Uji beli LIVE $${usd} token ${ca} di ${chain} — uang sungguhan. Lanjut?`, { reply_markup: kb });
  });
  bot.command("live_jual", async (ctx) => {
    const [kunci, persenArg] = String(ctx.match ?? "").trim().split(/\s+/);
    const persen = Number(persenArg ?? 100);
    if (!kunci || !Number.isFinite(persen) || persen <= 0 || persen > 100) {
      await ctx.reply("Pakai: /live_jual <id live | id paper | CA> <persen>\nContoh: /live_jual 3 100");
      return;
    }
    await ctx.reply(await jualLiveManual(kunci, persen));
  });
  // /stop_gmgn (10 Sep 2026): order stop mandiri GMGN (LimitOrder) yang dipasang bot sesudah TP1/TP2 —
  // tanpa argumen = daftar (kv bot + GET strategy/orders per chain live, jarak 6 dtk); "batal <order_id> [chain]"
  // = POST strategy/cancel dengan order_type:"limit_order" lalu kv live_sl_dasar* ditandai batal_manual.
  // Hanya pemilik: gerbang bot.use di atas sudah menolak chat lain, ditegaskan lagi karena ini uang sungguhan.
  bot.command("stop_gmgn", async (ctx) => {
    if (ctx.chat?.id !== chatId || (ctx.from && ctx.from.id !== chatId)) return;
    const [sub, orderId, chainArg] = String(ctx.match ?? "").trim().split(/\s+/);
    if (!sub) {
      await ctx.reply("Membaca order stop GMGN (≈6 dtk per chain)…");
      await ctx.reply(await teksDaftarStopGmgn(), { parse_mode: "Markdown" });
      return;
    }
    if (sub.toLowerCase() !== "batal" || !orderId) {
      await ctx.reply("Pakai: /stop_gmgn — daftar order stop\n/stop_gmgn batal <order_id> [bsc|robinhood|base] — batalkan satu order");
      return;
    }
    await ctx.reply(await batalStopGmgn(orderId, chainArg ?? null), { parse_mode: "Markdown" });
  });

  // CALL SMART MONEY: teruskan (forward) alert copyfomo/Fomo/Cielo ke bot ini.
  // Bot tidak bisa membaca pesan bot lain, tapi bisa membaca yang Anda teruskan.
  // CA di dalamnya langsung masuk antrean penilaian penuh (prioritas tertinggi)
  // dengan bendera CALL_SMART_MONEY — tetap harus lolos semua gerbang.
  bot.on(["message:text", "channel_post:text"], async (ctx) => {
    const teks = ctx.msg?.text ?? "";
    if (teks.startsWith("/")) return;
    const calon = [
      ...(teks.match(/0x[a-fA-F0-9]{40}/g) ?? []),
      ...(teks.match(/[1-9A-HJ-NP-Za-km-z]{32,44}/g) ?? []).filter((x) => !x.startsWith("0x")),
    ];
    if (calon.length === 0) return;
    const { catatCallSmartMoney } = await import("../belajar/callSmartMoney.js");
    const hasil = await catatCallSmartMoney(calon, teks);
    if (hasil.length === 0) {
      await ctx.reply("Tidak menemukan token untuk CA di pesan itu (belum ada pair di DexScreener?).");
      return;
    }
    await ctx.reply(
      hasil
        .map((h) => `✅ ${h.symbol ?? "?"} (${h.chain}) dicatat sebagai CALL SMART MONEY${h.oleh ? " oleh " + h.oleh : ""} — masuk antrean penilaian penuh sekarang.`)
        .join(" | "),
    );
  });

  bot.on("callback_query:data", async (ctx) => {
    const data = ctx.callbackQuery.data;
    // Jawab tombolnya DULU (Telegram menganggap query basi setelah beberapa detik;
    // 2 Sep 21:37 tombol "Setuju" ASMR dieksekusi tapi jawabannya ditolak "query is
    // too old" → tombol di HP terlihat berputar/gagal padahal posisi sudah dibuka).
    await ctx.answerCallbackQuery().catch(() => {});
    try {
      await handleCallback(data, ctx.callbackQuery.message?.message_id ?? null);
    } catch (err) {
      logger.warn({ err: String(err), data }, "callback gagal");
      await ctx.reply("Gagal memproses tombol tadi. Coba lagi.").catch(() => {});
    }
  });

  bot.catch((err) => {
    if (err.error instanceof GrammyError && err.error.error_code === 429) {
      logger.warn("Telegram rate limit — pesan berikutnya tertunda.");
    } else {
      logger.warn({ err: String(err.error) }, "Error bot Telegram");
    }
  });

  // Notifikasi umum dari engine → kirim ke chat (mode ringkas: hanya notifyPenting yang lolos, lihat CHAT RINGKAS)
  onNotify(async (pesan, opsi) => {
    if (opsi?.penting) await kirimPenting(() => sendMessage(pesan));
    else await sendMessage(pesan);
  });
  // Kartu sinyal varian terpilih → chat kedua (bila terpasang); tetap dikirim ke chat utama juga
  onNotifySinyal(async (pesan) => {
    const tujuan = getConfig().telegram.chatIdSinyal;
    if (tujuan) await sendMessageKe(tujuan, pesan, true); // Markdown: `alamat` bisa disalin sekali ketuk
  });
  // Semua pesan chain arc → grup ARC; bila grup belum dipasang, jatuh ke chat utama agar tidak hilang
  // Markdown aktif supaya `alamat` bisa disalin sekali ketuk di Telegram (user 16 Sep 2026: "CA harus bisa diklik copy")
  onNotifyArc(async (pesan) => {
    if (!getConfig().telegram.arcAktif) return;
    const tujuan = getConfig().telegram.chatIdArc;
    if (tujuan) { if (await sendMessageKe(tujuan, pesan, true)) return; }
    await sendMessage(pesan);
  });

  // Kartu PIPA → topik grup pipa (message_thread_id); belum dipasang / gagal → chat utama dengan awalan nama topik
  onNotifyPipa(async (topik, pesan) => {
    const m = await import("../pipa/kartu.js");
    if (!m.topikSah(topik)) { await sendMessage(pesan); return; }
    // Kartu Conviction/Top Tier/Early dikirim LEWAT AKUN PEMILIK (Phanes tidak membaca pesan bot); gagal → bot.
    const t = m.tujuanTopik(getConfig().telegram, topik);
    // Kartu UPDATE Conviction tetap lewat BOT (pemilik 24 Sep: supaya Phanes tidak memindai token yang sama berulang kali).
    // Kartu susulan 𝕏 RISET X (26 Sep 2026, belajar/xRiset.ts) juga lewat BOT — token yang sama sudah dipindai Phanes di kartu asalnya.
    const kartuUpdate = pesan.includes("UPDATE CONVICTION") || pesan.includes("RISET X ·");
    if (t && !kartuUpdate && getConfig().telegram.kirimLewatAkun.topik.includes(topik)) {
      const { kirimKartuLewatAkun } = await import("./sesiPengguna.js");
      if (await kirimKartuLewatAkun(topik, t.threadId, pesan).catch(() => false)) return;
    }
    // utama pakai sendMessageKe (bukan sendMessage) — kartu PIPA berformat HTML, sendMessage polos pakai parse_mode Markdown
    // dan menolaknya ("can't parse entities"); sendMessageKe(markdown=true) sudah mendeteksi tag HTML lewat regex.
    await m.kirimKeTopik(topik, pesan, { ke: (chat, teks, thread) => sendMessageKe(chat, teks, true, thread), utama: (teks) => sendMessageKe(chatId, teks, true) });
  });

  // Proposal baru dari pipeline → kirim dengan tombol / auto-aktivasi
  onNewProposal(async (ev) => onProposal(ev));

  // Long polling di background
  void bot.start({
    onStart: () => logger.info("Bot Telegram tersambung (long polling)."),
  });
  return true;
}

async function onProposal(ev: NewProposalEvent): Promise<void> {
  const cfg = getConfig();
  let text = pesanProposal(ev.token, ev.plan, ev.scoreResult, cfg.umum.modeTrading);
  // Blok TESIS (kerangka trenching user): kenapa beli, apa yang membatalkan, ukuran.
  // "BUY karena thesis, bukan karena caller." Diambil dari thesis proposal (penilaian.ts).
  const th = ev.proposal.thesis ?? "";
  const ambil = (kunci: string) => {
    const m = th.match(new RegExp(kunci + ": ([^]*?)(?= MENGAPA:| PEMBATAL:| UKURAN:|$)"));
    return m ? m[1]!.trim() : "";
  };
  const mengapa = ambil("MENGAPA"), pembatal = ambil("PEMBATAL"), ukuran = ambil("UKURAN");
  if (mengapa || pembatal) {
    text +=
      `\n\n🧠 TESIS` +
      (mengapa ? `\nKenapa: ${mengapa}` : "") +
      (pembatal ? `\nBatal bila: ${pembatal}` : "") +
      (ukuran ? `\nUkuran: ${ukuran}` : "");
  }
  if (ev.proposal.status === "AUTO") {
    const pos = activateProposal(ev.proposal);
    await sendMessage(text);
    if (pos) await sendMessage(`⚡ Posisi #${pos.id} langsung dibuka (mode AUTO).`);
    return;
  }
  const kb = new InlineKeyboard()
    .text("✅ Setuju", `prop:ok:${ev.proposal.id}`)
    .text("❌ Tolak", `prop:no:${ev.proposal.id}`)
    .row()
    .text("📊 Detail", `prop:info:${ev.proposal.id}`);
  const msg = await sendMessage(text, kb);
  if (msg) setProposalTelegramMsg(ev.proposal.id, msg);
}

/** Status uji $30 pemilik (varian live TJ) dari config yang BERLAKU. Token DIPILIH PEMILIK (/uji20 <CA>); bot mengambil posisi di
 *  zona SUPPORT (resolusiSr, bawaan 1H) lalu menjual sepotong di RESISTANCE, bag inti ditahan (25 Sep malam). */
async function teksUji20(): Promise<string> {
  const c = getConfig();
  const tl = c.tanggaLive;
  const { saklarTj } = await import("../dagang/liveTj.js");
  const { daftarJobDitolak } = await import("../scheduler.js");
  const pct = (x: number) => `${Math.round(x * 100)} %`;
  const tf = tl.resolusiSr.toUpperCase();
  const siap = siapTrade();
  const hambatan = tl.aktif ? tl.chains.map((ch) => saklarTj(ch)).find(Boolean) ?? null : null;
  const tangga = getDb().prepare("SELECT simbol, chain, ca, status FROM tangga_kol WHERE sumber = 'pemilik' AND status IN ('menunggu','sebagian') AND berlaku_sampai > ? ORDER BY dibuat_pada DESC LIMIT 5").all(Date.now()) as Array<{ simbol: string | null; chain: string; ca: string; status: string }>;
  return [
    `🧪 UJI PEMILIK — token pilihanmu, bot beli di SUPPORT ${tf}, jual sepotong di RESISTANCE ${tf}, bag inti ditahan, tanpa stop loss`,
    `• Pilih token: /uji20 <CA> (Solana atau 0x… Robinhood; EVM lain: /uji20 <CA> bsc). Tanpa zona support = tidak ada tangga.`,
    `• Modal: $${tl.aktif ? tl.modalTjUsd : 15} per token, maks ${tl.aktif ? tl.maksTokenAktif : 2} token; porsi 10/20/70 dari support terdekat ke terdalam.`,
    `• Keluar: jual ${pct(tl.porsiJualResistance)} sisa di tiap zona RESISTANCE ${tf} di atas close & rata-rata beli (hanya bila untung bersih > biaya swap); bag inti ≥ ${pct(tl.bagIntiMin)} dari puncak ditahan; level support yang belum terisi tetap aktif.`,
    tangga.length ? `• Tangga aktif: ${tangga.map((t) => `$${t.simbol ?? "?"} ${t.chain} (${t.status})`).join(", ")}` : `• Tangga aktif: belum ada — kirim /uji20 <CA>.`,
    `• Status: ${tl.aktif ? (hambatan ? `⚠️ saklar menyala tapi tertahan: ${hambatan}` : `🟢 MENYALA · ${tl.chains.join("/")}`) : "🔴 mati"}`,
    daftarJobDitolak().includes("live-tj") ? "⚠️ Job live-tj belum terdaftar di server — perlu restart oleh Claude sebelum bisa menyala." : "",
    siap.siap ? "" : `⚠️ Dagang GMGN belum siap: ${siap.alasan.join("; ")}`,
    tl.aktif ? "Matikan: /uji20_off · Posisi & PnL: /pm" : "Tekan ✅ untuk menyalakan (uang nyata).",
  ].filter(Boolean).join("\n");
}

/** Nyalakan uji pemilik (dipanggil HANYA dari tombol yang ditekan pemilik): TJ di Solana & Robinhood, $15/token (pemilik 25 Sep:
 *  "kutambah 10 dolar jadi per token ambil posisi 15 dolar saja"), maks 2 token; kartu conviction otomatis BUKAN sumber beli. */
async function nyalakanUji20(): Promise<string> {
  const { daftarJobDitolak } = await import("../scheduler.js");
  if (daftarJobDitolak().includes("live-tj")) return "Belum bisa: job live-tj belum terdaftar di server (perlu restart). Tidak ada yang diubah.";
  const s = siapTrade();
  if (!s.siap) return "Belum siap:\n• " + s.alasan.join("\n• ");
  const c = getConfig();
  Object.assign(c.tanggaLive, { aktif: true, modalTjUsd: 15, chains: ["solana", "robinhood"], maksTokenAktif: 2, exitMode: "resistance", eksekutorSolana: "gmgn", dariConvictionChains: [] });
  if (!c.hanyaData.varianIzin.includes("TJ")) c.hanyaData.varianIzin.push("TJ");
  c.gmgnTrade.aktif = true;
  c.gmgnTrade.chains = ["solana", "robinhood"];
  c.gmgnTrade.konfirmasi = false;
  saveConfig(c);
  logger.warn("UJI PEMILIK dinyalakan lewat tombol /uji20 (TJ solana+robinhood $15/token, maks 2, token pilihan pemilik)");
  return await teksUji20();
}

/** Nyalakan live BDY (dipanggil HANYA dari tombol /bdy on yang ditekan pemilik): bdy.liveAktif, varianIzin += BDY, gmgnTrade.aktif,
 *  solana di gmgnTrade.chains (chain lain yang sudah ada TIDAK dibuang), mode tanpa konfirmasi tombol. Varian lain tetap terkunci. */
async function nyalakanBdy(): Promise<string> {
  const { daftarJobDitolak } = await import("../scheduler.js");
  if (daftarJobDitolak().includes("bdy")) return "Belum bisa: job bdy belum terdaftar di server (hanyaData.jobIzin perlu \"bdy\" + restart). Tidak ada yang diubah.";
  const s = siapTrade();
  if (!s.siap) return "Belum siap:\n• " + s.alasan.join("\n• ");
  const c = getConfig();
  c.bdy.liveAktif = true;
  if (!c.hanyaData.varianIzin.includes("BDY")) c.hanyaData.varianIzin.push("BDY");
  c.gmgnTrade.aktif = true;
  if (!c.gmgnTrade.chains.includes("solana" as never)) c.gmgnTrade.chains.push("solana" as never);
  c.gmgnTrade.konfirmasi = false;
  saveConfig(c);
  logger.warn("LIVE BDY dinyalakan lewat tombol /bdy on (ikuti pilihan Badidoyo, Solana)");
  const { teksBdy } = await import("../dagang/bdy.js");
  return teksBdy(10);
}
/** Matikan live BDY: tidak ada beli live baru (Entry 1 maupun Entry 2); posisi live terbuka tetap dijaga exit-nya oleh job bdy. */
function matikanBdy(): string {
  const c = getConfig();
  c.bdy.liveAktif = false;
  c.hanyaData.varianIzin = c.hanyaData.varianIzin.filter((v) => v !== "BDY");
  saveConfig(c);
  logger.warn("LIVE BDY dimatikan lewat /bdy off");
  return "🔴 Live BDY dimatikan: tidak ada beli live baru. Posisi live BDY yang masih terbuka tetap dijual mengikuti aturan (2× / SL impas / END OF RUN). Paper BDY tetap jalan. Status: /bdy";
}

async function handleCallback(data: string, messageId: number | null): Promise<void> {
  const [ns, action, idStr] = data.split(":");
  const id = Number(idStr ?? 0);

  if (ns === "prop") {
    const proposal = getProposal(id);
    if (!proposal) return;
    if (action === "ok") {
      // Idempotent: hanya PENDING yang bisa disetujui (anti tekan dua kali)
      if (proposal.status !== "PENDING") {
        await sendMessage(`Proposal #${id} sudah ${proposal.status === "APPROVED" ? "disetujui" : "diproses"} sebelumnya.`);
        return;
      }
      setProposalStatus(id, "APPROVED");
      const pos = activateProposal(getProposal(id)!);
      const t = getTokenById(proposal.token_id);
      await sendMessage(
        pos
          ? `✅ Disetujui — posisi #${pos.id} untuk $${t?.symbol ?? "?"} dibuka. Rung support terpasang, saya pantau terus.`
          : `Proposal #${id} disetujui tapi posisi tidak dibuka (cek batas posisi terbuka).`,
      );
    } else if (action === "no") {
      if (proposal.status === "PENDING") {
        setProposalStatus(id, "REJECTED");
        await sendMessage(`❌ Proposal #${id} ditolak. Tidak ada posisi dibuka.`);
      }
    } else if (action === "info") {
      const t = getTokenById(proposal.token_id);
      const checklist = JSON.parse(proposal.checklist_json) as Array<{ label: string; ok: boolean | null; detail: string }>;
      const plan = JSON.parse(proposal.plan_json) as TradePlan;
      const lines = [
        `📊 *Detail proposal #${id} — $${t?.symbol ?? "?"}*`,
        proposal.thesis ?? "",
        "",
        ...checklist.map((c) => `${c.ok === true ? "✅" : c.ok === false ? "❌" : "⚪"} ${c.label}: ${c.detail}`),
        "",
        `Flag risiko: ${proposal.risk_flags ?? "[]"}`,
        `Catatan rencana: ${plan.catatan.join(" | ") || "-"}`,
        `CA: ${t?.address ?? "-"}`,
        `Chart GMGN: ${t ? gmgnUrl(t.chain, t.address) : "-"}`,
        `DexScreener: https://dexscreener.com/${t?.chain}/${t?.pair_address ?? t?.address}`,
      ];
      await sendMessage(lines.join("\n"));
    }
    return;
  }

  if (ns === "pos") {
    const pos = getPosition(id);
    if (!pos) return;
    if (action === "sell50" || action === "sellall") {
      if (pos.status !== "OPEN") {
        await sendMessage(`Posisi #${id} sudah ditutup.`);
        return;
      }
      const ok = manualSell(id, action === "sell50" ? 0.5 : 1);
      await sendMessage(ok ? `Perintah jual ${action === "sell50" ? "50%" : "semua"} posisi #${id} dieksekusi.` : `Gagal jual posisi #${id} (harga belum tersedia).`);
    } else if (action === "info") {
      await sendMessage(pesanDetailPosisi(pos));
    }
    return;
  }

  if (ns === "uji" && action === "tutup") {
    await sendMessage("🧹 " + tutupSemuaUji(new Set(semuaVarianLive())));
    return;
  }

  if (ns === "bdy" && action === "on") {
    // Ditekan PEMILIK di chat utama (tombol /bdy on). Hanya varian BDY yang dibuka.
    await sendMessage(await nyalakanBdy());
    return;
  }

  if (ns === "uji20" && action === "on") {
    // Ditekan PEMILIK di chat utama (tombol /uji20). Hanya varian TJ yang dibuka; varian live lain tetap terkunci
    // MODE HANYA DATA (varianIzin hanya bertambah "TJ").
    await sendMessage(await nyalakanUji20());
    return;
  }

  if (ns === "live") {
    if (action === "batal") {
      await sendMessage("Dibatalkan.");
    } else if (action === "on") {
      const s = siapTrade();
      if (!s.siap) {
        await sendMessage("Belum siap:\n• " + s.alasan.join("\n• "));
        return;
      }
      const c = getConfig();
      c.gmgnTrade.aktif = true;
      saveConfig(c);
      await sendMessage("🟢 Dagang LIVE AKTIF. Posisi paper varian " + c.gmgnTrade.chains.map((ch) => ch + "=" + varianLiveUntuk(ch).join("/")).join(", ") + " akan dicerminkan $" + c.gmgnTrade.modalPerPosisiUsd + " per posisi.\nMatikan kapan saja: /live_off");
    } else if (action === "jualsemua") {
      await sendMessage(await jualSemuaLive());
    } else if (action === "tes") {
      const t = kvGetJson<{ chain: Chain; ca: string; usd: number; sampai: number } | null>("live_tes", null);
      kvSet("live_tes", "");
      if (!t || !t.ca) await sendMessage("Tidak ada uji beli tertunda.");
      else if (Date.now() > t.sampai) await sendMessage("Uji beli kedaluwarsa — ulangi /live_tes.");
      else await sendMessage(await tesBeliLive(t.chain, t.ca, t.usd));
    } else if (action === "beli") {
      await sendMessage(await eksekusiTunda(Number(idStr)));
    } else if (action === "lewati") {
      kvSet(`live_tunda_${idStr}`, "");
      await sendMessage(`Beli live untuk paper #${idStr} dilewati.`);
    }
    return;
  }

  if (ns === "stop") {
    if (action === "cancel") {
      await sendMessage("Stop darurat dibatalkan.");
    } else if (action === "orders") {
      await sendMessage("🛑 " + emergencyStop(false));
    } else if (action === "all") {
      await sendMessage("🔥 " + emergencyStop(true));
    }
    return;
  }
}

function keyboardPosisi(posId: number): InlineKeyboard {
  return new InlineKeyboard()
    .text("Jual 50%", `pos:sell50:${posId}`)
    .text("Jual Semua", `pos:sellall:${posId}`)
    .row()
    .text("📊 Detail", `pos:info:${posId}`);
}

export function buatLaporan(): string {
  const today = jakartaDateKey();
  const closed = listClosedPositions(100).filter(
    (p) => p.closed_at !== null && jakartaDateKey(new Date(p.closed_at)) === today,
  );
  const proposalsToday = countProposalsSince(new Date().setHours(0, 0, 0, 0));
  // satu baris buku pra-pump (runner baru, dompet naik/turun kelas) — teks polos, gagal tidak mengganggu laporan
  return `${pesanLaporanHarian(getSummary(), closed, proposalsToday)}\n\n${barisHarianPraPump()}`;
}

/** Kirim teks polos ke chat tertentu (chat kedua penerima sinyal). */
// Kartu sinyal memakai gaya Markdown ringan (`alamat` = bisa disalin, *tebal*). Markdown lama Telegram gagal bila nama
// token memuat _ * [ ] dan fallback polos membuat CA tidak bisa disalin (user 17 Sep 2026: "CA ga bisa di copy").
// Maka kartu dikonversi ke HTML: semua teks di-escape, `…` → <code>, *…* → <b>. HTML tidak peduli karakter lain.
export function markdownRinganKeHtml(text: string): string {
  const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  let out = "";
  const re = /`([^`\n]+)`|\*([^*\n]+)\*/g;
  let last = 0; let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    out += esc(text.slice(last, m.index));
    out += m[1] !== undefined ? `<code>${esc(m[1])}</code>` : `<b>${esc(m[2]!)}</b>`;
    last = m.index + m[0].length;
  }
  return out + esc(text.slice(last));
}

/** `messageThreadId` (opsional, 19 Sep 2026) = topik forum tujuan. Tanpa argumen itu perilaku lama tidak berubah. */
export async function sendMessageKe(chat: number, text: string, markdown = false, messageThreadId?: number | null): Promise<number | null> {
  if (!bot || !chat) return null;
  if (chat === chatId && !messageThreadId && !lolosChatUtama(text)) return null; // CHAT RINGKAS (jalur cadangan topik → chat utama)
  const topik = messageThreadId ? { message_thread_id: messageThreadId } : {};
  try {
    const msg = markdown
      // Kartu yang SUDAH HTML (READY ENTRY, Runner State, PA: <b>/<code>) jangan di-escape ulang — 20 Sep 2026 pemilik: "CA di group
      // entry ga bisa dicopy" (tag tampil mentah). Kartu bergaya Markdown ringan tetap dikonversi.
      ? await bot.api.sendMessage(chat, /<\/(b|code|i|a|pre)>/.test(text) ? text : markdownRinganKeHtml(text), { link_preview_options: { is_disabled: true }, parse_mode: "HTML", ...topik })
      : await bot.api.sendMessage(chat, text, { link_preview_options: { is_disabled: true }, ...topik });
    return msg.message_id;
  } catch (err) {
    // HTML gagal (seharusnya tidak) → kirim polos supaya pesan tidak hilang
    if (markdown) {
      try { const m = await bot.api.sendMessage(chat, text, { link_preview_options: { is_disabled: true }, ...topik }); return m.message_id; } catch { /* lanjut ke log */ }
    }
    logger.warn({ err: String(err), chat }, "sendMessageKe gagal");
    return null;
  }
}

/** Kirim HTML ke topik lalu PIN (5 Okt 2026, daftar 🤝 KONFLUENSI TOP TRADER). Pin gagal (bot bukan admin / tanpa hak pin) → pesan tetap
 *  terkirim, id tetap dikembalikan; peringatan di log. */
export async function kirimDanPin(chat: number, threadId: number, html: string): Promise<number | null> {
  if (!bot || !chat) return null;
  const id = await sendMessageKe(chat, html, true, threadId);
  if (!id) return null;
  try { await bot.api.pinChatMessage(chat, id, { disable_notification: true }); }
  catch (err) { logger.warn({ err: String(err), chat, threadId }, "pin pesan gagal — jadikan bot admin dengan hak pin"); }
  return id;
}
/** Edit pesan HTML milik bot. "sama" = isi tidak berubah (Telegram menolak "message is not modified"); "gagal" = dihapus / bukan milik bot. */
export async function editPesanHtml(chat: number, msgId: number, html: string): Promise<"ok" | "sama" | "gagal"> {
  if (!bot || !chat) return "gagal";
  try { await bot.api.editMessageText(chat, msgId, html, { parse_mode: "HTML", link_preview_options: { is_disabled: true } }); return "ok"; }
  catch (err) {
    if (/not modified/i.test(String(err))) return "sama";
    logger.warn({ err: String(err), chat, msgId }, "edit pesan gagal");
    return "gagal";
  }
}

export async function sendMessage(text: string, keyboard?: InlineKeyboard, replyTo?: number | null): Promise<number | null> {
  if (!bot || !chatId) return null;
  if (!keyboard && !lolosChatUtama(text)) return null; // CHAT RINGKAS: kartu non-penting tidak dikirim ke chat utama
  const balas = replyTo ? { reply_parameters: { message_id: replyTo, allow_sending_without_reply: true } } : {};
  try {
    const msg = await bot.api.sendMessage(chatId, text, {
      // Kartu yang SUDAH HTML (<b>/<code>, mis. kartu uji $20 dagang/kartuTj.ts) dikirim sebagai HTML — sama dengan sendMessageKe.
      parse_mode: /<\/(b|code|i|a|pre)>/.test(text) ? "HTML" : "Markdown",
      link_preview_options: { is_disabled: true },
      reply_markup: keyboard,
      ...balas,
    });
    return msg.message_id;
  } catch (err) {
    // Markdown bisa gagal karena karakter aneh di nama token → kirim polos
    try {
      const msg = await bot.api.sendMessage(chatId, text, { reply_markup: keyboard, ...balas });
      return msg.message_id;
    } catch (err2) {
      logger.warn({ err: String(err2) }, "sendMessage gagal");
      return null;
    }
  }
}

export function announceStartup(): void {
  void sendMessage(pesanBotAktif());
}
