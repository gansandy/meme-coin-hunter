// EKSPOR DAFTAR INDUK → tracker GMGN boss (13 Okt 2026). npx tsx src2/alat/ekspor-induk-gmgn.ts > induk.json
// Keluaran JSON [{address, name, emoji, groups, chainGmgn}] untuk trader inti ★ (grup TraderInti):
//   Solana: trader diblokir di Solana DIBUANG. EVM: satu alamat dipakai lintas chain → diblokir di RH & BSC = dibuang,
//   salah satu = nama "★handle ⛔RH" / "⛔BSC". Disinkronkan Claude lewat browser (GMGN tidak bisa dari server).
import { daftarInduk } from "../belajar/daftarInduk.js";
import { diblokirDiChain } from "../belajar/blokirChain.js";

const semua = daftarInduk().filter((w) => w.asal === "inti");
// EVM: Fomo memakai banyak wallet sekali-pakai (ResellCalendar ±30 di RH) → hanya bukti kuat (fomoscan/kartu/trenches); handle tanpa
// itu: ≤ 2 wallet struk on-chain. Solana: semua.
const kuat = new Set(semua.filter((w) => w.chain !== "solana" && w.bukti !== "onchain").map((w) => w.handle.toLowerCase()));
const nOnchain = new Map<string, number>();
const induk = semua.filter((w) => {
  if (w.chain === "solana" || w.bukti !== "onchain") return true;
  const h = w.handle.toLowerCase(); if (kuat.has(h)) return false;
  const n = nOnchain.get(h) ?? 0; nOnchain.set(h, n + 1); return n < 2;
});
const evm = new Map<string, { handle: string; blok: Set<string>; chains: Set<string> }>();
const out: Array<{ address: string; name: string; emoji: string; groups: string[]; chainGmgn: string }> = [];
for (const w of induk) {
  if (w.chain === "solana") { if (!w.diblokir) out.push({ address: w.wallet, name: `★${w.handle}`, emoji: "🌈", groups: ["TraderInti"], chainGmgn: "sol" }); continue; }
  if (!["robinhood", "bsc"].includes(w.chain)) continue;
  const e = evm.get(w.wallet) ?? { handle: w.handle, blok: new Set<string>(), chains: new Set<string>() };
  e.chains.add(w.chain); if (w.diblokir) e.blok.add(w.chain);
  evm.set(w.wallet, e);
}
for (const [a, e] of evm) {
  const blokRh = diblokirDiChain(e.handle, "robinhood"), blokBsc = diblokirDiChain(e.handle, "bsc");
  if (blokRh && blokBsc) continue;
  out.push({ address: a, name: `★${e.handle}${blokRh ? " ⛔RH" : blokBsc ? " ⛔BSC" : ""}`, emoji: "🌈", groups: ["TraderInti"], chainGmgn: "bsc" });
}
console.log(JSON.stringify(out));
