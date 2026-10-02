import type { TokenFakta } from "../../fakta/fakta.js";
import { bacaForensikHood } from "../../belajar/hoodIntel.js";
import { pct, type Konteks } from "../konteks.js";
import { lolos, tidakTahu, tolak, type Bendera, type HasilGerbang } from "../jenis.js";

// GERBANG 3 — KEAMANAN KONTRAK
// Honeypot, pajak, mint/freeze authority, kepemilikan, LP. Sumber: GMGN (feed &
// OpenAPI) + GoPlus (otoritas kontrak EVM). Aturan "tidak tahu":
//   • tidak ada data keamanan sama sekali → TIDAK_TAHU (bukan tolak)
//   • sebagian field kosong → dinilai dengan yang ada, kekosongan dicatat
//   • LP tidak terkunci hanya ditolak bila TERBUKTI (data lengkap) dan token BUKAN
//     dari launchpad. Launchpad dikenali dari tiga sumber — field GMGN, kolom
//     `source` ("gmgn:pons_v2"), dan akhiran mint Solana ("…pump"/"…bonk") —
//     karena mengandalkan satu sumber pernah menolak 239 token (ORBIO $218rb liq).
const POLA_LAUNCHPAD = /pump|flap|four|meme|o1|bankr|bonk|moonshot|believe|pons/i;

export function tokenDariLaunchpad(f: TokenFakta): { ya: boolean; dari: string | null } {
  const lp = (f.gmgnJson.launchpad as string | null) ?? f.gmgn?.launchpad ?? null;
  if (lp && POLA_LAUNCHPAD.test(lp)) return { ya: true, dari: lp };
  // Semua feed "gmgn:<nama>" adalah LAUNCHPAD (pons_v2, longxyz, o1_rwa, stonkfun,
  // pump_mayhem, bankr, varo, letscash, virtuals, …) — kecuali yang bernama
  // pool_*/pools_*/pair_*/new: itu pool DEX biasa, tempat LP tak terkunci memang
  // berarti dev bisa menariknya. Mendaftar nama satu per satu terbukti selalu
  // ketinggalan (pons → longxyz → stonkfun); aturan berdasarkan bentuk lebih tahan.
  const sumberRaw = f.token.source ?? "";
  const gmgnSumber = /^gmgn:/i.test(sumberRaw) ? sumberRaw.slice(5) : null;
  if (gmgnSumber && !/^(pool|pools|pair|new$|goplus)/i.test(gmgnSumber)) return { ya: true, dari: gmgnSumber };
  if (/four-meme/i.test(sumberRaw)) return { ya: true, dari: "four-meme" };
  if (f.token.chain === "solana" && /(pump|bonk)$/.test(f.token.address)) return { ya: true, dari: "akhiran mint" };
  return { ya: false, dari: null };
}

export function gerbangKeamanan(f: TokenFakta, k: Konteks): HasilGerbang {
  const sec = f.keamanan;
  const g = f.gmgnJson;
  const r = k.cfg.risiko;
  const bendera: Bendera[] = [];
  const hilang: string[] = [];

  const punyaGmgn = g.isHoneypot !== undefined && g.isHoneypot !== null;
  if (!sec && !punyaGmgn) return tidakTahu("keamanan", ["keamanan (GoPlus/GMGN)"]);

  const launchpad = tokenDariLaunchpad(f);
  const bukti: Record<string, string | number | boolean | null> = {
    sumber: f.asalKeamanan?.sumber ?? "gmgn:feed",
    honeypot: sec?.isHoneypot ?? (punyaGmgn ? g.isHoneypot === 1 || g.isHoneypot === true : null),
    pajakBeliPct: sec?.buyTaxPct ?? pct(g.buyTax),
    pajakJualPct: sec?.sellTaxPct ?? pct(g.sellTax),
    mintable: sec?.isMintable ?? null,
    mintAuthority: sec?.mintAuthority ?? null,
    lpTerkunciAtauBurn: sec?.lpLockedOrBurned ?? null,
    lpPct: sec?.lpLockedPct ?? null,
    launchpad: launchpad.dari,
    dataLengkap: sec?.dataLengkap ?? false,
  };

  // --- Penolakan yang TERBUKTI ---
  if (r.tolakHoneypot && bukti.honeypot === true) {
    return tolak("keamanan", "Honeypot — tidak bisa dijual", bukti, ["HONEYPOT"]);
  }
  const maxTax = r.maxPajakBeliJualPct;
  if ((bukti.pajakBeliPct as number | null ?? 0) > maxTax || (bukti.pajakJualPct as number | null ?? 0) > maxTax) {
    return tolak("keamanan", `Pajak beli/jual di atas ${maxTax}%`, bukti, ["PAJAK_TINGGI"]);
  }
  if (r.tolakMintable && sec?.isMintable === true) {
    return tolak("keamanan", "Supply masih bisa dicetak (mint authority aktif)", bukti, ["MINTABLE"]);
  }
  if (sec?.canTakeBackOwnership === true) {
    return tolak("keamanan", "Ownership bisa diambil kembali oleh developer", bukti, ["OWNER_BERBAHAYA"]);
  }
  if (r.wajibLpTerkunciAtauBurn && sec?.lpLockedOrBurned === false) {
    if (launchpad.ya) {
      // LP dikelola protokol launchpad saat graduasi (lock_percent selalu 0 di
      // pump.fun/flap/four.meme/pons). Pengaman pengganti: mint authority.
      if (sec.mintAuthority === true) {
        return tolak("keamanan", `Token ${launchpad.dari} tapi mint authority masih aktif`, bukti, ["MINTABLE"]);
      }
    } else if (sec.dataLengkap) {
      return tolak("keamanan", "Likuiditas tidak terkunci/di-burn dan bukan token launchpad — LP bisa ditarik dev", bukti, ["LP_TIDAK_TERKUNCI"]);
    } else {
      bendera.push("DATA_KEAMANAN_TERBATAS");
      hilang.push("status LP (data tidak lengkap)");
    }
  } else if (r.wajibLpTerkunciAtauBurn && sec && sec.lpLockedOrBurned === null && !launchpad.ya) {
    // 3 Okt 2026 (temuan peninjau): GMGN tanpa lock_percent & burn_ratio kini = LP TIDAK DIKETAHUI (null), bukan "0 % terkunci" → dulu
    // ditolak LP_TIDAK_TERKUNCI, sesudah perbaikan gmgnOpen lolos TANPA tanda. Data kosong ≠ aman: ditandai, tidak ditolak (bukan terbukti).
    if (!bendera.includes("DATA_KEAMANAN_TERBATAS")) bendera.push("DATA_KEAMANAN_TERBATAS");
    hilang.push("status LP (tidak terbaca)");
  }

  if (!sec?.dataLengkap) {
    bendera.push("DATA_KEAMANAN_TERBATAS");
    hilang.push("analisa kontrak lengkap");
  }
  if (bukti.honeypot === null) hilang.push("honeypot");
  if (bukti.mintable === null && bukti.mintAuthority === null) hilang.push("mint authority");

  // Chain yang mewajibkan audit lengkap (setelan user untuk Robinhood): tanpa data
  // lengkap → TIDAK_TAHU, bukan tolak — dicoba lagi saat GoPlus/GMGN menjawab.
  if (k.sc.wajibAuditLolos && !sec?.dataLengkap) {
    return tidakTahu("keamanan", ["audit kontrak lengkap (wajib di chain ini)"]);
  }

  // Forensik HOOD INTEL (Robinhood): duplikat sosial, dev serial ekstrem, sniper/insider
  // dominan → bendera FORENSIK_HOOD_BURUK (penalti lunak, bukan tolak — diukur dulu).
  if (f.token.chain === "robinhood") {
    const fh = bacaForensikHood(f.token.address);
    if (fh) {
      const dup = (fh.twitterDup ?? 0) + (fh.websiteDup ?? 0) + (fh.imageDup ?? 0);
      const serial = (fh.creatorTokens ?? 0) >= 50 && (fh.creatorOpened ?? 0) / Math.max(1, fh.creatorTokens ?? 1) < 0.02;
      const dominan = (fh.sniperHold ?? 0) > 0.3 || (fh.insiderHold ?? 0) > 0.3;
      bukti.hoodLegit = fh.legit; bukti.hoodDuplikat = dup; bukti.hoodPembuatToken = fh.creatorTokens;
      bukti.hoodSniperHold = fh.sniperHold; bukti.hoodInsiderHold = fh.insiderHold; bukti.hoodBotRate = fh.botRate;
      if (dup >= 3 || serial || dominan) {
        bendera.push("FORENSIK_HOOD_BURUK");
        hilang.length; // tidak menambah faktaHilang
      }
    }
  }

  return lolos(
    "keamanan",
    launchpad.ya
      ? `Bukan honeypot, pajak wajar; token ${launchpad.dari} (LP dikelola protokol)`
      : `Bukan honeypot, pajak wajar, LP ${bukti.lpTerkunciAtauBurn === true ? "terkunci/di-burn" : "status tidak diketahui"}`,
    bukti,
    bendera,
    hilang,
  );
}
