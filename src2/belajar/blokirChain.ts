// ⛔ BLOKIR TRADER PER CHAIN (13 Okt 2026, boss: "yang trader rugi besar di chain tertentu ga boleh jadi signal … di chain itu").
// Sumber daftar: config uji.handleBlokirChain (diisi dari untung-rugi terealisasi GMGN per wallet trader inti, rugi > $10K di chain itu).
// Dipakai jalur kartu yang TIDAK lewat alertFomo (degentape/top tier, tape konfluensi, conviction).
import { getConfig } from "../config.js";

export function diblokirDiChain(handle: string, chain: string | null | undefined): boolean {
  if (!chain) return false;
  const d = getConfig().uji.handleBlokirChain[chain] ?? [];
  const h = handle.replace(/^@/, "").toLowerCase();
  return d.some((x) => x.toLowerCase() === h);
}
