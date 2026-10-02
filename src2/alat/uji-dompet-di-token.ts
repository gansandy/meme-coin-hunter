// UJI WALLET BAGUS DI DALAM TOKEN (2 Okt 2026) — fungsi murni cocokkanRoster / nilaiConvictionRoster / susunBlokRoster.
import { cocokkanRoster, nilaiConvictionRoster, susunBlokRoster, type AnggotaRoster } from "../belajar/dompetDiToken.js";
let lulus = 0, gagal = 0;
const uji = (nama: string, ok: boolean, d?: unknown) => { if (ok) { lulus++; console.log(`  ✓ ${nama}`); } else { gagal++; console.log(`  ✗ ${nama}`, JSON.stringify(d)); } };
const roster = new Map<string, AnggotaRoster>([
  ["0xaaa", { chain: "bsc", wallet: "0xAAA", nama: "paus", kategori: "🔁💎" }],
  ["0xbbb", { chain: "bsc", wallet: "0xBBB", nama: "sniper", kategori: "🌱⚡" }],
]);
const baris = [
  { address: "0xAaA", avg_cost: 0.0001, amount_cur: 500, buy_volume_cur: 2000, usd_value: 3000, profit: 1000, sell_tx_count_cur: 0 },
  { address: "0xbbb", avg_cost: 0.00005, amount_cur: 0, buy_volume_cur: 500, usd_value: 0, profit: 900, sell_tx_count_cur: 3 },
  { address: "0xccc", avg_cost: 1, amount_cur: 1 },
];
const pos = cocokkanRoster("bsc", roster, baris, 1e9);
uji("hanya wallet roster yang dicocokkan (huruf besar/kecil EVM)", pos.length === 2, pos);
uji("MC masuk = avg_cost × suplai", pos.find((p) => p.nama === "paus")?.mcMasuk === 100_000, pos);
uji("sniper sudah keluar (saldo 0)", pos.find((p) => p.nama === "sniper")?.masihPegang === false);
const c = nilaiConvictionRoster(pos);
uji("conviction: paus 🔁💎 masih pegang → skor 4 TINGGI, 1 sudah jual", c.skor === 4 && c.tingkat === "TINGGI" && c.nJual === 1 && c.nSebagian === 0, c);
const t = susunBlokRoster(pos, 2);
uji("blok memuat status & tanda exit", /masih pegang/.test(t) && /sudah keluar/.test(t) && /EXIT/.test(t), t);
uji("roster kosong → pesan jelas", /roster kosong/.test(susunBlokRoster([], 0)));
console.log(`${lulus} lulus, ${gagal} gagal`);
process.exit(gagal ? 1 : 0);
