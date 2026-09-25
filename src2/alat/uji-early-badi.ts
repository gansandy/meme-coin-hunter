// Uji: pilihan Badidoyo (CA grade A) masuk pemicu EARLY dan tetap lewat saringan early. npx tsx src2/alat/uji-early-badi.ts
import Database from "better-sqlite3";
import { _pakaiDbUntukUji, jalankanMigrasiKe, kvGet, kvSet } from "../db/database.js";
const d = new Database(":memory:"); jalankanMigrasiKe(d); _pakaiDbUntukUji(d);
const { earlyTick } = await import("../belajar/early.js");
let gagal = 0;
const cek = (n: string, ok: boolean, info?: unknown) => { if (!ok) gagal++; console.log(`${ok ? "✓" : "✗"} ${n}${ok ? "" : ` — ${JSON.stringify(info)}`}`); };
kvSet("early_kursor", "0"); kvSet("early_badi_kursor", "0");
const ins = d.prepare("INSERT INTO badi_pesan (pada_pesan, pada_terima, chat, chat_id, kanal, msg_id, pengirim, jenis, ca_json, teks) VALUES (?, ?, 'memebadi', '1', ?, ?, ?, 'ca-member', ?, ?)");
const CA = "2Su1mp2yxnWqUagnGAbMkF76as8wi6NZs41pPXScpump";
ins.run(Date.now(), Date.now(), "CA grade A", 1, "anggota#ba34f5", JSON.stringify([CA]), CA);
ins.run(Date.now(), Date.now(), "General", 2, "anggota#ba34f5", JSON.stringify(["So11111111111111111111111111111111111111112"]), "So11111111111111111111111111111111111111112");
const r = await earlyTick(Date.now());
cek("kursor badi maju", kvGet("early_badi_kursor") === "2", kvGet("early_badi_kursor"));
cek("hanya pilihan CA grade A yang diperiksa (1 token)", kvGet(`early_solana|${CA}`) !== null && kvGet("early_solana|So11111111111111111111111111111111111111112") === null, r);
if (gagal) { console.log(`\n${gagal} GAGAL`); process.exit(1); }
console.log("\nsemua lulus"); process.exit(0);
