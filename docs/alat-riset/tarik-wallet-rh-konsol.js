// READ-ONLY DevTools Console script — jalankan di tab https://gmgn.ai yang sudah login.
// Menarik histori 14 hari + candle 1m + penyalin detik-sama untuk wallet Robinhood, lalu auto-download JSON.
(async () => {
  const WALLET = "0x20b3c9938d5f01c0efaf16d83e7c24a9a4fde71d".toLowerCase(); // broke
  const CHAIN = "robinhood";
  const DAYS = 14;
  const MAX_TOK = 80;
  const sl = (ms) => new Promise((r) => setTimeout(r, ms));
  const gj = async (u) => {
    for (let i = 0; i < 5; i++) {
      try {
        const res = await fetch(u);
        const t = await res.text();
        if (t[0] === "{") return JSON.parse(t);
      } catch (e) {}
      await sl(2000 * (i + 1));
    }
    throw new Error("rate_limit_or_fetch_fail");
  };

  console.log("[MCH] Mulai tarik 14 hari wallet", WALLET);
  const nowSec = Math.floor(Date.now() / 1000);
  const since = nowSec - DAYS * 86400;
  let acts = [], cursor = "";
  for (let p = 0; p < 40; p++) {
    const u = `/vas/api/v1/wallet_activity/${CHAIN}?type=buy&type=sell&type=transferOut&wallet=${WALLET}&limit=50${cursor ? "&cursor=" + encodeURIComponent(cursor) : ""}`;
    const j = await gj(u);
    const list = j?.data?.activities || [];
    acts.push(...list);
    cursor = j?.data?.next || "";
    if (!cursor || !list.length || list[list.length - 1].timestamp < since - 86400) break;
    await sl(350);
  }
  console.log("[MCH] Total aktivitas:", acts.length);

  const byCa = new Map();
  for (const x of acts) {
    const ca = (x?.token?.address || "").toLowerCase();
    if (!ca || ca === "0x0000000000000000000000000000000000000000") continue;
    if (!byCa.has(ca)) byCa.set(ca, []);
    byCa.get(ca).push(x);
  }
  const toks = [...byCa.entries()]
    .map(([ca, v]) => {
      v.sort((a, b) => a.timestamp - b.timestamp);
      return { ca, v, b0: v.find((x) => x.event_type === "buy") };
    })
    .filter((o) => o.b0 && o.b0.timestamp >= since && o.b0.timestamp < nowSec - 1800)
    .sort((a, b) => b.b0.timestamp - a.b0.timestamp)
    .slice(0, MAX_TOK);

  console.log("[MCH] Token kandidat 14 hari:", toks.length);
  const entries = [], skipped = [];
  for (let i = 0; i < toks.length; i++) {
    const o = toks[i];
    const sym = o.b0?.token?.symbol || o.ca.slice(0, 8);
    try {
      const t0 = o.b0.timestamp;
      const pL = +o.b0.price_usd;
      if (!(pL > 0)) { skipped.push({ ca: o.ca, s: sym, reason: "no_buy_price" }); continue; }
      const r = await gj(`/vas/api/v1/token_trades/${CHAIN}/${o.ca}?limit=100&from=${t0}&to=${t0 + 2}`).catch(() => null);
      const hist = (r?.data?.history || []).filter((y) => y.event === "buy");
      const others = hist.filter((y) => (y.maker || "").toLowerCase() !== WALLET && +y.price_usd > 0 && +y.price_usd < pL * 5);
      const km = await gj(`/api/v1/token_candles/${CHAIN}/${o.ca}?resolution=1m&from=${(t0 - 60) * 1000}&to=${Math.min(Date.now(), (t0 + 86400) * 1000)}&limit=1000`);
      const c = (km?.data?.list || []).map((k) => [k.time / 1000, +k.high, +k.low, +k.close, +(k.volume || 0)]);
      const ti = await gj(`/api/v1/token_info/${CHAIN}/${o.ca}`).catch(() => null);
      const sup = +(ti?.data?.total_supply || 1e9);
      const close0 = (c.find((k) => k[0] >= t0) || [0, 0, 0, pL])[3];
      const Ee = Math.max(pL, close0, ...others.map((y) => +y.price_usd)) * 1.01;
      if (c.length < 3) { skipped.push({ ca: o.ca, s: sym, reason: "few_candles_" + c.length }); continue; }
      entries.push({
        s: sym, ca: o.ca, t0, leaderEntry: pL, E: Ee, mc: pL * sup, sup,
        age: ti?.data?.creation_timestamp ? t0 - ti.data.creation_timestamp : null,
        dUsd: +o.b0.cost_usd || 0, nCp: others.length,
        c, ev: o.v.map((x) => [x.timestamp, x.event_type, +x.token_amount, +x.price_usd])
      });
      if ((i + 1) % 10 === 0 || i + 1 === toks.length) console.log(`[MCH] Progres ${i + 1}/${toks.length} (ok: ${entries.length}, skip: ${skipped.length})`);
    } catch (e) {
      skipped.push({ ca: o.ca, s: sym, reason: String(e?.message || e) });
    }
    await sl(400);
  }
  entries.sort((a, b) => a.t0 - b.t0);
  const payload = { wallet: WALLET, chain: CHAIN, fetchedAt: Date.now(), nowSec, since, entries, skipped };
  const blob = new Blob([JSON.stringify(payload)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "broke-14d-raw.json";
  a.click();
  console.log("[MCH] SELESAI! File broke-14d-raw.json sudah diunduh.", { ok: entries.length, skipped: skipped.length });
})();
