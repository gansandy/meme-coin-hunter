// Uji murni agen saran alpha: npx tsx src2/alat/uji-saran-alpha.ts (tanpa jaringan, tanpa model)
import Database from "better-sqlite3";
import { bacaJawabanSaran, buatPromptSaran, formatKartuSaran, temaMomentum, type BahanSaran, type KandidatSaran } from "../belajar/saranAlpha.js";

let lulus = 0, gagal = 0;
const cek = (nama: string, ok: boolean, info = "") => { if (ok) { lulus++; console.log("  ✓", nama); } else { gagal++; console.log("  ✗", nama, info); } };

const k = (i: number, chain: string, extra: Partial<KandidatSaran> = {}): KandidatSaran => ({
  tokenId: i, simbol: `T${i}`, chain, ca: chain === "solana" ? `So1ana${"x".repeat(30)}${i}` : `0x${String(i).padStart(40, "0")}`,
  mcapUsd: 120_000 * i, liqUsd: 30_000, umurJam: 5, holder: 400, harga: 0.001,
  runner: { state: "KANDIDAT", skor: 68, hardFilter: [] }, walletQ: 55, walletAB: 3,
  thesis: { nCaller: 2, konfluensi: 2, conviction: ["abc ke-3"], callerSudahJual: 0, ringkas: "2 caller" },
  narasi: [{ pada: Date.now() - 3600e3, chat: "ggxyztrading", caller: "epik", jenis: "call", tema: "ai agent", narasi: "Token AI agent dengan produk nyata", sentimen: "positif", simbol: `T${i}`, chain }],
  sumber: ["watchlist:KANDIDAT", "conviction"], alertKol2j: { nHandle: 2, nBeli: 3 }, praSkor: 50 - i, ...extra,
});
const bahan: BahanSaran = { pada: Date.now(), meta: [], tema: [{ tema: "ai agent", n24j: 20, n6j: 9, momentum: 1.8, simbol: ["T1", "T2"], chats: ["ggxyztrading"], sentimen: { positif: 12, negatif: 2, netral: 6 } }], kandidat: [k(1, "robinhood"), k(2, "bsc"), k(3, "solana")], dibuang: [] };

// prompt memuat tema, CA, aturan
const prompt = buatPromptSaran(bahan, 5);
cek("prompt memuat tema, ketiga CA, dan aturan JSON", prompt.includes("ai agent") && prompt.includes(bahan.kandidat[0]!.ca) && prompt.includes(bahan.kandidat[2]!.ca) && prompt.includes("HANYA JSON"));

// jawaban sahih + CA karangan dibuang + ENTRY <60 → PANTAU + aksi tak dikenal dibuang
const jawab = JSON.stringify({
  narasi: [{ tema: "ai agent", status: "naik", ringkas: "Makin ramai 6 jam terakhir", token: ["$T1"] }],
  saran: [
    { ca: bahan.kandidat[0]!.ca, simbol: "T1", chain: "robinhood", aksi: "ENTRY", keyakinan: 72, alasan: "narasi naik, conviction ke-3", risiko: "mcap kecil" },
    { ca: "0xdeadbeef00000000000000000000000000000000", simbol: "FAKE", chain: "bsc", aksi: "ENTRY", keyakinan: 90, alasan: "karangan", risiko: "-" },
    { ca: bahan.kandidat[1]!.ca.toUpperCase(), simbol: "T2", chain: "bsc", aksi: "entry", keyakinan: 45, alasan: "belum kuat", risiko: "-" },
    { ca: bahan.kandidat[2]!.ca, simbol: "T3", chain: "solana", aksi: "SKIP", keyakinan: 10, alasan: "-", risiko: "-" },
  ],
  catatan: "pasar ramai",
});
const r = bacaJawabanSaran("Berikut jawabannya:\n" + jawab + "\nSelesai.", bahan.kandidat, 5)!;
cek("jawaban dengan teks pembungkus tetap terbaca", !!r && r.catatan === "pasar ramai");
cek("CA karangan dibuang, CA huruf besar tetap cocok, aksi tak dikenal dibuang → 2 saran", r.saran.length === 2 && r.saran.every((s) => s.simbol !== "FAKE"), JSON.stringify(r.saran.map((s) => s.simbol)));
cek("ENTRY keyakinan 45 diturunkan ke PANTAU", r.saran[1]!.aksi === "PANTAU" && r.saran[1]!.keyakinan === 45, JSON.stringify(r.saran[1]));
cek("ENTRY 72 tetap ENTRY dengan CA asli (bukan uppercase model)", r.saran[0]!.aksi === "ENTRY" && r.saran[0]!.ca === bahan.kandidat[0]!.ca);
cek("narasi status naik terbaca", r.narasi.length === 1 && r.narasi[0]!.status === "naik");
cek("bukan JSON → null", bacaJawabanSaran("maaf tidak bisa", bahan.kandidat, 5) === null);
cek("maksSaran dihormati", bacaJawabanSaran(jawab, bahan.kandidat, 1)!.saran.length === 1);

// kartu
const kartu = formatKartuSaran({ pada: Date.now(), model: "m", ms: 10, narasi: r.narasi, saran: r.saran, catatan: r.catatan, nKandidat: 3, gagal: null }, new Set([bahan.kandidat[0]!.ca.toLowerCase()]));
cek("kartu memuat narasi, ENTRY 🆕, CA, tautan GMGN robinhood, PANTAU", kartu.includes("📈 naik") && kartu.includes("🟢 ENTRY 72% 🆕") && kartu.includes("CA: " + bahan.kandidat[0]!.ca) && kartu.includes("gmgn.ai/robinhood/token/") && kartu.includes("👀 PANTAU"), kartu);

// temaMomentum dari DB memori
const db = new Database(":memory:");
db.prepare("CREATE TABLE narasi_pesan (id INTEGER PRIMARY KEY, pada INTEGER, tema TEXT, simbol TEXT, chat TEXT, sentimen TEXT, status TEXT, jenis TEXT)").run();
const now = Date.now();
const ins = db.prepare("INSERT INTO narasi_pesan (pada, tema, simbol, chat, sentimen, status, jenis) VALUES (?, ?, ?, ?, ?, 'ok', ?)");
for (let i = 0; i < 10; i++) ins.run(now - i * 2 * 3600e3, "AI Agent", "A" + i, "g1", i % 3 === 0 ? "positif" : "netral", "call"); // 10 pesan/20 jam, 4 dalam 6 jam (0,2,4,6 jam)
for (let i = 0; i < 5; i++) ins.run(now - i * 3600e3, "dog meta", "D", "g2", "negatif", "thesis"); // 5 pesan, semua dalam 6 jam
ins.run(now - 1000, null, "X", "g1", "netral", "call"); // tanpa tema → dibuang
ins.run(now - 1000, "AI Agent", "C", "g1", "netral", "chatter"); // chatter → tidak dihitung
for (let i = 0; i < 6; i++) ins.run(now - i * 1000, "alert beli wallet fomo", "Z" + i, "fomomulti", "positif", "call"); // umpan alert → bukan narasi
ins.run(now - 500, "politik amerika", "P", "fomomulti", "positif", "call"); // chat umpan alert → diabaikan walau temanya nyata
const tm = temaMomentum(db, now);
cek("tema tanpa tema & chatter tidak dihitung; 2 tema", tm.length === 2, JSON.stringify(tm.map((t) => t.tema)));
const ai = tm.find((t) => t.tema === "ai agent")!, dog = tm.find((t) => t.tema === "dog meta")!;
cek("ai agent: 10/24j, 4/6j, momentum 1,6; dog meta: 5/24j, 5/6j, momentum 4", ai.n24j === 10 && ai.n6j === 4 && ai.momentum === 1.6 && dog.n24j === 5 && dog.n6j === 5 && dog.momentum === 4, JSON.stringify([ai, dog]));
cek("dog meta (lebih ramai 6 jam) diurutkan lebih dulu", tm[0]!.tema === "dog meta");

console.log(`${lulus} lulus, ${gagal} gagal`);
process.exit(gagal ? 1 : 0);
