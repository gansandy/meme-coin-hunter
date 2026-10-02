// WALLET BAGUS DI DALAM TOKEN (2 Okt 2026, boss: "saya bisa tanya apakah ca koin ini bagus? di dalamnya ada siapa saja.
// Saya bisa tau dan menambah conviction. Baru berani nambah size entry. Dan exit di profit").
// Roster = SATU roster wallet bagus (belajar/walletBagus.ts, 3 Okt 2026: pilihan boss ∪ roster Fomo ∪ wallet KOL terbukti). Sumber
// posisi: top trader + top holder GMGN (100 + 100) ditambah beli roster yang terekam bot (dompet_beli_alpha). Label, bukan gerbang:
// tidak mengubah vonis /cek.
//
// 3 Okt 2026 — % UNTUNG memakai rumus barisDariTrader (pemenangLama.ts, dicek pada respons nyata GMGN 26 Sep) supaya konsisten:
//   modal   = history_bought_cost (cadangan buy_volume_cur, lalu total_cost) — beliUsd tetap ada sebagai alias modal. Dulu beliUsd =
//             buy_volume_cur (siklus KINI) sementara untung = profit SEUMUR posisi → "siklus kini ÷ seumur posisi" (bug % membesar).
//   untung  = profit (cadangan realized_profit + unrealized_profit); untungPct = untung ÷ modal × 100, HANYA bila modal ≥ $10 dan token
//             bukan terutama dari transfer (transfer masuk tanpa modal membuat % tak terhingga).
//   kiniPct = harga kini ÷ avg_cost − 1; persenTerjual = sell_amount_percentage (pecahan → %); dariTransfer = transfer masuk > dibeli.
import type Database from "better-sqlite3";
import { getDb } from "../db/database.js";
import type { Chain } from "../collectors/types.js";
import { barisDariTrader } from "./pemenangLama.js";
import { daftarWalletBagus, pctId, usdId, usdTanda, type KonteksKol, type SumberWallet } from "./walletBagus.js";

export interface AnggotaRoster {
  chain: string; wallet: string; nama: string; kategori: string;
  // 3 Okt (aditif): konteks dari roster gabungan
  kol?: KonteksKol | null; sumber?: SumberWallet[]; handles?: string[];
}
export interface PosisiRoster {
  nama: string; kategori: string; wallet: string;
  mcMasuk: number | null; beliUsd: number | null; nilaiKiniUsd: number | null;
  untungUsd: number | null; masihPegang: boolean | null; pernahJual: boolean; sejak: number | null; sumber: "gmgn" | "bot" | "alert";
  // 3 Okt 2026 (aditif)
  modalUsd: number | null; jualUsd: number | null; untungPct: number | null; kiniPct: number | null; persenTerjual: number | null;
  dariTransfer: boolean; kol: KonteksKol | null; sumberRoster: SumberWallet[];
}

/** % untung hanya bila modal ≥ ini (spek 3 Okt: modal debu membuat persen tak bermakna). */
export const MODAL_MIN_PCT_USD = 10;

const norm = (chain: string, w: string) => (chain === "solana" ? w : w.toLowerCase());

/** Roster wallet bagus per chain (kunci alamat ternormalisasi) — pembungkus daftarWalletBagus, HANYA bagus=true.
 *  Nama KOL (wallet fomo dipercaya) ditulis "<handle> (KOL)"; pilihan boss tetap memakai labelnya. */
export function rosterDompet(chain: string, db: Database.Database = getDb()): Map<string, AnggotaRoster> {
  const out = new Map<string, AnggotaRoster>();
  for (const a of daftarWalletBagus(chain, db).values()) {
    if (!a.bagus) continue;
    const nama = a.tingkat === "dipercaya" && a.kol ? `${a.kol.handle} (KOL)` : a.nama;
    out.set(norm(chain, a.wallet), { chain, wallet: a.wallet, nama, kategori: a.kategori, kol: a.kol, sumber: a.sumber, handles: a.handles });
  }
  return out;
}

const n = (v: unknown): number | null => { if (v === null || v === undefined || v === "" || typeof v === "boolean") return null; const x = Number(v); return Number.isFinite(x) ? x : null; };

/** FUNGSI MURNI: gabungkan baris top trader/holder GMGN mentah dengan roster → posisi per wallet roster.
 *  `harga` (opsional, harga kini) untuk kiniPct. Baris belakangan (top trader) mengisi/menimpa baris holder untuk wallet yang sama. */
export function cocokkanRoster(chain: string, roster: Map<string, AnggotaRoster>, baris: Array<Record<string, unknown>>, suplai: number | null, harga: number | null = null): PosisiRoster[] {
  const per = new Map<string, PosisiRoster>();
  for (const t of baris) {
    const addr = String(t.address ?? t.account_address ?? "");
    if (!addr) continue;
    const r = roster.get(norm(chain, addr));
    if (!r) continue;
    const b = barisDariTrader({ ...t, address: addr }, chain, "", 0, { hargaPuncak: null, supply: suplai });
    const avg = b?.avg_cost ?? n(t.avg_bought_price);
    const bal = n(t.amount_cur) ?? n(t.balance);
    const lama = per.get(r.wallet);
    const modalBeli = n(t.history_bought_cost);
    const modal = (modalBeli !== null && modalBeli > 0 ? modalBeli : null) ?? n(t.buy_volume_cur) ?? n(t.total_cost) ?? lama?.modalUsd ?? null;
    const rp = n(t.realized_profit), up = n(t.unrealized_profit);
    const untung = n(t.profit) ?? (rp !== null || up !== null ? (rp ?? 0) + (up ?? 0) : null) ?? lama?.untungUsd ?? null;
    const dariTransfer = b?.dari_transfer === 1 || !!lama?.dariTransfer;
    const persenTerjual = b?.persen_terjual ?? lama?.persenTerjual ?? null;
    const p: PosisiRoster = {
      nama: r.nama, kategori: r.kategori, wallet: r.wallet,
      mcMasuk: b?.mc_masuk ?? (avg && suplai ? avg * suplai : null) ?? lama?.mcMasuk ?? null,
      beliUsd: modal,
      nilaiKiniUsd: n(t.usd_value) ?? lama?.nilaiKiniUsd ?? null,
      untungUsd: untung,
      masihPegang: bal === null ? lama?.masihPegang ?? null : bal > 0,
      pernahJual: (n(t.sell_tx_count_cur) ?? 0) > 0 || (n(t.sell_volume_cur) ?? 0) > 0 || (persenTerjual ?? 0) > 0 || !!lama?.pernahJual,
      sejak: n(t.start_holding_at) ?? lama?.sejak ?? null,
      sumber: "gmgn",
      modalUsd: modal,
      jualUsd: n(t.sell_volume_cur) ?? n(t.history_sold_income) ?? lama?.jualUsd ?? null,
      untungPct: modal !== null && modal >= MODAL_MIN_PCT_USD && !dariTransfer && untung !== null ? (untung / modal) * 100 : null,
      kiniPct: harga && avg ? (harga / avg - 1) * 100 : lama?.kiniPct ?? null,
      persenTerjual, dariTransfer,
      kol: r.kol ?? null, sumberRoster: r.sumber ?? [],
    };
    per.set(r.wallet, p);
  }
  return [...per.values()];
}

/** FUNGSI MURNI: tingkat conviction dari wallet roster yang TERBUKTI masih pegang (💎 2, 🔁 2, 🌱 1, ⚡ 0,5).
 *  3 Okt 2026 (temuan peninjau): baris yang status pegangnya TIDAK diketahui (masihPegang null — baris "bot" dompet_beli_alpha dan
 *  "alert" caller KOL di luar 100 teratas GMGN) dihitung terpisah sebagai nTakTahu: TIDAK masuk nPegang/nSebagian dan tidak menambah
 *  skor conviction (dulu ikut "pegang" sehingga angka pegang & conviction menggelembung). nPegang di sini = pegang + sebagian. */
export function nilaiConvictionRoster(pos: PosisiRoster[]): { skor: number; tingkat: "TINGGI" | "SEDANG" | "RENDAH" | "KOSONG"; nPegang: number; nJual: number; nSebagian: number; nTakTahu: number } {
  let skor = 0, nPegang = 0, nJual = 0, nSebagian = 0, nTakTahu = 0;
  for (const p of pos) {
    if (p.masihPegang === false) { nJual++; continue; }
    if (p.masihPegang === null) { nTakTahu++; continue; }
    if (p.pernahJual) nSebagian++;
    nPegang++;
    const k = p.kategori;
    skor += (k.includes("💎") ? 2 : 0) + (k.includes("🔁") ? 2 : 0) + (k.includes("🌱") ? 1 : 0) + (k.includes("⚡") ? 0.5 : 0) || 1;
  }
  const tingkat = !pos.length ? "KOSONG" : skor >= 4 ? "TINGGI" : skor >= 2 ? "SEDANG" : "RENDAH";
  return { skor, tingkat, nPegang, nJual, nSebagian, nTakTahu };
}

function median(xs: number[]): number | null {
  const v = xs.filter((x) => Number.isFinite(x)).sort((a, b) => a - b);
  if (!v.length) return null;
  const m = Math.floor(v.length / 2);
  return v.length % 2 ? v[m]! : (v[m - 1]! + v[m]!) / 2;
}

export interface RingkasRoster {
  /** nDi = nPegang + nSebagian + nKeluar + nTakTahu (3 Okt 2026: nTakTahu = status pegang tak terbaca, baris bot/alert) */
  nDi: number; nPegang: number; nSebagian: number; nKeluar: number; nTakTahu: number;
  modalUsd: number | null; untungUsd: number | null; untungPct: number | null; medianPct: number | null; nUntung: number; nDinilai: number;
  conviction: "TINGGI" | "SEDANG" | "RENDAH" | "KOSONG"; skorConviction: number; tanda: "EXIT" | "SEBAGIAN" | null; teksTanda: string | null;
}

/** FUNGSI MURNI: agregat wallet bagus di dalam token. % untung TERTIMBANG = Σuntung ÷ Σmodal hanya dari baris yang punya untungPct
 *  (GMGN, modal ≥ $10, bukan transfer-in; baris "bot"/"alert" tanpa angka PnL tidak ikut). Aturan EXIT/SEBAGIAN = susunBlokRoster. */
export function ringkasRoster(pos: PosisiRoster[]): RingkasRoster {
  const c = nilaiConvictionRoster(pos);
  const dinilai = pos.filter((p) => p.untungPct !== null && p.modalUsd !== null && p.untungUsd !== null);
  const modal = dinilai.reduce((s, p) => s + (p.modalUsd ?? 0), 0);
  const untung = dinilai.reduce((s, p) => s + (p.untungUsd ?? 0), 0);
  let tanda: RingkasRoster["tanda"] = null, teksTanda: string | null = null;
  // penyebut aturan EXIT/SEBAGIAN = wallet yang status pegangnya DIKETAHUI (baris bot/alert "tak tahu" tidak mengencerkan EXIT)
  const nTahu = c.nPegang + c.nJual;
  if (c.nJual > 0 && c.nJual >= Math.ceil(nTahu / 2)) { tanda = "EXIT"; teksTanda = `⚠️ EXIT: ${c.nJual} dari ${nTahu} wallet bagus (status terbaca) sudah KELUAR PENUH — pertimbangkan keluar`; }
  else if (c.nSebagian > 0 && c.nSebagian >= Math.ceil(nTahu / 2)) { tanda = "SEBAGIAN"; teksTanda = `🟠 ${c.nSebagian} dari ${nTahu} wallet bagus (status terbaca) mulai ambil profit sebagian — amankan sebagian, sisanya ikuti`; }
  return {
    nDi: pos.length, nPegang: c.nPegang - c.nSebagian, nSebagian: c.nSebagian, nKeluar: c.nJual, nTakTahu: c.nTakTahu,
    modalUsd: dinilai.length ? modal : null, untungUsd: dinilai.length ? untung : null, untungPct: dinilai.length && modal > 0 ? (untung / modal) * 100 : null,
    medianPct: median(dinilai.map((p) => p.untungPct!)), nUntung: dinilai.filter((p) => (p.untungUsd ?? 0) > 0).length, nDinilai: dinilai.length,
    conviction: c.tingkat, skorConviction: c.skor, tanda, teksTanda,
  };
}

/** FUNGSI MURNI: blok teks untuk /cek (format 2 Okt + agregat % 3 Okt). */
export function susunBlokRoster(pos: PosisiRoster[], nRoster: number): string {
  if (!nRoster) return "⭐ Wallet bagus: roster kosong untuk chain ini";
  const c = nilaiConvictionRoster(pos);
  if (!pos.length) return `⭐ Wallet bagus: tidak ada dari ${nRoster} wallet roster di top trader/holder token ini`;
  const r = ringkasRoster(pos);
  const ikon = c.tingkat === "TINGGI" ? "🟢" : c.tingkat === "SEDANG" ? "🟡" : "⚪";
  const agregat = r.untungPct !== null ? ` · modal ${usdId(r.modalUsd)} → ${usdTanda(r.untungUsd)} (${pctId(r.untungPct)}, median ${pctId(r.medianPct)}) · ${r.nUntung}/${r.nDinilai} untung` : "";
  const baris = [`⭐ Wallet bagus di dalam: ${pos.length} · conviction ${ikon} ${c.tingkat} (skor ${c.skor}) · masih pegang ${c.nPegang} (sebagian dijual ${c.nSebagian}) · keluar penuh ${c.nJual}${c.nTakTahu ? ` · status tak terbaca ${c.nTakTahu}` : ""}${agregat}`];
  const urut = (p: PosisiRoster) => (p.masihPegang === true ? 0 : p.masihPegang === null ? 1 : 2);
  for (const p of [...pos].sort((a, b) => urut(a) - urut(b) || (b.beliUsd ?? 0) - (a.beliUsd ?? 0)).slice(0, 12)) {
    const status = p.masihPegang === false ? "🔴 sudah keluar" : p.masihPegang === null ? "❔ status tak terbaca" : p.pernahJual ? "🟠 sebagian dijual" : "🟢 masih pegang";
    const persen = p.untungPct !== null ? ` (${pctId(p.untungPct)})` : p.dariTransfer ? " (dari transfer, % tak dihitung)" : "";
    baris.push(`  ${p.kategori} ${p.nama}: masuk MC ${usdId(p.mcMasuk)} · modal ${usdId(p.modalUsd)} · kini ${usdId(p.nilaiKiniUsd)} · untung ${usdId(p.untungUsd)}${persen} · ${status}`);
  }
  if (r.teksTanda) baris.push(`  ${r.teksTanda}`);
  return baris.join("\n");
}

/** Ambil data GMGN (top trader + holder 100) lalu susun blok. DIPERTAHANKAN demi kompatibilitas — /cek tidak memanggilnya lagi
 *  (3 Okt: ia mengulang 3 panggilan GMGN yang sudah dilakukan ambilSumberCek; blok ⭐ kini dari susunObjekCek.walletBagus). */
export async function blokDompetDiToken(chain: Chain, ca: string, db: Database.Database = getDb()): Promise<string> {
  const roster = rosterDompet(chain, db);
  if (!roster.size) return susunBlokRoster([], 0);
  const g = await import("../collectors/gmgnOpen.js");
  const [tr, ho, info] = await Promise.all([
    g.fetchTopTradersMentah(chain, ca, 100).catch(() => [] as Array<Record<string, unknown>>),
    g.fetchTopHoldersMentah(chain, ca, 100).catch(() => [] as Array<Record<string, unknown>>),
    g.fetchTokenInfo(chain, ca).catch(() => null),
  ]);
  const suplai = info && info.price && info.mcap ? info.mcap / info.price : null;
  const pos = cocokkanRoster(chain, roster, [...ho, ...tr], suplai, info?.price ?? null);
  // beli roster yang terekam bot (di luar 100 teratas GMGN)
  try {
    const ada = new Set(pos.map((p) => p.wallet));
    for (const r of db.prepare("SELECT wallet, MIN(ts) t, SUM(usd) u FROM dompet_beli_alpha WHERE chain = ? AND ca = ? GROUP BY wallet").all(chain, chain === "solana" ? ca : ca.toLowerCase()) as Array<{ wallet: string; t: number; u: number | null }>) {
      const a = roster.get(norm(chain, r.wallet));
      if (!a || ada.has(a.wallet)) continue;
      pos.push(posisiBot(a, r.t, r.u));
    }
  } catch { /* tabel opsional */ }
  return susunBlokRoster(pos, roster.size);
}

/** Baris "bot" (beli terekam dompet_beli_alpha, tanpa angka PnL GMGN). */
export function posisiBot(a: AnggotaRoster, tsMs: number, usd: number | null): PosisiRoster {
  return {
    nama: a.nama, kategori: a.kategori, wallet: a.wallet, mcMasuk: null, beliUsd: usd, nilaiKiniUsd: null, untungUsd: null, masihPegang: null, pernahJual: false,
    sejak: Math.round(tsMs / 1000), sumber: "bot", modalUsd: usd, jualUsd: null, untungPct: null, kiniPct: null, persenTerjual: null, dariTransfer: false,
    kol: a.kol ?? null, sumberRoster: a.sumber ?? [],
  };
}
