import type { TokenRow, PositionRow, ProposalRow } from "../db/repos.js";
import { getTokenById, listTrades } from "../db/repos.js";
import type { TradePlan } from "../dagang/strategi.js";
import type { ChecklistItem, ScoreResult } from "../keputusan/skor.js";
import type { PortfolioSummary } from "../dagang/portofolio.js";
import { getProgressionState, currentStakeUsd } from "../dagang/sizing.js";
import { getConfig } from "../config.js";
import { formatJakarta } from "../util/time.js";

import { REF_GMGN } from "../util/gmgnTautan.js";
// SEMUA teks yang dilihat user ada di file ini (bahasa Indonesia).

export function fmtUsd(n: number | null | undefined, digits = 0): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return "-";
  return "$" + n.toLocaleString("id-ID", { maximumFractionDigits: digits });
}

export function fmtPrice(p: number | null | undefined): string {
  if (p === null || p === undefined || p <= 0) return "-";
  if (p >= 1) return "$" + p.toLocaleString("id-ID", { maximumFractionDigits: 4 });
  // harga super kecil ala memecoin: $0,0(4)2545
  const s = p.toFixed(20);
  const m = s.match(/^0\.(0*)([1-9]\d{0,3})/);
  if (!m) return "$" + p.toPrecision(4);
  const zeros = m[1]!.length;
  if (zeros >= 3) return `$0,0(${zeros})${m[2]}`;
  return "$" + p.toPrecision(4).replace(".", ",");
}

// Telegram Markdown (legacy) memakai _ * ` [ sebagai penanda format. Kalau teks
// dinamis — simbol token, nama, alasan AI — mengandung salah satunya dan jumlahnya
// ganjil, Telegram MENOLAK SELURUH PESAN (400 "can't parse entities") dan sinyal
// hilang diam-diam. Semua teks dari luar wajib lewat sini dulu.
export function esc(s: unknown): string {
  return String(s ?? "").replace(/([_*`\[])/g, "\\$1");
}

export function chainLabel(chain: string): string {
  return { solana: "Solana", bsc: "BNB", base: "Base", robinhood: "Robinhood" }[chain] ?? chain;
}

export function gmgnUrl(chain: string, address: string): string {
  const path = { solana: "sol", bsc: "bsc", base: "base", robinhood: "robinhood" }[chain] ?? chain;
  return `https://gmgn.ai/${path}/token/${REF_GMGN}_${address}`;
}

function umurText(t: TokenRow): string {
  if (!t.pair_created_at) return "-";
  const jam = (Date.now() - t.pair_created_at) / 3_600_000;
  if (jam < 1) return `${Math.round(jam * 60)} mnt`;
  if (jam < 48) return `${jam.toFixed(1)} jam`;
  return `${(jam / 24).toFixed(1)} hari`;
}

export function pesanBotAktif(): string {
  const cfg = getConfig();
  // MODE HANYA DATA (23 Sep 2026): label lama "mode SIMULASI, eksekusi auto" membingungkan pemilik — saat hanyaData aktif
  // tidak ada posisi paper maupun live yang dibuka, jadi pesan startup menyebut itu dengan jelas.
  if (cfg.hanyaData.aktif) {
    return (
      `🤖 Bot aktif ✅ — MODE HANYA DATA: hanya merekam call & menilai hasil. ` +
      `Tidak ada posisi simulasi maupun uang asli (live ${cfg.gmgnTrade.aktif ? "⚠️ AKTIF" : "mati"}).\n` +
      `Ketik /papan, /jamcall, /ssw, /samping.`
    );
  }
  return (
    `🤖 Bot aktif ✅ (mode ${cfg.umum.modeTrading === "PAPER" ? "SIMULASI" : "UANG ASLI"}, eksekusi ${esc(cfg.umum.modeEksekusi)})\n` +
    `Chain: ${(["solana", "bsc", "base"] as const).filter((c) => cfg.chains[c]).map(chainLabel).join(", ")}\n` +
    `Ketik /mulai untuk daftar perintah.`
  );
}

export function pesanBantuan(): string {
  return [
    "📖 *Perintah Meme Coin Hunter*",
    "/status — ringkasan dompet & progresi modal",
    "/posisi — posisi terbuka + tombol jual",
    "/sinyal — proposal terakhir",
    "/mode\\_auto — bot eksekusi sendiri",
    "/mode\\_semi — bot tanya dulu (tombol Setuju)",
    "/jeda — pause screening",
    "/lanjut — lanjutkan screening",
    "/laporan — laporan hari ini",
    "/log [n] — screening log: n keputusan terakhir (WIB, CA penuh, verdict, skor, gerbang yang menahan) — penyebutnya, bukan hanya yang lolos",
    "/backtest — uji strategi pada candle 3 hari terakhir (hasil dalam 1–3 menit)",
    "/caller [min] — rekam jejak caller grup alpha (berapa CA lari ≥2× dalam 60 mnt)",
    "/narasi [jam] — narasi/tema yang beredar di grup alpha, jumlah CA per tema",
    "/cek <CA> [chain] — kelayakan token: pasar, keamanan, holder, alert, saringan F4 + wallet, thesis, runner, tautan dashboard",
    "/thesis <CA> [chain] — thesis & caller KOL lintas sumber (copyfomo, alpha, China, rh\\_tape)",
    "/saran — narasi alpha yang sedang jalan & saran entry agen (/saran ulang = jalankan sekarang)",
    "/walletq <CA> [chain] — kualitas wallet pemegang (tier A/B/C, repeat buyer, early wallet, rotasi)",
    "/pantau <CA> [chain] — masukkan token ke watchlist runner tier 1 (rekam mikro per menit; Entry Score setelah 5–15 mnt)",
    "/stop\\_darurat — batalkan semua order (+opsi jual semua)",
    "",
    "Mode saat ini: SIMULASI (uang virtual). Semua sinyal & posisi dicatat jujur, termasuk slippage, fee, dan rug.",
  ].join("\n");
}

export function pesanProposal(token: TokenRow, plan: TradePlan, score: ScoreResult, mode: string): string {
  const cfg = getConfig();
  const lines: string[] = [];
  lines.push(`🚨 *SINYAL BARU — $${esc(token.symbol ?? "?")}* (${chainLabel(token.chain)})`);
  lines.push(
    `Skor: *${scoreOf(score)}/100* | Umur: ${umurText(token)} | Likuiditas: ${fmtUsd(token.liquidity_usd)}`,
  );
  lines.push(
    `MCAP: ${fmtUsd(token.mcap_usd)} | Vol 1 jam: ${fmtUsd(token.vol1h_usd)} | Beli/Jual 1j: ${token.buys1h ?? "-"}/${token.sells1h ?? "-"}`,
  );
  lines.push("");
  lines.push(`*Checklist:*`);
  for (const c of score.checklist) {
    lines.push(`${c.ok === true ? "✅" : c.ok === false ? "❌" : "⚪"} ${esc(c.label)} — ${esc(c.detail)}`);
  }
  lines.push("");
  lines.push(`*RENCANA (modal ${mode === "PAPER" ? "virtual " : ""}${fmtUsd(plan.capitalUsd, 2)}):*`);
  let i = 1;
  for (const r of plan.rungs) {
    if (r.tipe === "market") {
      lines.push(`${i}. Beli sekarang: ${fmtUsd(r.usdAmount, 2)} @ ~${fmtPrice(plan.hargaSaatRencana)}`);
    } else {
      lines.push(
        `${i}. Beli di ${r.label.replace("SUPPORT_", "")}: ${fmtUsd(r.usdAmount, 2)} @ ${fmtPrice(r.targetPrice)} (-${r.diskonPct}%)`,
      );
    }
    i++;
  }
  if (plan.biaya) {
    lines.push(
      `💸 Biaya pulang-pergi: *${plan.biaya.biayaPct}%* (${fmtUsd(plan.biaya.biayaUsd, 2)}) → butuh +${plan.biaya.breakevenPct}% hanya untuk BEP`,
    );
  }
  lines.push(
    `Stop-Loss: -${plan.slPct}% dari rata-rata${plan.slStrukturalPrice ? ` / jebol support ${fmtPrice(plan.slStrukturalPrice)}` : ""}`,
  );
  lines.push(plan.tps.map((tp) => `TP +${tp.naikPct}%: jual ${(tp.jualPorsi * 100).toFixed(0)}%`).join(" | "));
  for (const c of plan.catatan) lines.push(`ℹ️ ${esc(c)}`);
  lines.push("");
  lines.push(`_Catatan: setiap rung support terisi, SL dihitung ulang dari rata-rata entry baru._`);
  lines.push(`CA: \`${token.address}\``);
  lines.push(`📈 [Chart GMGN](${gmgnUrl(token.chain, token.address)})`);
  if (cfg.umum.modeEksekusi === "AUTO") lines.push("⚡ Mode AUTO: rencana langsung diaktifkan.");
  return lines.join("\n");
}

function scoreOf(s: ScoreResult): number {
  return s.score;
}

export function pesanStatus(sum: PortfolioSummary): string {
  const cfg = getConfig();
  const prog = getProgressionState();
  const lines = [
    `💼 *Status Dompet (${cfg.umum.modeTrading === "PAPER" ? "SIMULASI" : "UANG ASLI"})*`,
    `Kas: ${fmtUsd(sum.cashUsd, 2)}`,
    `Brankas (profit terkunci): ${fmtUsd(sum.vaultUsd, 2)} 🔒`,
    `Posisi terbuka: ${sum.posisiTerbuka} (nilai ~${fmtUsd(sum.nilaiPosisiUsd, 2)})`,
    `*Total ekuitas: ${fmtUsd(sum.totalEquityUsd, 2)}*`,
    "",
    `🎰 Progresi modal: langkah ${prog.step} (menang beruntun ${prog.streakWins}×)`,
    `Bid berikutnya: ${fmtUsd(currentStakeUsd(), 0)}`,
    `Eksekusi: ${esc(cfg.umum.modeEksekusi)} | Screening: aktif tiap ${cfg.screener.intervalMenit} menit`,
  ];
  return lines.join("\n");
}

export function pesanPosisi(p: PositionRow): string {
  const t = getTokenById(p.token_id);
  const price = t?.price_usd ?? null;
  const nilai = price !== null ? p.tokens_qty * price : null;
  const pnlFloat =
    price !== null && p.avg_entry_price ? ((price - p.avg_entry_price) / p.avg_entry_price) * 100 : null;
  const lines = [
    `📌 *$${esc(t?.symbol ?? "?")}* (${chainLabel(t?.chain ?? "?")}) — posisi #${p.id}`,
    `Masuk: ${fmtPrice(p.avg_entry_price)} | Sekarang: ${fmtPrice(price)}${
      pnlFloat !== null ? ` (${pnlFloat >= 0 ? "+" : ""}${pnlFloat.toFixed(1)}%)` : ""
    }`,
    `Nilai: ${fmtUsd(nilai, 2)} | Terpakai: ${fmtUsd(p.invested_usd, 2)} dari ${fmtUsd(p.capital_usd, 2)}`,
    `SL: ${fmtPrice(p.sl_price)} | PnL terealisasi: ${fmtUsd(p.realized_pnl_usd, 2)}`,
    `Dibuka: ${formatJakarta(p.opened_at)}`,
  ];
  return lines.join("\n");
}

export function pesanRingkasanProposal(p: ProposalRow): string {
  const t = getTokenById(p.token_id);
  const statusLabel: Record<string, string> = {
    PENDING: "⏳ menunggu",
    APPROVED: "✅ disetujui",
    AUTO: "⚡ auto",
    REJECTED: "❌ ditolak",
    EXPIRED: "⌛ kedaluwarsa",
  };
  return `#${p.id} $${esc(t?.symbol ?? "?")} (${chainLabel(t?.chain ?? "?")}) — skor ${p.score} — ${
    statusLabel[p.status] ?? p.status
  } — ${formatJakarta(p.created_at)}`;
}

export function pesanLaporanHarian(
  sum: PortfolioSummary,
  closedToday: PositionRow[],
  proposalsToday: number,
): string {
  let pnlHariIni = 0;
  const detail: string[] = [];
  for (const p of closedToday) {
    const t = getTokenById(p.token_id);
    pnlHariIni += p.realized_pnl_usd;
    detail.push(
      `• $${esc(t?.symbol ?? "?")}: ${p.realized_pnl_usd >= 0 ? "+" : ""}${fmtUsd(p.realized_pnl_usd, 2)} (${esc(p.close_reason ?? "-")})`,
    );
  }
  const lines = [
    `📊 *Laporan Harian*`,
    `Sinyal hari ini: ${proposalsToday}`,
    `Posisi ditutup: ${closedToday.length}`,
    ...detail,
    `PnL hari ini: ${pnlHariIni >= 0 ? "+" : ""}${fmtUsd(pnlHariIni, 2)}`,
    "",
    `Kas ${fmtUsd(sum.cashUsd, 2)} | Brankas ${fmtUsd(sum.vaultUsd, 2)} | Total ekuitas *${fmtUsd(sum.totalEquityUsd, 2)}*`,
    "",
    `_Ingat: hasil simulasi biasanya masih lebih optimis dari uang asli (MEV, gagal transaksi, antrean). Uji minimal beberapa minggu._`,
  ];
  return lines.join("\n");
}

export function pesanDetailPosisi(p: PositionRow): string {
  const trades = listTrades(p.id);
  const lines = [pesanPosisi(p), "", "*Riwayat transaksi:*"];
  for (const tr of trades) {
    lines.push(
      `${tr.side === "BUY" ? "🟢" : "🔴"} ${tr.side} ${fmtUsd(tr.usd, 2)} @ ${fmtPrice(tr.price)} — ${esc(tr.reason ?? "")} (${formatJakarta(tr.ts)})`,
    );
  }
  return lines.join("\n");
}
