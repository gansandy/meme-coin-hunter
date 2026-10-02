// WALLET BAGUS DI DALAM TOKEN (2 Okt 2026, boss: "saya bisa tanya apakah ca koin ini bagus? di dalamnya ada siapa saja.
// Saya bisa tau dan menambah conviction. Baru berani nambah size entry. Dan exit di profit").
// Roster = kv dompet_pilihan (wallet terverifikasi + kategori 🌱 early / 🔁 repeat / 💎 conviction / ⚡ flip) ∪ kv dompet_roster
// (hasil penilaian perilaku massal, mis. 150 teratas leaderboard Fomo). Sumber posisi: top trader + top holder GMGN (100 + 100)
// ditambah beli roster yang terekam bot (dompet_beli_alpha). Label, bukan gerbang: tidak mengubah vonis /cek.
import type Database from "better-sqlite3";
import { getDb, kvGetJson } from "../db/database.js";
import type { Chain } from "../collectors/types.js";

export interface AnggotaRoster { chain: string; wallet: string; nama: string; kategori: string }
export interface PosisiRoster {
  nama: string; kategori: string; wallet: string;
  mcMasuk: number | null; beliUsd: number | null; nilaiKiniUsd: number | null;
  untungUsd: number | null; masihPegang: boolean | null; pernahJual: boolean; sejak: number | null; sumber: "gmgn" | "bot";
}

const norm = (chain: string, w: string) => (chain === "solana" ? w : w.toLowerCase());

/** Roster wallet bagus per chain (kunci alamat ternormalisasi). */
export function rosterDompet(chain: string): Map<string, AnggotaRoster> {
  const out = new Map<string, AnggotaRoster>();
  for (const kunci of ["dompet_roster", "dompet_pilihan"]) {
    const L = kvGetJson<Array<{ chain?: string; wallet?: string; nama?: string; label?: string; kategori?: string }>>(kunci, []);
    for (const w of Array.isArray(L) ? L : []) {
      if (!w?.wallet || !w.chain) continue;
      if (w.chain !== chain) continue;
      out.set(norm(chain, w.wallet), { chain, wallet: w.wallet, nama: w.nama ?? w.label ?? w.wallet.slice(0, 6), kategori: w.kategori ?? "" });
    }
  }
  return out;
}

const n = (v: unknown): number | null => { const x = Number(v); return Number.isFinite(x) ? x : null; };

/** FUNGSI MURNI: gabungkan baris top trader/holder GMGN mentah dengan roster → posisi per wallet roster. */
export function cocokkanRoster(chain: string, roster: Map<string, AnggotaRoster>, baris: Array<Record<string, unknown>>, suplai: number | null): PosisiRoster[] {
  const per = new Map<string, PosisiRoster>();
  for (const t of baris) {
    const addr = String(t.address ?? t.account_address ?? "");
    if (!addr) continue;
    const r = roster.get(norm(chain, addr));
    if (!r) continue;
    const avg = n(t.avg_cost) ?? n(t.avg_bought_price);
    const bal = n(t.amount_cur) ?? n(t.balance);
    const lama = per.get(r.wallet);
    const p: PosisiRoster = {
      nama: r.nama, kategori: r.kategori, wallet: r.wallet,
      mcMasuk: avg && suplai ? avg * suplai : lama?.mcMasuk ?? null,
      beliUsd: n(t.buy_volume_cur) ?? n(t.history_bought_cost) ?? lama?.beliUsd ?? null,
      nilaiKiniUsd: n(t.usd_value) ?? lama?.nilaiKiniUsd ?? null,
      untungUsd: n(t.profit) ?? n(t.total_profit) ?? lama?.untungUsd ?? null,
      masihPegang: bal === null ? lama?.masihPegang ?? null : bal > 0,
      pernahJual: (n(t.sell_tx_count_cur) ?? 0) > 0 || (n(t.sell_volume_cur) ?? 0) > 0 || !!lama?.pernahJual,
      sejak: n(t.start_holding_at) ?? lama?.sejak ?? null,
      sumber: "gmgn",
    };
    per.set(r.wallet, p);
  }
  return [...per.values()];
}

/** FUNGSI MURNI: tingkat conviction dari wallet roster yang MASIH pegang (💎 2, 🔁 2, 🌱 1, ⚡ 0,5). */
export function nilaiConvictionRoster(pos: PosisiRoster[]): { skor: number; tingkat: "TINGGI" | "SEDANG" | "RENDAH" | "KOSONG"; nPegang: number; nJual: number; nSebagian: number } {
  let skor = 0, nPegang = 0, nJual = 0, nSebagian = 0;
  for (const p of pos) {
    if (p.masihPegang === false) { nJual++; continue; }
    if (p.pernahJual) nSebagian++;
    nPegang++;
    const k = p.kategori;
    skor += (k.includes("💎") ? 2 : 0) + (k.includes("🔁") ? 2 : 0) + (k.includes("🌱") ? 1 : 0) + (k.includes("⚡") ? 0.5 : 0) || 1;
  }
  const tingkat = !pos.length ? "KOSONG" : skor >= 4 ? "TINGGI" : skor >= 2 ? "SEDANG" : "RENDAH";
  return { skor, tingkat, nPegang, nJual, nSebagian };
}

const usd = (v: number | null) => (v === null ? "?" : Math.abs(v) >= 1e6 ? `$${(v / 1e6).toFixed(2)} jt` : Math.abs(v) >= 1e3 ? `$${(v / 1e3).toFixed(1)} rb` : `$${Math.round(v)}`);

/** FUNGSI MURNI: blok teks untuk /cek. */
export function susunBlokRoster(pos: PosisiRoster[], nRoster: number): string {
  if (!nRoster) return "⭐ Wallet bagus: roster kosong untuk chain ini";
  const c = nilaiConvictionRoster(pos);
  if (!pos.length) return `⭐ Wallet bagus: tidak ada dari ${nRoster} wallet roster di top trader/holder token ini`;
  const ikon = c.tingkat === "TINGGI" ? "🟢" : c.tingkat === "SEDANG" ? "🟡" : "⚪";
  const baris = [`⭐ Wallet bagus di dalam: ${pos.length} · conviction ${ikon} ${c.tingkat} (skor ${c.skor}) · masih pegang ${c.nPegang} (sebagian dijual ${c.nSebagian}) · keluar penuh ${c.nJual}`];
  for (const p of pos.sort((a, b) => Number(b.masihPegang) - Number(a.masihPegang) || (b.beliUsd ?? 0) - (a.beliUsd ?? 0)).slice(0, 12)) {
    const status = p.masihPegang === false ? "🔴 sudah keluar" : p.pernahJual ? "🟠 sebagian dijual" : "🟢 masih pegang";
    baris.push(`  ${p.kategori} ${p.nama}: masuk MC ${usd(p.mcMasuk)} · beli ${usd(p.beliUsd)} · kini ${usd(p.nilaiKiniUsd)} · untung ${usd(p.untungUsd)} · ${status}`);
  }
  if (c.nJual > 0 && c.nJual >= Math.ceil(pos.length / 2)) baris.push(`  ⚠️ EXIT: ${c.nJual} dari ${pos.length} wallet bagus sudah KELUAR PENUH — pertimbangkan keluar`);
  else if (c.nSebagian > 0 && c.nSebagian >= Math.ceil(pos.length / 2)) baris.push(`  🟠 ${c.nSebagian} dari ${pos.length} wallet bagus mulai ambil profit sebagian — amankan sebagian, sisanya ikuti`);
  return baris.join("\n");
}

/** Ambil data GMGN (top trader + holder 100) lalu susun blok. */
export async function blokDompetDiToken(chain: Chain, ca: string, db: Database.Database = getDb()): Promise<string> {
  const roster = rosterDompet(chain);
  if (!roster.size) return susunBlokRoster([], 0);
  const g = await import("../collectors/gmgnOpen.js");
  const [tr, ho, info] = await Promise.all([
    g.fetchTopTradersMentah(chain, ca, 100).catch(() => [] as Array<Record<string, unknown>>),
    g.fetchTopHoldersMentah(chain, ca, 100).catch(() => [] as Array<Record<string, unknown>>),
    g.fetchTokenInfo(chain, ca).catch(() => null),
  ]);
  const suplai = info && info.price && info.mcap ? info.mcap / info.price : null;
  const pos = cocokkanRoster(chain, roster, [...ho, ...tr], suplai);
  // beli roster yang terekam bot (di luar 100 teratas GMGN)
  try {
    const ada = new Set(pos.map((p) => p.wallet));
    for (const r of db.prepare("SELECT wallet, MIN(ts) t, SUM(usd) u FROM dompet_beli_alpha WHERE chain = ? AND ca = ? GROUP BY wallet").all(chain, ca) as Array<{ wallet: string; t: number; u: number | null }>) {
      const a = roster.get(norm(chain, r.wallet));
      if (!a || ada.has(a.wallet)) continue;
      pos.push({ nama: a.nama, kategori: a.kategori, wallet: a.wallet, mcMasuk: null, beliUsd: r.u, nilaiKiniUsd: null, untungUsd: null, masihPegang: null, pernahJual: false, sejak: Math.round(r.t / 1000), sumber: "bot" });
    }
  } catch { /* tabel opsional */ }
  return susunBlokRoster(pos, roster.size);
}
