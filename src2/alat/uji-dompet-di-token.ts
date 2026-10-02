// UJI WALLET BAGUS DI DALAM TOKEN (2 Okt 2026; % untung & ringkasRoster 3 Okt) — fungsi murni cocokkanRoster / nilaiConvictionRoster / ringkasRoster / susunBlokRoster.
import { cocokkanRoster, nilaiConvictionRoster, posisiBot, ringkasRoster, susunBlokRoster, type AnggotaRoster } from "../belajar/dompetDiToken.js";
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

// ── 3 Okt 2026: % untung rumus barisDariTrader, transfer-in dikeluarkan, ringkasRoster tertimbang & median ──
const roster3 = new Map<string, AnggotaRoster>([
  ["0xa01", { chain: "bsc", wallet: "0xA01", nama: "a", kategori: "💎" }],
  ["0xa02", { chain: "bsc", wallet: "0xA02", nama: "b", kategori: "🔁" }],
  ["0xa03", { chain: "bsc", wallet: "0xA03", nama: "c", kategori: "🌱" }],
  ["0xa04", { chain: "bsc", wallet: "0xA04", nama: "transfer", kategori: "⚡" }],
]);
const baris3 = [
  // modal SEUMUR posisi 1000 (siklus kini 200) & profit 500 → +50 % (dulu 500 ÷ 200 = +250 %)
  { address: "0xa01", avg_cost: 0.001, amount_cur: 933_333, history_bought_cost: 1000, buy_volume_cur: 200, profit: 500, usd_value: 1400, buy_amount_cur: 1_000_000 },
  { address: "0xa02", avg_cost: 0.002, amount_cur: 0, history_bought_cost: 3000, profit: -300, sell_tx_count_cur: 2, sell_amount_percentage: 1, buy_amount_cur: 1_500_000 },
  // tanpa profit → realized + unrealized; penjualan sebagian 40 %
  { address: "0xa03", avg_cost: 0.0005, amount_cur: 1_200_000, history_bought_cost: 1000, realized_profit: 600, unrealized_profit: 400, sell_amount_percentage: 0.4, buy_amount_cur: 2_000_000 },
  // token terutama dari TRANSFER masuk TANPA modal diketahui (100 rb dikirim vs 10 dibeli, transfer_in_cost kosong) → % tak dihitung, tak masuk agregat
  { address: "0xa04", avg_cost: 0.001, amount_cur: 100_000, history_bought_cost: 50, profit: 5000, history_transfer_in_amount: 100_000, buy_amount_cur: 10 },
];
const pos3 = cocokkanRoster("bsc", roster3, baris3, 1e9, 0.0015);
const p = (nm: string) => pos3.find((x) => x.nama === nm)!;
uji("untungPct = profit ÷ history_bought_cost (bukan buy_volume_cur siklus kini)", Math.abs((p("a").untungPct ?? 0) - 50) < 1e-9 && p("a").modalUsd === 1000 && p("a").beliUsd === 1000, p("a"));
uji("tanpa profit → realized + unrealized (+100 %); persenTerjual pecahan → 40 %; sebagian", Math.abs((p("c").untungPct ?? 0) - 100) < 1e-9 && p("c").persenTerjual === 40 && p("c").pernahJual && p("c").masihPegang === true, p("c"));
uji("kiniPct = harga ÷ avg_cost − 1 (0,0015 ÷ 0,001 → +50 %)", Math.abs((p("a").kiniPct ?? 0) - 50) < 1e-9, p("a").kiniPct);
uji("transfer-in tanpa modal: transferTanpaModal, untungPct & untungUsd null", p("transfer").transferTanpaModal === true && p("transfer").untungPct === null && p("transfer").untungUsd === null, p("transfer"));
{
  const rosterF = new Map([["0xa05", { chain: "bsc", wallet: "0xA05", nama: "fomo", kategori: "🔁" }]]);
  const pf = cocokkanRoster("bsc", rosterF, [{ address: "0xa05", amount_cur: 100_000, history_bought_cost: 0, history_transfer_in_amount: 100_000, history_transfer_in_cost: 2000, profit: 3000, buy_amount_cur: 0 }], 1e9, 0.0015)[0]!;
  uji("transfer BER-MODAL (beli Fomo via relayer, transfer_in_cost $2.000) = perolehan: modal $2.000, untung +150 %", pf.transferTanpaModal === false && pf.modalUsd === 2000 && Math.abs((pf.untungPct ?? 0) - 150) < 1e-9, pf);
}
const r3 = ringkasRoster(pos3);
uji("ringkasRoster: tertimbang Σuntung/Σmodal = (500 − 300 + 1000) ÷ 5000 = +24 %, median 50 %, transfer tidak ikut", r3.nDinilai === 3 && r3.modalUsd === 5000 && r3.untungUsd === 1200 && Math.abs((r3.untungPct ?? 0) - 24) < 1e-9 && Math.abs((r3.medianPct ?? 0) - 50) < 1e-9 && r3.nUntung === 2, r3);
uji("ringkasRoster: 4 di dalam = 2 pegang · 1 sebagian · 1 keluar; tanda null (keluar 1 < 2)", r3.nDi === 4 && r3.nPegang === 2 && r3.nSebagian === 1 && r3.nKeluar === 1 && r3.tanda === null, r3);
uji("ringkasRoster: mayoritas keluar → EXIT", ringkasRoster(pos).tanda === "EXIT" && /EXIT/.test(ringkasRoster(pos).teksTanda ?? ""));
const t3 = susunBlokRoster(pos3, 4);
uji("susunBlokRoster memuat agregat % (+24 %, median +50 %) dan % per baris (+50 %)", t3.includes("+24 %") && t3.includes("median +50 %") && t3.includes("(+50 %)") && /masih pegang/.test(t3), t3);
uji("ringkasRoster kosong → KOSONG tanpa angka", ringkasRoster([]).conviction === "KOSONG" && ringkasRoster([]).untungPct === null);

// ── 3 Okt 2026 (temuan peninjau): baris status tak diketahui (bot/alert, masihPegang null) BUKAN "pegang" ──
const bot1 = posisiBot({ chain: "bsc", wallet: "0xB01", nama: "bot1", kategori: "💎🔁" }, Date.UTC(2026, 9, 3), 100);
const bot2 = posisiBot({ chain: "bsc", wallet: "0xB02", nama: "bot2", kategori: "💎" }, Date.UTC(2026, 9, 3), 50);
const keluar = { ...p("b") }; // 🔁 saldo 0 → keluar penuh
const c4 = nilaiConvictionRoster([bot1, bot2, keluar]);
uji("2 baris bot + 1 keluar: nPegang 0, nTakTahu 2, skor 0 (dulu nPegang 2, SEDANG)", c4.nPegang === 0 && c4.nTakTahu === 2 && c4.skor === 0 && c4.tingkat === "RENDAH", c4);
const r4 = ringkasRoster([bot1, bot2, keluar]);
uji("EXIT dari status TERBACA: 1 keluar dari 1 terbaca → EXIT (dulu encer: 1 < ceil(3/2))", r4.tanda === "EXIT" && r4.nTakTahu === 2 && r4.nPegang === 0 && r4.nKeluar === 1, r4);
const r5 = ringkasRoster([p("a"), bot1]);
uji("1 pegang GMGN + 1 bot: nPegang 1, nTakTahu 1, conviction hanya dari yang pegang (💎 2 → SEDANG)", r5.nPegang === 1 && r5.nTakTahu === 1 && r5.skorConviction === 2 && r5.conviction === "SEDANG" && r5.tanda === null, r5);
const t5 = susunBlokRoster([p("a"), bot1], 2);
uji("blok /cek lama: baris bot '❔ status tak terbaca', bukan 🟢 masih pegang; agregat 'status tak terbaca 1'", /bot1: .*❔ status tak terbaca/.test(t5) && /status tak terbaca 1/.test(t5) && /masih pegang 1/.test(t5), t5);

// ── 3 Okt 2026: SATU penerapan dengan kartu Telegram (penilaiWalletTelegram.posisiDompetDiToken) — debu, status 4 nilai, floating, penilaian ──
const roster6 = new Map<string, AnggotaRoster>([
  ["0xd01", { chain: "bsc", wallet: "0xD01", nama: "debu", kategori: "💎" }],
  ["0xd02", { chain: "bsc", wallet: "0xD02", nama: "murah", kategori: "💎" }],
  ["0xd03", { chain: "bsc", wallet: "0xD03", nama: "taktahu", kategori: "💎" }],
  ["0xd04", { chain: "bsc", wallet: "0xD04", nama: "dinilai", kategori: "🔁", penilaian: { chain: "bsc", wallet: "0xd04", vonis: "UNTUNG", bagus: true, kedaluwarsa: false, dicekPada: 1, metode: "BELI-SENDIRI-2", ringkas: "untung", label: "✅ untung", ikon: "✅", angka: null, alasan: [], gagalTerakhir: null, gagalPada: null } }],
]);
const pos6 = cocokkanRoster("bsc", roster6, [
  { address: "0xd01", avg_cost: 0.001, amount_cur: 5, history_bought_amount: 1000, history_bought_cost: 1, usd_value: 50 },   // sisa 0,5 % unit → keluar
  { address: "0xd02", avg_cost: 0.001, amount_cur: 500, history_bought_amount: 1000, history_bought_cost: 1, usd_value: 0.4 }, // nilai < $1 → keluar
  { address: "0xd03", avg_cost: 0.001, history_bought_cost: 300, unrealized_profit: 80 },                                     // saldo tak terbaca
  { address: "0xd04", avg_cost: 0.001, amount_cur: 1000, history_bought_cost: 900, buy_volume_cur: 9999, unrealized_profit: 120, unrealized_pnl: 0.25, usd_value: 1020 },
], 1e9, 0.002);
const q = (nm: string) => pos6.find((x) => x.nama === nm)!;
uji("debu: sisa ≤ 1 % unit dibeli → keluar (masihPegang false, status keluar, floating null)", q("debu").masihPegang === false && q("debu").status === "keluar" && q("debu").floatingPct === null, q("debu"));
uji("debu: nilai sisa < $1 → keluar", q("murah").status === "keluar" && q("murah").masihPegang === false, q("murah"));
uji("saldo tak terbaca → status tak-tahu, masihPegang null, floating null (tidak dihitung pegang)", q("taktahu").status === "tak-tahu" && q("taktahu").masihPegang === null && q("taktahu").floatingUsd === null, q("taktahu"));
uji("pegang: modal = history_bought_cost (900, bukan buy_volume_cur 9999), floating +25 % & +$120, penilaian roster ikut", q("dinilai").modalUsd === 900 && q("dinilai").floatingPct === 25 && q("dinilai").floatingUsd === 120 && q("dinilai").status === "pegang" && q("dinilai").penilaian?.vonis === "UNTUNG", q("dinilai"));
uji("posisiBot: status tak-tahu, penilaian null bila roster tak membawanya", bot1.status === "tak-tahu" && bot1.penilaian === null, bot1);
console.log(`${lulus} lulus, ${gagal} gagal`);
process.exit(gagal ? 1 : 0);
