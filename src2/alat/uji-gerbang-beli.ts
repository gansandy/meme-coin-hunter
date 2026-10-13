// UJI 🚪 GERBANG BELI (13 Okt 2026) — npx tsx src2/alat/uji-gerbang-beli.ts
import { gerbangBeli, tandaiKartu, _resetGerbangUntukUji } from "../belajar/gerbangBeli.js";

let lulus = 0, gagal = 0;
const ok = (n: string, c: boolean, d?: unknown) => { if (c) { lulus++; console.log("  ✓", n); } else { gagal++; console.log("  ✗", n, d ?? ""); } };
const HP = { beli: 6, jual: 1, penjualLuar: 1, honeypot: true };
const deps = (o: { blok?: boolean; saldo?: bigint | null; hp?: typeof HP | null } = {}) => ({
  diblokir: () => !!o.blok, saldoSolana: async () => (o.saldo === undefined ? 5n : o.saldo), honeypot: async () => (o.hp === undefined ? null : o.hp),
});
const T = 1_800_000_000_000;

_resetGerbangUntukUji();
ok("trader diblokir di chain → tolak", !(await gerbangBeli({ chain: "solana", ca: "A", handle: "x" }, T, deps({ blok: true }))).lolos);
_resetGerbangUntukUji();
const spam = await gerbangBeli({ chain: "solana", ca: "B", handle: "pr6spr", wallets: ["W"], sumber: "degentape" }, T, deps({ saldo: 0n }));
ok("Solana degentape saldo 0 → tolak 'bukan beli on-chain'", !spam.lolos && spam.alasan === "bukan beli on-chain", spam);
_resetGerbangUntukUji();
ok("Solana alert copyfomo saldo 0 → TIDAK ditolak (trader bisa sudah jual)", (await gerbangBeli({ chain: "solana", ca: "C", handle: "y", wallets: ["W"], sumber: "copyfomo" }, T, deps({ saldo: 0n }))).lolos);
_resetGerbangUntukUji();
ok("saldo tak terbaca (null) → tidak ditolak", (await gerbangBeli({ chain: "solana", ca: "D", wallets: ["W"], sumber: "degentape" }, T, deps({ saldo: null }))).lolos);
_resetGerbangUntukUji();
const hp = await gerbangBeli({ chain: "robinhood", ca: "0xE" }, T, deps({ hp: HP }));
ok("honeypot RH → lolos bertanda", hp.lolos && !!hp.honeypot);
ok("kartu honeypot: baris 🚫 sesudah judul", tandaiKartu("JUDUL\nisi", hp).split("\n")[1]!.includes("HONEYPOT?"));
ok("kartu aman tidak berubah", tandaiKartu("JUDUL\nisi", { lolos: true, alasan: null, honeypot: null }) === "JUDUL\nisi");
console.log(`\n${lulus} lulus, ${gagal} gagal`);
if (gagal) process.exit(1);
