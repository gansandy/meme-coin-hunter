// Lihat order strategi GMGN (hanya membaca; bobot 1): cd /opt/memehunter && npx tsx src2/alat/uji-strategi-gmgn.ts [chain]
import { loadConfig } from "../config.js";
import { daftarStrategi } from "../dagang/gmgnTrade.js";

loadConfig();
const chains = process.argv[2] ? [process.argv[2] as "robinhood" | "bsc"] : (["robinhood", "bsc"] as const);
(async () => {
  for (const chain of chains) {
    const r = await daftarStrategi(chain);
    console.log(chain, "ok", r.ok, "http", r.http, "msg", (r.msg ?? "").slice(0, 120));
    const d = (r.data ?? {}) as { list?: Array<Record<string, unknown>> };
    for (const o of d.list ?? []) {
      const ringkas = {
        order_id: o.order_id, status: o.status, strategy_status: o.strategy_status, order_type: o.order_type, sub_order_type: o.sub_order_type, group_tag: o.group_tag,
        base_token: o.base_token, open_price: o.open_price, open_amount: o.open_amount, sell_ratio_type: o.sell_ratio_type, expire_time: o.expire_time, create_time: o.create_time,
        condition_orders: o.condition_orders, order_statistic: o.order_statistic,
      };
      console.log(JSON.stringify(ringkas, null, 1).slice(0, 3000));
      console.log("field lain:", Object.keys(o).filter((k) => !(k in ringkas)).join(", "));
    }
    if (!(d.list ?? []).length) console.log("  (tidak ada order)");
    await new Promise((x) => setTimeout(x, 1200));
  }
  process.exit(0);
})();
