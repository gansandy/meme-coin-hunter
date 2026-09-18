#!/usr/bin/env node
// ============================================================================================================
// EFEK JAM — statistik DESKRIPTIF hasil per pita jam WIB. BUKAN gerbang, BUKAN aturan.
//
// Latar: pemilik grup MEMEBADI berkata "kalau siang begini nggak ada token bagus". Kalimat itu adalah
// HIPOTESIS orang lain; tugas kita hanya memeriksa apakah pola yang sama terlihat di data KITA SENDIRI,
// dengan n yang dicetak apa adanya. Tidak ada satu pun keputusan bot yang memakai keluaran skrip ini.
//
// Aturan pengukuran (sama dengan aturan kejujuran sumber luar, docs/riset/sumber-badi.md §2):
//   • Dasar ukur = `mcap_usd` yang tercatat DI ALERT ITU SENDIRI (as-of), bukan harga hari ini.
//   • `null`, bukan `0`: alert yang tokennya tidak pernah kita potret, atau yang jendelanya belum lewat,
//     TIDAK masuk penyebut — tidak pernah dibulatkan menjadi "tidak naik" / "tidak rug".
//   • Hit ≥2× diukur pada 24 jam; rug pada 7 hari = mcap minimum ≤ 10 % dasar (drawdown ≥ −90 %).
//   • Dedup episode token (chain:ca:ember 6 jam): satu token yang di-spam 30 alert tidak boleh membuat
//     satu pita terlihat bagus/jelek sendirian. Angka utama = level EPISODE; level alert dicetak sebagai
//     pembanding.
//   • Pita jam memakai jam WIB (UTC+7) dari waktu ALERT.
//
// Hanya-baca. Jalankan: node src2/alat/efek-jam.cjs [--db=data/hunter.db] [--hari=15] [--json=out.json]
// ============================================================================================================
const path = require("path");
const fs = require("fs");

const arg = (nama, jatuh) => {
  const p = process.argv.find((a) => a.startsWith(`--${nama}=`));
  return p ? p.slice(nama.length + 3) : jatuh;
};

const JAM = 3600_000;
const WIB = 7 * JAM;
const PITA = [
  { nama: "00–06", dari: 0, sampai: 6 },
  { nama: "06–12", dari: 6, sampai: 12 },
  { nama: "12–18", dari: 12, sampai: 18 },
  { nama: "18–24", dari: 18, sampai: 24 },
];

function pitaDari(ms) {
  const jamWib = Math.floor(((ms + WIB) % 86_400_000) / JAM);
  return PITA.find((p) => jamWib >= p.dari && jamWib < p.sampai).nama;
}

function main() {
  const dbPath = arg("db", path.join(process.cwd(), "data", "hunter.db"));
  const hari = Number(arg("hari", "15"));
  const Database = require("better-sqlite3");
  const db = new Database(dbPath, { readonly: true });
  const now = Number(arg("now", String(Date.now())));
  const mulai = now - hari * 24 * JAM;

  // ── 1. semesta alert KOL BELI, dipetakan ke token yang benar-benar kita potret ──────────────────────────
  const alert = db
    .prepare(
      `SELECT k.pada, k.handle, k.chain, k.ca, k.mcap_usd dasar, t.id token_id
         FROM kol_alert k
         JOIN tokens t ON t.chain = k.chain AND lower(t.address) = lower(k.ca)
        WHERE k.arah = 'beli' AND k.pada >= ? AND k.pada <= ? AND k.mcap_usd > 0
        ORDER BY k.pada`,
    )
    .all(mulai, now);

  const puncakMin = db.prepare(
    `SELECT max(mcap_usd) hi, min(mcap_usd) lo, count(*) n
       FROM token_snapshots WHERE token_id = ? AND ts >= ? AND ts <= ? AND mcap_usd IS NOT NULL`,
  );

  const baris = [];
  for (const a of alert) {
    const w24 = puncakMin.get(a.token_id, a.pada, a.pada + 24 * JAM);
    const w7 = puncakMin.get(a.token_id, a.pada, a.pada + 168 * JAM);
    // matang = jendela benar-benar sudah lewat DAN kita punya bacaan di dalamnya
    const hit =
      now >= a.pada + 24 * JAM && w24 && w24.n > 0 && w24.hi != null ? w24.hi / a.dasar >= 2 : null;
    const rug =
      now >= a.pada + 168 * JAM && w7 && w7.n > 0 && w7.lo != null ? w7.lo <= a.dasar * 0.1 : null;
    baris.push({
      pada: a.pada,
      pita: pitaDari(a.pada),
      handle: a.handle,
      episode: `${a.chain}:${String(a.ca).toLowerCase()}:${Math.floor(a.pada / (6 * JAM))}`,
      hit,
      rug,
      kelipatan: w24 && w24.hi != null ? w24.hi / a.dasar : null,
    });
  }

  // ── 2. dedup ke EPISODE token (alert pertama di tiap episode menang) ────────────────────────────────────
  const perEpisode = new Map();
  for (const b of baris) if (!perEpisode.has(b.episode)) perEpisode.set(b.episode, b);
  const episode = [...perEpisode.values()];

  const ringkas = (rows) => {
    const out = {};
    for (const p of PITA) {
      const sub = rows.filter((r) => r.pita === p.nama);
      const hitTerukur = sub.filter((r) => r.hit !== null);
      const rugTerukur = sub.filter((r) => r.rug !== null);
      out[p.nama] = {
        n: sub.length,
        nHit: hitTerukur.length,
        hitPct: hitTerukur.length ? (100 * hitTerukur.filter((r) => r.hit).length) / hitTerukur.length : null,
        nRug: rugTerukur.length,
        rugPct: rugTerukur.length ? (100 * rugTerukur.filter((r) => r.rug).length) / rugTerukur.length : null,
      };
    }
    const semuaHit = rows.filter((r) => r.hit !== null);
    const semuaRug = rows.filter((r) => r.rug !== null);
    out.SEMUA = {
      n: rows.length,
      nHit: semuaHit.length,
      hitPct: semuaHit.length ? (100 * semuaHit.filter((r) => r.hit).length) / semuaHit.length : null,
      nRug: semuaRug.length,
      rugPct: semuaRug.length ? (100 * semuaRug.filter((r) => r.rug).length) / semuaRug.length : null,
    };
    return out;
  };

  // ── 3. semesta30 (token semesta harian, bukan alert) ───────────────────────────────────────────────────
  let sem = null;
  try {
    const rows = db
      .prepare(
        `SELECT masuk_pada pada, harga_masuk, puncak_24j FROM semesta30
          WHERE masuk_pada >= ? AND masuk_pada <= ?`,
      )
      .all(mulai, now);
    sem = ringkas(
      rows.map((r) => ({
        pita: pitaDari(r.pada),
        hit:
          now >= r.pada + 24 * JAM && r.puncak_24j != null && r.harga_masuk > 0
            ? r.puncak_24j / r.harga_masuk >= 2
            : null,
        rug: null,
      })),
    );
  } catch (e) {
    sem = { catatan: String(e).slice(0, 120) };
  }

  const hasil = {
    dibuat: new Date(now).toISOString(),
    hari,
    sumber: "kol_alert arah=beli × tokens × token_snapshots (hanya-baca)",
    alertLevel: ringkas(baris),
    episodeLevel: ringkas(episode),
    semesta30: sem,
    catatan:
      "Deskriptif. Tidak dipakai keputusan mana pun. null = belum matang / tidak ada snapshot, tidak pernah dibaca sebagai 0.",
  };

  // lift pita terhadap rata-rata SEMUA (episode level) — dipakai untuk memutuskan layak/tidak didaftarkan
  const dasarHit = hasil.episodeLevel.SEMUA.hitPct;
  hasil.lift = {};
  for (const p of PITA) {
    const e = hasil.episodeLevel[p.nama];
    hasil.lift[p.nama] = dasarHit && e.hitPct != null ? e.hitPct / dasarHit : null;
  }

  const out = arg("json", "");
  if (out) fs.writeFileSync(out, JSON.stringify(hasil, null, 2));
  console.log(JSON.stringify(hasil, null, 2));
}

main();
