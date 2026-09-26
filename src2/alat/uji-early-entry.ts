// UJI EMPAT CEK ENTRY EARLY (26 Sep 2026) — fungsi murni belajar/earlyEntry.ts. Tanpa jaringan/DB.
//   npx tsx src2/alat/uji-early-entry.ts
import { cekTigaPertama, temukanCopycat } from "../belajar/earlyEntry.js";
import type { NilaiHolder } from "../belajar/bukuCallWallet.js";

let lulus = 0, gagal = 0;
function uji(nama: string, ok: boolean, detail?: unknown) {
  if (ok) { lulus++; console.log(`  ✓ ${nama}`); } else { gagal++; console.log(`  ✗ ${nama}`, detail === undefined ? "" : JSON.stringify(detail)); }
}
const o = { feeBagiMc: 10_000, likuiditasMin: 40_000, umurMinMenit: 30 };
const bersih = { label: "bersih", alasan: [] } as unknown as NilaiHolder;
const curiga = { label: "curiga", alasan: ["saldo seragam"] } as unknown as NilaiHolder;
const dasar = { feeSol: 6, mc: 50_000, likuiditas: 45_000, umurMenit: 40, copycat: null, holder: bersih };

const ok = cekTigaPertama(dasar, o);
uji("semua lolos: fee 6 SOL ≥ 5 (MC 50k/10), liq 45k, umur 40, bukan copycat, bersih", ok.lolos123 && !ok.gagalTetap, ok);
uji("fee 4 SOL < MC/10 → gagal", !cekTigaPertama({ ...dasar, feeSol: 4 }, o).lolos123);
const tanpaFee = cekTigaPertama({ ...dasar, feeSol: null }, o);
uji("fee tak terbaca → gagal TETAP (tak terverifikasi)", !tanpaFee.lolos123 && tanpaFee.gagalTetap, tanpaFee);
const muda = cekTigaPertama({ ...dasar, umurMenit: 12 }, o);
uji("umur 12 mnt → gagal tapi BUKAN gagal tetap (bisa lolos nanti)", !muda.lolos123 && !muda.gagalTetap, muda);
uji("likuiditas 30k → gagal", !cekTigaPertama({ ...dasar, likuiditas: 30_000 }, o).lolos123);
const cc = cekTigaPertama({ ...dasar, copycat: "$X solana MC 5M lebih tua" }, o);
uji("copycat → gagal tetap", !cc.lolos123 && cc.gagalTetap, cc);
uji("distribusi curiga → gagal tetap", cekTigaPertama({ ...dasar, holder: curiga }, o).gagalTetap);
uji("copycat belum dicek (galat) → belum lolos", !cekTigaPertama({ ...dasar, copycat: undefined }, o).lolos123);

const t = { ca: "BARU111", sym: "PEPE", nama: "Pepe", mc: 50_000, lahirMs: 1_790_000_000_000 };
const pair = (addr: string, sym: string, mc: number, lahir: number, nama = sym) => ({ chainId: "solana", baseToken: { address: addr, symbol: sym, name: nama }, marketCap: mc, pairCreatedAt: lahir });
uji("asli lebih tua & besar (5M) → copycat", !!temukanCopycat([pair("ASLI", "PEPE", 5e6, t.lahirMs - 86_400_000)], t));
uji("token sama (alamat sendiri) → bukan copycat", temukanCopycat([pair("BARU111", "PEPE", 5e6, t.lahirMs - 1)], t) === null);
uji("simbol sama tapi LEBIH MUDA → bukan copycat", temukanCopycat([pair("LAIN", "PEPE", 5e6, t.lahirMs + 60_000)], t) === null);
uji("simbol sama, lebih tua tapi MC kecil (<2×) → bukan copycat", temukanCopycat([pair("LAIN", "PEPE", 80_000, t.lahirMs - 86_400_000)], t) === null);
uji("nama sama, simbol beda, asli besar → copycat", !!temukanCopycat([pair("ASLI2", "PEPECOIN", 9e6, t.lahirMs - 86_400_000, "Pepe")], t));
console.log(`${lulus} lulus, ${gagal} gagal`);
if (gagal) process.exit(1);
