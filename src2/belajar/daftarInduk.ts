// 📒 DAFTAR WALLET INDUK (13 Okt 2026, boss: "jalankan no 2"). Dulu wallet trader tersebar dan tidak sinkron: fomo_wallet (bukti),
// kv dompet_pilihan (pilihan boss), config cepat.walletTambahan (watcher, diisi manual), uji.handleBlokirChain (blokir), dan tracker
// GMGN boss — akibatnya kasus ResellCalendar 0x8eaee4 (label X GMGN, 0 trade) dan watcher yang memantau wallet tanpa bukti.
// Satu daftar kini dihitung dari dua sumber SAH saja, dan dipakai pihak lain:
//   • pilihan boss: kv dompet_pilihan berlabel grupBoss + config dompetPilihan.wallets
//   • trader inti ★ (kv trader_inti): wallet fomo_wallet ber-BUKTI (fomoscan / kartu copyfomo / struk on-chain / rhtrenches / trenches);
//     label X GMGN (gmgn_x) saja TIDAK cukup
// dikurangi fomoWallet.walletBlokir. Tiap baris membawa `diblokir` = trader rugi di chain itu (uji.handleBlokirChain).
// Pemakai: watcher cepat (Solana, tanpa yang diblokir), ekspor tracker GMGN (`alat/ekspor-induk-gmgn.ts`), endpoint dashboard.
import type Database from "better-sqlite3";
import { getConfig } from "../config.js";
import { getDb, kvGetJson } from "../db/database.js";
import { diblokirDiChain } from "./blokirChain.js";

export interface WalletInduk { chain: string; wallet: string; handle: string; asal: "pilihan" | "inti"; bukti: string | null; diblokir: boolean }

const BUKTI_SAH = /"verifikasi":"(fomoscan|copyfomo_kartu|onchain|rhtrenches|trenches)"/;
const evm = (c: string): boolean => c !== "solana";
const norm = (chain: string, w: string): string => (evm(chain) ? w.toLowerCase() : w);
const bersihLabel = (s: string): string => s.replace(/\s*\(Fomo\)\s*$/i, "").replace(/[★⛔🌈🧪🕵️🤝]/gu, "").replace(/\s+(RH|BSC)$/i, "").trim();

/** FUNGSI MURNI (bagian gabung): baris kandidat → daftar induk (dedup chain|wallet, pilihan boss menang atas inti). */
export function gabungInduk(baris: Array<Omit<WalletInduk, "diblokir">>, walletBlokir: Set<string>, diblokir: (h: string, c: string) => boolean): WalletInduk[] {
  const out = new Map<string, WalletInduk>();
  for (const b of baris) {
    const w = norm(b.chain, b.wallet);
    if (!w || walletBlokir.has(w.toLowerCase())) continue;
    const k = `${b.chain}|${w}`;
    const lama = out.get(k);
    if (lama && lama.asal === "pilihan") continue;
    out.set(k, { ...b, wallet: w, diblokir: diblokir(b.handle, b.chain) });
  }
  return [...out.values()].sort((a, b) => Number(a.asal !== "pilihan") - Number(b.asal !== "pilihan") || a.handle.localeCompare(b.handle));
}

export function daftarInduk(db: Database.Database = getDb()): WalletInduk[] {
  const cfg = getConfig();
  const baris: Array<Omit<WalletInduk, "diblokir">> = [];
  const kv = kvGetJson<unknown>("dompet_pilihan", []);
  const arr = (Array.isArray(kv) ? kv : Object.values(kv as object)) as Array<{ chain?: string; wallet?: string; label?: string; nama?: string; grupBoss?: string }>;
  for (const w of [...(cfg.dompetPilihan?.wallets ?? []) as typeof arr, ...arr.filter((x) => typeof x?.grupBoss === "string" && x.grupBoss.trim())]) {
    if (!w?.chain || !w.wallet) continue;
    baris.push({ chain: w.chain, wallet: w.wallet, handle: bersihLabel(w.label || w.nama || w.wallet.slice(0, 6)), asal: "pilihan", bukti: "pilihan boss" });
  }
  const inti = new Set(kvGetJson<string[]>("trader_inti", []).map((h) => h.toLowerCase()));
  for (const r of db.prepare("SELECT handle, chain, wallet, bukti FROM fomo_wallet WHERE wallet IS NOT NULL").all() as Array<{ handle: string; chain: string; wallet: string; bukti: string | null }>) {
    if (!inti.has((r.handle ?? "").toLowerCase())) continue;
    const m = (r.bukti ?? "").match(BUKTI_SAH);
    if (!m) continue;
    baris.push({ chain: r.chain, wallet: r.wallet, handle: r.handle, asal: "inti", bukti: m[1]! });
  }
  // 13 Okt 2026 (boss: "kalau benar ada 30 dan dia trade pakai itu harus dilacak"): tape Fomo Robinhood (rh_tape) = wallet ASLI per handle
  // dari Fomo sendiri. ResellCalendar: 412 trade RH semuanya dari 0xf7c0d9…; 33 "struk on-chain" lain di fomo_wallet = salah cocok
  // (pembeli lain token yang sama di menit alert). Wallet tape (≥ 3 trade) dihitung bukti kuat.
  try {
    for (const r of db.prepare("SELECT handle, lower(wallet) wallet, COUNT(*) n FROM rh_tape WHERE handle IS NOT NULL AND wallet IS NOT NULL GROUP BY lower(handle), lower(wallet) HAVING n >= 3").all() as Array<{ handle: string; wallet: string }>) {
      if (inti.has(r.handle.toLowerCase())) baris.push({ chain: "robinhood", wallet: r.wallet, handle: r.handle, asal: "inti", bukti: "rh_tape" });
    }
  } catch { /* tabel opsional */ }
  return gabungInduk(baris, new Set(cfg.fomoWallet.walletBlokir.map((w) => w.toLowerCase())), diblokirDiChain);
}
