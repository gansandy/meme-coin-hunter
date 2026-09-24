// Baca saja: semesta holdout runner-dip (praregistrasi c62cda1). Keluaran JSON ke stdout.
const d = require("/opt/memehunter/node_modules/better-sqlite3")("/opt/memehunter/data/hunter.db", { readonly: true });
const A = Date.parse("2026-09-17T08:30:00+07:00"), B = Date.parse("2026-09-21T13:00:00+07:00");
// runner: call >= $1 jt PERTAMA (mcap, 1-20 jt), sama dengan catatSinyalRunnerTick
const cand = d.prepare(`SELECT id, ca, pada, mc_teks, caller FROM buku_call WHERE chain = 'solana' AND mc_jenis = 'mcap' AND mc_teks BETWEEN 1000000 AND 20000000
  AND pada BETWEEN ? AND ? ORDER BY id`).all(A, B);
const sebelum = d.prepare("SELECT 1 FROM buku_call WHERE ca = ? AND chain = 'solana' AND mc_jenis = 'mcap' AND mc_teks >= 1000000 AND id < ? LIMIT 1");
const runner = [], lihat = new Set();
for (const c of cand) {
  if (!c.ca || c.ca.startsWith("0x") || lihat.has(c.ca)) continue;
  if (sebelum.get(c.ca, c.id)) { lihat.add(c.ca); continue; }
  lihat.add(c.ca); runner.push([c.ca, c.pada, c.mc_teks, c.caller]);
}
// pembanding as-of: call PERTAMA (MC apa pun, mcap) jatuh di $200K-$1 jt, dalam periode yang sama
const pertama = d.prepare(`SELECT b.ca, b.pada, b.mc_teks, b.caller FROM buku_call b WHERE b.chain = 'solana' AND b.mc_jenis = 'mcap' AND b.pada BETWEEN ? AND ?
  AND b.mc_teks >= 200000 AND b.mc_teks < 1000000 AND NOT EXISTS (SELECT 1 FROM buku_call c WHERE c.ca = b.ca AND c.chain = 'solana' AND c.id < b.id)`).all(A, B);
const asof = [], l2 = new Set();
for (const c of pertama) { if (!c.ca.startsWith("0x") && !l2.has(c.ca)) { l2.add(c.ca); asof.push([c.ca, c.pada, c.mc_teks, c.caller]); } }
console.log(JSON.stringify({ A, B, runner, asof }));
