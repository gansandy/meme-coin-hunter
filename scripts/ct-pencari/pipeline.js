// PIPELINE PENCARI WALLET COPY TRADE (14 Okt 2026) — dijalankan di tab gmgn.ai ber-login (browser bawaan laptop) oleh tugas terjadwal
// ct-pencari. Hanya MEMBACA GMGN web (wallet_activity + token_candles 1 dtk); tidak ada klik/trade.
// Pakai: tempel isi berkas ini ke javascript_tool, lalu `ctMulai([{wallet, sumber, handle}, ...])`; pantau `window.__ct2.status`;
// hasil di `window.__ct2.hasil` (array HasilCt untuk alat/ct-kandidat.ts masuk).
// Metode = studi 9LXWa7V3AE15VfBupcx5gDts2ix3Y9NzbcKZKjkkq6hV: penyalin $5 masuk 3 dtk sesudah wallet, harga = max(lilin, harga wallet)
// + slip 2 %, fee 1 %/tx + gas $0,01, SL dulu bila satu lilin; 3 periode × 5 hari; lolos = untung semua periode & tanpa 2 terbaik > 0.
(() => {
  const HARI = 86400, PERIODE = 3, LEBAR = 5;
  const tidur = (ms) => new Promise((r) => setTimeout(r, ms));
  const sim = (t, c, o) => {
    if (!c || !c.length) return null;
    const t0 = t.buys[0].t, d = o.d, MOD = 5, SLIP = 0.02, FEE = 0.01, GAS = 0.01;
    let pk = null; for (const x of c) { if (x[0] <= t0 + d) pk = x[4]; else break; }
    if (pk === null) pk = t.buys[0].p;
    const pM = Math.max(pk, t.buys[0].p) * (1 + SLIP);
    let sisa = 1, kas = -GAS - MOD * FEE;
    const jual = (fr, p) => { fr = Math.min(fr, sisa); if (fr <= 0) return; kas += MOD * fr * (p / pM) * (1 - FEE) - GAS; sisa -= fr; };
    let peg = 0; const ev = [...t.buys.map((b) => ({ t: b.t, j: "b", a: b.amt })), ...t.sells.map((s) => ({ t: s.t, j: "s", a: s.amt, p: s.p }))].sort((a, b) => a.t - b.t || (a.j === "b" ? -1 : 1));
    const cp = []; for (const e of ev) { if (e.j === "b") peg += e.a; else { const fr = peg > 0 ? Math.min(1, e.a / peg) : 1; peg -= e.a; if (e.t > t0 + d) cp.push({ t: e.t, fr, p: e.p }); } }
    const tps = o.tp.map((x) => ({ x: 1 + x[0] / 100, p: x[1] / 100, k: 0 })); const sl = o.sl != null ? 1 + o.sl / 100 : null; let ci = 0;
    for (const x of c) {
      if (x[0] <= t0 + d) continue; if (sisa <= 1e-9) break;
      if (o.copy) while (ci < cp.length && cp[ci].t <= x[0]) { jual(cp[ci].fr * sisa, cp[ci].p * (1 - SLIP)); ci++; }
      if (sisa <= 1e-9) break;
      const lo = x[3] / pM, hi = x[2] / pM, op = x[1] / pM;
      if (sl && lo <= sl) { jual(sisa, Math.min(sl, op) * pM * (1 - SLIP)); break; }
      for (const tp of tps) if (!tp.k && hi >= tp.x) { tp.k = 1; jual(tp.p, tp.x * pM * (1 - SLIP)); }
    }
    if (o.copy) while (ci < cp.length && sisa > 1e-9) { jual(cp[ci].fr * sisa, cp[ci].p * (1 - SLIP)); ci++; }
    const mark = sisa > 1e-9 ? MOD * sisa * (c[c.length - 1][4] / pM) * (1 - FEE) : 0;
    return kas + mark - MOD;
  };
  const PENGATURAN = {
    "MC Max 30K · Copy Sell + SL −20 %": { mc: 3e4, tp: [], sl: -20, copy: true },
    "MC Max 30K · Copy Sell": { mc: 3e4, tp: [], sl: null, copy: true },
    "MC Max 10K · Copy Sell + SL −20 %": { mc: 1e4, tp: [], sl: -20, copy: true },
    "MC Max 30K · TP 50 % jual 50 + TP 300 % · SL −25 %": { mc: 3e4, tp: [[50, 50], [300, 100]], sl: -25, copy: true },
    "Semua MC · Copy Sell + SL −20 %": { mc: Infinity, tp: [], sl: -20, copy: true },
    "Semua MC · TP 100 % jual 50 + Copy Sell · SL −30 %": { mc: Infinity, tp: [[100, 50]], sl: -30, copy: true },
  };
  async function aktivitas(wallet, batas, maksHal = 400) {
    let all = [], cur = "";
    for (let i = 0; i < maksHal; i++) {
      try {
        const r = await fetch(`/vas/api/v1/wallet_activity/sol?type=buy&type=sell&wallet=${wallet}&limit=50${cur ? "&cursor=" + cur : ""}`);
        if (!r.ok) { await tidur(5000); continue; }
        const j = await r.json(); const a = j.data?.activities || []; all.push(...a); cur = j.data?.next;
        if (!cur || !a.length || a.at(-1).timestamp < batas) break;
      } catch { await tidur(3000); }
      await tidur(1000);
    }
    return all;
  }
  function kelompok(all, batas) {
    const tok = new Map();
    for (const x of [...all].sort((p, q) => p.timestamp - q.timestamp)) {
      const k = x.token.address; if (!tok.has(k)) tok.set(k, { ca: k, buys: [], sells: [], pertama: x.event_type });
      const t = tok.get(k); (x.event_type === "buy" ? t.buys : t.sells).push({ t: x.timestamp, usd: +x.cost_usd, p: +x.price_usd, amt: +x.token_amount });
    }
    return [...tok.values()].filter((t) => t.pertama === "buy" && t.buys[0].t >= batas);
  }
  async function nilai(c) {
    const S = window.__ct2, now = Date.now() / 1000, batas = now - PERIODE * LEBAR * HARI;
    // prasaring murah: aktivitas 1 hari terakhir (maks 4 halaman = 200 trade) — bot / terlalu jarang dilewati sebelum menarik lilin.
    // 14 Okt: dulu 1 halaman saja → jual bertahap yang rapat (9LXWa…) terbaca "2.017 tx/hari" dan salah ditolak sebagai bot.
    S.status[c.wallet] = "prasaring";
    // 14 Okt (boss: wallet biasa, bukan primadona): tolak yang di GMGN punya Twitter ber-follower banyak / bertanda KOL / top_followed
    // 14 Okt (boss: "mickeymantled tidak layak hancur pnl"): PnL realisasi GMGN 7 hari & 30 hari WAJIB positif — dicek untuk SEMUA calon.
    try {
      const r = await fetch(`/defi/quotation/v1/smartmoney/sol/walletNew/${c.wallet}?period=7d`); const d = (await r.json()).data || {};
      const tags = d.tags || [], fans = +d.twitter_fans_num || 0, r7 = +d.realized_profit_7d || 0, r30 = +d.realized_profit_30d || 0;
      if (r7 <= 0 || r30 <= 0) return { ...c, lolos: false, alasan: `PnL GMGN rugi (realisasi 7h $${Math.round(r7)}, 30h $${Math.round(r30)})` };
      if (!c.izinkanPopuler && (fans >= 5000 || tags.includes("kol") || tags.includes("top_followed"))) return { ...c, lolos: false, alasan: `primadona GMGN (twitter ${d.twitter_username || "-"} ${fans} fans, tag ${tags.join("/")})` };
    } catch { return { ...c, lolos: false, alasan: "PnL GMGN tidak terbaca — dicoba lagi lain hari" }; }
    await tidur(800);
    const pra = (await aktivitas(c.wallet, now - HARI, 4)).slice(0, 200);
    if (pra.length < 10) return { ...c, lolos: false, alasan: `aktivitas 24 j terlalu sedikit (${pra.length})` };
    // < 200 trade = seluruh 24 j terbaca → laju = jumlah itu; 200 penuh = laju dari rentang waktunya (bot tampak ribuan/hari)
    const perHariTx = pra.length < 200 ? pra.length : 200 / Math.max((pra[0].timestamp - pra.at(-1).timestamp) / HARI, 0.01);
    if (perHariTx > 600) return { ...c, lolos: false, alasan: `kemungkinan bot (${Math.round(perHariTx)} tx/hari)` };
    S.status[c.wallet] = "aktivitas";
    const all = await aktivitas(c.wallet, batas);
    const T = kelompok(all, batas);
    if (T.length < 30) return { ...c, lolos: false, alasan: `token 15 hari terlalu sedikit (${T.length})` };
    const lilin = {}; let i = 0;
    for (const t of T) {
      const t0 = t.buys[0].t;
      if (t.buys[0].p * 1e9 < 1e5) {
        try { const r = await fetch(`/api/v1/token_candles/sol/${t.ca}?resolution=1s&from=${(t0 - 60) * 1000}&to=${(t0 + 1800) * 1000}&limit=1000`);
          lilin[t.ca] = ((await r.json()).data?.list || []).map((z) => [z.time / 1000, +z.open, +z.high, +z.low, +z.close]); } catch { /* lewati */ }
        await tidur(650);
      }
      S.status[c.wallet] = `lilin ${++i}/${T.length}`;
    }
    let terbaik = null;
    for (const [nama, o] of Object.entries(PENGATURAN)) {
      const periode = [];
      for (let p = 0; p < PERIODE; p++) {
        const b = now - (p + 1) * LEBAR * HARI, a = now - p * LEBAR * HARI;
        const v = T.filter((t) => t.buys[0].t >= b && t.buys[0].t < a && t.buys[0].p * 1e9 < o.mc);
        const xs = []; for (const t of v) { const x = sim(t, lilin[t.ca], { ...o, d: 3 }); if (x != null) xs.push(x); }
        xs.sort((x, y) => y - x); const tot = xs.reduce((s, x) => s + x, 0);
        periode.push({ label: new Date(b * 1000 + 7 * 3600e3).toISOString().slice(5, 10) + "→" + new Date(a * 1000 + 7 * 3600e3).toISOString().slice(5, 10), n: xs.length, tot: +tot.toFixed(1), tanpa2: +(tot - xs.slice(0, 2).reduce((s, x) => s + x, 0)).toFixed(1) });
      }
      const sah = periode.every((q) => q.n >= 15);
      const skor = sah ? Math.min(...periode.map((q) => q.tanpa2 / q.n)) : -Infinity;
      if (!terbaik || skor > terbaik.skor) terbaik = { nama, skor, periode, lolos: sah && periode.every((q) => q.tot > 0 && q.tanpa2 > 0) };
    }
    let b = 0, s = 0; for (const t of T) { b += t.buys.reduce((x, y) => x + y.usd, 0); s += t.sells.reduce((x, y) => x + y.usd, 0); }
    const hold = T.filter((t) => t.sells.length).map((t) => t.sells[0].t - t.buys[0].t).sort((x, y) => x - y);
    const mc = T.map((t) => t.buys[0].p * 1e9).sort((x, y) => x - y);
    return { ...c, chain: "solana", lolos: !!terbaik?.lolos, skor: Number.isFinite(terbaik?.skor) ? +terbaik.skor.toFixed(3) : null, pengaturan: terbaik?.nama ?? null,
      alasan: terbaik?.lolos ? null : "tidak untung di semua periode / tanpa 2 terbaik",
      ringkas: { periode: terbaik?.periode ?? [], posPerHari: +(T.length / (PERIODE * LEBAR)).toFixed(1), dompetPct: b > 0 ? +((s / b - 1) * 100).toFixed(1) : null,
        mcMedian: Math.round(mc[Math.floor(mc.length / 2)] || 0), pegangMenit: hold.length ? Math.round(hold[Math.floor(hold.length / 2)] / 60) : null } };
  }
  // SUMBER CALON 2 (14 Okt, boss: "cari wallet biasa … hasil trading bagus … bukan primadona"): top trader token runner (GMGN token_traders,
  // urut profit). Ambil yang untung, TANPA twitter, bukan kol/sniper/bundler/suspicious; utamakan yang untung di ≥ 2 runner (pola 9LXWa).
  // Lalu saring tingkat wallet (walletNew 7d/30d): realisasi 30 hari > 0, beli 7 hari 20–700, fans < 5000, bukan tag kol/top_followed.
  window.ctCariRunner = (cas, maks = 5) => {
    window.__ctCari = { status: "mulai", calon: [], selesai: false };
    (async () => {
      const per = new Map(); let i = 0;
      for (const ca of cas) {
        try {
          const r = await fetch(`/vas/api/v1/token_traders/sol/${ca}?limit=100&orderby=profit&direction=desc`);
          const l = (await r.json()).data?.list || [];
          for (const x of l) {
            const tags = [...(x.tags || []), ...(x.maker_token_tags || [])];
            if (!(x.realized_profit > 200) || x.twitter_username || x.is_suspicious || x.addr_type !== 0) continue;
            if (tags.some((t) => /kol|sniper|bundler|dev|rat|transfer_in/.test(t))) continue;
            if (!(x.history_bought_cost >= 100) || x.transfer_in) continue;
            const e = per.get(x.address) ?? { n: 0, profit: 0 }; e.n++; e.profit += x.realized_profit; per.set(x.address, e);
          }
        } catch { /* lewati */ }
        window.__ctCari.status = `runner ${++i}/${cas.length}, wallet ${per.size}`;
        await tidur(900);
      }
      const urut = [...per].filter(([, e]) => e.n >= 2).sort((a, b) => b[1].n - a[1].n || b[1].profit - a[1].profit).slice(0, 40);
      for (const [w, e] of urut) {
        if (window.__ctCari.calon.length >= maks) break;
        try {
          const d = (await (await fetch(`/defi/quotation/v1/smartmoney/sol/walletNew/${w}?period=7d`)).json()).data || {};
          const tags = d.tags || [], b7 = +d.buy_7d || 0, fans = +d.twitter_fans_num || 0;
          if ((+d.realized_profit_30d || 0) > 0 && b7 >= 20 && b7 <= 700 && fans < 5000 && !tags.includes("kol") && !tags.includes("top_followed"))
            window.__ctCari.calon.push({ wallet: w, sumber: `runner:${e.n}x untung $${Math.round(e.profit)}`, handle: null });
        } catch { /* lewati */ }
        window.__ctCari.status = `saring wallet, calon ${window.__ctCari.calon.length}`;
        await tidur(900);
      }
      window.__ctCari.selesai = true;
    })();
    return `cari dari ${cas.length} runner`;
  };
  window.ctMulai = (calon) => {
    window.__ct2 = { status: {}, hasil: [], selesai: false };
    (async () => {
      for (const c of calon) {
        try { window.__ct2.hasil.push(await nilai(c)); } catch (e) { window.__ct2.hasil.push({ ...c, lolos: false, alasan: "galat: " + String(e).slice(0, 80) }); }
        window.__ct2.status[c.wallet] = "selesai";
      }
      window.__ct2.selesai = true;
    })();
    return `mulai ${calon.length} calon`;
  };
  return "pipeline ct siap";
})();
