// np_katalis: fitur fundamental saat masuk vs hasil → /tmp/fitur.json
const D = require("/opt/memehunter/node_modules/better-sqlite3");
const fs = require("fs");
const db = new D("/opt/memehunter/data/hunter.db", { readonly: true });
const pos = db.prepare("SELECT * FROM riset_np_kertas WHERE arm='np_katalis' AND status IN ('tutup','aktif')").all();
const kt = db.prepare("SELECT * FROM katalis_token WHERE ca = ?");
const kl = db.prepare("SELECT id,kunci,tokoh,n_token,pemimpin_ca,pemimpin_mc,pertama_pada,terdeteksi_pada,hasil_json,chain FROM katalis_klaster WHERE id = ?");
const kl2 = db.prepare("SELECT id,kunci,tokoh,n_token,pemimpin_ca,pemimpin_mc,pertama_pada,terdeteksi_pada,hasil_json,chain FROM katalis_klaster WHERE pemimpin_ca = ? ORDER BY id DESC LIMIT 1");
const np = db.prepare("SELECT symbol,name,mc,vol1h,holders,top10,bundler,rug,sniper,smart,renowned,dev_hold,tw_token_count,twitter,website,telegram,launchpad,creator,gerbang_lolos,skor FROM riset_np WHERE ca = ?");
const xr = db.prepare("SELECT sumber,pada,status,hasil_json FROM x_riset_antre WHERE ca = ? ORDER BY id LIMIT 1");
const out = [];
for (const p of pos) {
  const t = kt.get(p.ca) || null;
  const k = (t && t.klaster_id ? kl.get(t.klaster_id) : null) || kl2.get(p.ca) || null;
  let hasil = null; try { hasil = k && k.hasil_json ? JSON.parse(k.hasil_json) : null; } catch {}
  const x = xr.get(p.ca) || null;
  let xh = null; try { xh = x && x.hasil_json ? JSON.parse(x.hasil_json) : null; } catch {}
  out.push({
    ca: p.ca, status: p.status, pada: p.pada, masuk: p.masuk_pada, modal: p.modal_usd, hasil: p.hasil_usd, puncak_x: p.puncak_x, alasan: p.alasan_keluar || p.alasan,
    tok: t ? { simbol: t.simbol, lahir: t.lahir, mc: t.mc_saat_deteksi, vol: t.volume, h0: t.holder_awal, h1: t.holder_terakhir, tw: t.twitter, lp: t.launchpad, creator: t.creator, kunci: t.kunci } : null,
    kl: k ? { kunci: k.kunci, tokoh: k.tokoh, n: k.n_token, pmc: k.pemimpin_mc, t0: k.pertama_pada, td: k.terdeteksi_pada, hasil: hasil ? JSON.stringify(hasil).slice(0, 400) : null } : null,
    np: np.get(p.ca) || null,
    x: x ? { sumber: x.sumber, pada: x.pada, status: x.status, hasil: xh ? JSON.stringify(xh).slice(0, 500) : null } : null,
  });
}
fs.writeFileSync("/tmp/fitur.json", JSON.stringify(out));
console.log("posisi", out.length, "dg tok", out.filter((o) => o.tok).length, "dg klaster", out.filter((o) => o.kl).length, "dg np", out.filter((o) => o.np).length, "dg x", out.filter((o) => o.x).length);
