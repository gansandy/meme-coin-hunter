import { Bot, InlineKeyboard, GrammyError } from "grammy";
import { getConfig, saveConfig } from "../config.js";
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
import { onNewProposal, setPaused, isPaused, type NewProposalEvent } from "../engine/pipeline.js";
import { activateProposal, manualSell, emergencyStop } from "../paper/positionManager.js";
import { getSummary } from "../paper/portfolio.js";
import { onNotify } from "../events.js";
import { logger } from "../util/logger.js";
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
import type { TradePlan } from "../engine/strategy.js";

let bot: Bot | null = null;
let chatId = 0;
let backtestBerjalan = false;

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

  if (chatId === 0) {
    logger.warn(
      "Telegram: chatId belum diketahui. Buka bot Anda di Telegram lalu kirim /start — chat PERTAMA yang mengirim /start akan dijadikan pemilik.",
    );
  }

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
    if (ctx.chat?.id !== chatId) return;
    await next();
  });

  bot.command("mulai", (ctx) => ctx.reply(pesanBantuan(), { parse_mode: "Markdown" }));
  bot.command("start", (ctx) => ctx.reply(pesanBantuan(), { parse_mode: "Markdown" }));

  bot.command("status", (ctx) => ctx.reply(pesanStatus(getSummary()), { parse_mode: "Markdown" }));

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
      const { runBacktest, formatReport } = await import("../engine/backtest.js");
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

  bot.on("callback_query:data", async (ctx) => {
    const data = ctx.callbackQuery.data;
    try {
      await handleCallback(data, ctx.callbackQuery.message?.message_id ?? null);
      await ctx.answerCallbackQuery();
    } catch (err) {
      logger.warn({ err: String(err), data }, "callback gagal");
      await ctx.answerCallbackQuery({ text: "Gagal memproses. Coba lagi." });
    }
  });

  bot.catch((err) => {
    if (err.error instanceof GrammyError && err.error.error_code === 429) {
      logger.warn("Telegram rate limit — pesan berikutnya tertunda.");
    } else {
      logger.warn({ err: String(err.error) }, "Error bot Telegram");
    }
  });

  // Notifikasi umum dari engine → kirim ke chat
  onNotify(async (pesan) => {
    await sendMessage(pesan);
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
  const text = pesanProposal(ev.token, ev.plan, ev.scoreResult, cfg.umum.modeTrading);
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
  return pesanLaporanHarian(getSummary(), closed, proposalsToday);
}

export async function sendMessage(text: string, keyboard?: InlineKeyboard): Promise<number | null> {
  if (!bot || !chatId) return null;
  try {
    const msg = await bot.api.sendMessage(chatId, text, {
      parse_mode: "Markdown",
      link_preview_options: { is_disabled: true },
      reply_markup: keyboard,
    });
    return msg.message_id;
  } catch (err) {
    // Markdown bisa gagal karena karakter aneh di nama token → kirim polos
    try {
      const msg = await bot.api.sendMessage(chatId, text, { reply_markup: keyboard });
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
