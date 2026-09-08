import type { TokenFakta } from "../fakta/fakta.js";
import type { Konteks } from "./konteks.js";

// Syarat varian C ("langsung aped", uji user 3 Sep 2026): lajur EARLY, MCAP < apedUnderMcapUsd,
// smart money ≥ minSmartMoneyC. Dipakai gerbang yang punya pelonggaran khusus C
// (syaratPasar, distribusi, risikoImbalan, persona) supaya definisinya satu.
export function syaratJalurC(f: TokenFakta, k: Konteks): boolean {
  if (k.lajur !== "EARLY") return false;
  const u = k.cfg.ujiEarly;
  if (!u.aktif || u.apedUnderMcapUsd <= 0) return false;
  const mcap = Number(f.token.mcap_usd ?? 0);
  const smart = Number(f.gmgnJson.smartDegenCount ?? f.gmgn?.smartMoneyCount ?? 0);
  return mcap > 0 && mcap < u.apedUnderMcapUsd && smart >= u.minSmartMoneyC;
}
