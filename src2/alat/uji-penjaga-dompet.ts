// Uji murni dompet penjaga (24 Okt 2026): putuskanAlarm & susunKartuAlarm, tanpa jaringan.
import { putuskanAlarm, DOMPET_PENJAGA_AWAL, type BeliPenjaga } from "../belajar/penjagaDompet.js";
import { susunKartuAlarm } from "../cepat/pantauPenjaga.js";

let lulus = 0, gagal = 0;
const ok = (nama: string, kondisi: boolean, detail?: unknown): void => { if (kondisi) { lulus++; console.log(`  ✓ ${nama}`); } else { gagal++; console.log(`  ✗ ${nama}`, detail ?? ""); } };

const now = 1_800_000_000_000;
const M = "So1MintTestXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX";
const b = (w: string, tier: BeliPenjaga["tier"], usd: number | null, menitLalu: number, mint = M): BeliPenjaga => ({ w, tier, mint, usd, ts: now - menitLalu * 60_000, sig: `${w}${menitLalu}` });

ok("daftar awal tanpa duplikat & alamat lengkap", new Set(DOMPET_PENJAGA_AWAL.map((d) => d.w)).size === DOMPET_PENJAGA_AWAL.length && DOMPET_PENJAGA_AWAL.every((d) => d.w.length >= 32));
let a = putuskanAlarm([b("W1", "A", 500, 2), b("W2", "B", 100, 5)], now, new Map());
ok("2 penjaga A+B ≤ 10 mnt → KERUMUNAN", a.length === 1 && a[0]!.jenis === "KERUMUNAN", a);
a = putuskanAlarm([b("W1", "B", 500, 2), b("W1", "B", 100, 5)], now, new Map());
ok("dompet sama 2× → bukan kerumunan, tier B tidak memicu", a.length === 0, a);
a = putuskanAlarm([b("W1", "A", 250, 1)], now, new Map());
ok("tier A ≥ $200 sendiri → TIER_A", a.length === 1 && a[0]!.jenis === "TIER_A", a);
a = putuskanAlarm([b("W1", "A", 150, 1)], now, new Map());
ok("tier A < $200 → tidak", a.length === 0, a);
a = putuskanAlarm([b("W1", "T", 5000, 1), b("W2", "T", 5000, 2)], now, new Map());
ok("dua trader dip (T) saja → tidak", a.length === 0, a);
a = putuskanAlarm([b("W1", "A", 500, 2), b("W2", "B", 100, 15)], now, new Map());
ok("beli kedua di luar jendela 10 mnt → hanya TIER_A", a.length === 1 && a[0]!.jenis === "TIER_A", a);
a = putuskanAlarm([b("W1", "A", 500, 2), b("W2", "B", 100, 5)], now, new Map([[M, now - 30 * 60_000]]));
ok("mint sama < 2 jam sesudah alarm → tidak diulang", a.length === 0, a);
a = putuskanAlarm([b("W1", "A", 30, 2), b("W2", "B", 20, 5)], now, new Map());
ok("beli < $50 diabaikan", a.length === 0, a);
const k = susunKartuAlarm({ mint: M, jenis: "KERUMUNAN", beli: [b("WalletPanjangA1111111111111111111111111111", "A", 500, 2), b("WalletPanjangB2222222222222222222222222222", "B", 100, 5)] }, { simbol: "TES<", mcap: 52_000 });
ok("kartu memuat CA & wallet lengkap, simbol di-escape", k.includes(`<code>${M}</code>`) && k.includes("WalletPanjangA1111111111111111111111111111") && k.includes("TES&lt;") && k.includes("$52.0K"), k);

console.log(`\n${lulus} lulus, ${gagal} gagal`);
if (gagal) process.exit(1);
