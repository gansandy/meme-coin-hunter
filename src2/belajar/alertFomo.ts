import { getConfig } from "../config.js";
import { lantaiMoonbagPct, slStandarPct, tpsStandar, trailingStandarPct } from "../dagang/rencanaTp.js";
import { alasanScamDariGmgnJsonStr } from "../keputusan/scamTransferIn.js";
import { getDb, kvGet, kvGetJson, kvSet } from "../db/database.js";
import { getTokenById, listOpenPositions } from "../db/repos.js";
import type { Chain } from "../collectors/types.js";
import { catatCallSmartMoney } from "./callSmartMoney.js";
import { bukaPosisiUji } from "../dagang/posisi.js";
import type { TradePlan } from "../dagang/strategi.js";
import { hitungUkuranPosisi } from "../dagang/sizing.js";
import { notify, notifyArc, notifySinyal } from "../events.js";
import { konteksDip } from "./konteksAlert.js";
import { abDariAlert } from "./absorpsi.js";
import { logger } from "../util/logger.js";
import { catatSinyal } from "./sinyal.js";
import { catatStrikePengikut, catatWalletFomo, cocokkanAlertKandidat, pelajariSettlement, tandaiAlertTxFomo } from "../db/fomoWallet.js";
import { bukaPosisiFF } from "./firstSignal.js";
import { traderLolos } from "./edgeTrader.js";
import { barisPeluncur, nilaiPeluncurPool, tolakPeluncurHitam } from "./arcPeluncur.js";
import { siarkan } from "../util/siaran.js";
// varian live per chain tanpa import silang ke eksekutorLive (yang mengimpor modul ini)
const varianLiveUntukChain = (chain: string): string[] => { const t = getConfig().gmgnTrade; return t.varianChain[chain] ?? t.varian; };
// Tier wallet Fomo (walletFomo.ts) dibuang 4 Sep 2026 bersama varian F2 — checklist tetap jalan tanpa tier.
const tierHandle = (_handle: string): "core" | "experimental" | "sampel" | "tolak" => "sampel";

// ============================================================================
// ALERT COPYFOMO (@copyfomo_bot, "get alerts" untuk 36 trader — dinyalakan 3 Sep 23:15
// lewat sesi Telegram user, tanpa deposit). Format alert (satu baris, emoji sebagai penanda):
//   🟢 loganlim_x bought CASHCAT Cash Cat 💵 size $17.6k 🏷 price $0.28 📊 mcap $274.94m
//   🐣 age 76d 🔁 pair CASHCAT/WETH ⛓ chain robinhood chain [🚀 since their first buy 1.8x] <CA>
//   🔴 loganlim_x sold PEPTIDES 💵 size $17.5k … ⛓ chain robinhood chain 💰 sold at 12x <CA>
// Semua alert disimpan ke tabel kol_alert (riset "siapa masuk apa, di MC berapa, keluar
// berapa kali lipat"). Pembelian → antrean call (sumber "fomo-alert", oleh = handle).
// Penjualan → peringatan bila kita sedang memegang token itu. Uji varian F: pembelian
// yang cukup besar pada token kecil & muda dibuka langsung sebagai posisi paper.
// ============================================================================

export interface AlertFomo {
  arah: "beli" | "jual";
  handle: string;
  symbol: string;
  nama: string | null;
  sizeUsd: number | null;
  harga: number | null;
  mcapUsd: number | null;
  umurMenit: number | null;
  pair: string | null;
  chain: Chain | null;
  ca: string;
  kelipatan: number | null; // "sold at 12x" / "since their first buy 1.8x"
}

const angka = (s: string | undefined, satuan?: string): number | null => {
  if (!s) return null;
  const n = Number(s.replace(/,/g, ""));
  if (!Number.isFinite(n)) return null;
  const u = (satuan ?? "").toLowerCase();
  return u === "k" ? n * 1e3 : u === "m" ? n * 1e6 : u === "b" ? n * 1e9 : n;
};

export function parseAlertCopyfomo(teksMentah: string): AlertFomo | null {
  const t = teksMentah.replace(/\s+/g, " ").trim();
  const m = t.match(
    /^(🟢|🔴)\s*([A-Za-z0-9_.\-]{2,40})\s+(bought|sold)\s+(.+?)\s+💵\s*size\s*\$([\d.,]+)\s*([kKmM]?)\s+🏷\s*price\s*\$([\d.,eE+\-]+)\s+📊\s*mcap\s*\$([\d.,]+)\s*([kKmMbB]?)\s+🐣\s*age\s*([\d.]+)\s*([smhd])\s+🔁\s*pair\s*(\S+)\s+⛓\s*chain\s+(.+?)(?:\s+💰\s*sold at\s*([\d.]+)x)?(?:\s+🚀\s*since their first buy\s*([\d.]+)x)?\s+(0x[a-fA-F0-9]{40}|[1-9A-HJ-NP-Za-km-z]{32,44})\s*$/u,
  );
  if (!m) return null;
  const [, , handle, aksi, namaToken, size, sizeU, harga, mcap, mcapU, umur, umurU, pair, chainTeks, jualX, sejakX, ca] = m;
  const bagian = namaToken!.trim().split(" ");
  const chainRaw = chainTeks!.toLowerCase();
  const chain: Chain | null = chainRaw.includes("robinhood") ? "robinhood" : chainRaw.includes("solana") ? "solana" : chainRaw.includes("base") ? "base" : /bsc|bnb|binance/.test(chainRaw) ? "bsc" : /^arc\b|\barc chain\b/.test(chainRaw.trim()) ? "arc" : null;
  const umurN = Number(umur);
  const umurMenit = !Number.isFinite(umurN) ? null : umurU === "s" ? umurN / 60 : umurU === "m" ? umurN : umurU === "h" ? umurN * 60 : umurN * 1440;
  return {
    arah: aksi === "bought" ? "beli" : "jual",
    handle: handle!,
    symbol: bagian[0]!,
    nama: bagian.length > 1 ? bagian.slice(1).join(" ") : null,
    sizeUsd: angka(size, sizeU),
    harga: angka(harga),
    mcapUsd: angka(mcap, mcapU),
    umurMenit,
    pair: pair ?? null,
    chain,
    ca: ca!,
    kelipatan: angka(jualX) ?? angka(sejakX),
  };
}

function simpanAlert(a: AlertFomo, teks: string): number {
  const r = getDb()
    .prepare(
      `INSERT INTO kol_alert (pada, handle, arah, symbol, nama, chain, ca, size_usd, harga, mcap_usd, umur_menit, pair, kelipatan, teks)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(Date.now(), a.handle, a.arah, a.symbol, a.nama, a.chain, a.ca, a.sizeUsd, a.harga, a.mcapUsd, a.umurMenit, a.pair, a.kelipatan, teks.slice(0, 1000));
  const id = Number(r.lastInsertRowid);
  siarkan({ jenis: "alert", id, pada: Date.now(), chain: a.chain, ca: a.ca, arah: a.arah }); // 5 Okt 2026: panel Alert KOL dashboard seketika (SSE)
  return id;
}

// CHECKLIST PERILAKU (kerangka user 4 Sep 2026 04:40) untuk tiap PEMBELIAN trader terpantau:
//   1 historically early?   tier wallet core/experimental (mesin wallet Fomo) atau ada di wallet_pemenang/runner
//   2 size meaningful?      ≥ $500 dan ≥ ½ median ukuran beli trader ini
//   3 liquidity sufficient? liq token ≥ $20k dan ukuran beli ≤ 5% likuiditas
//   4 adding, not distributing? tidak ada jual trader ini pada token ini 24 jam; beli ke-2+ = menambah
//   5 other quality wallets confirming? ≥1 trader terpantau lain beli token yang sama dalam 2 jam
//   6 market structure agrees? beli 1 jam ≥ jual 1 jam dan likuiditas tidak turun >20% dalam 1 jam
export interface Perilaku { skor: number; early: boolean; ukuran: boolean; likuiditas: boolean; menambah: boolean; distribusi: boolean; scam: string | null; konfirmasi: number; struktur: boolean; tier: string | null; catatan: string[] }

function cekPerilaku(a: AlertFomo, token: { id: number; chain: string; liquidity_usd: number | null; buys1h: number | null; sells1h: number | null } | undefined): Perilaku {
  const db = getDb();
  const now = Date.now();
  const catatan: string[] = [];
  const tier = tierHandle(a.handle);
  const diPemenang = token ? (db.prepare("SELECT 1 FROM wallet_pemenang WHERE chain = ? AND lower(wallet) IN (SELECT lower(wallet) FROM kol_fomo WHERE lower(handle) = lower(?))").get(token.chain, a.handle) !== undefined) : false;
  const early = tier === "core" || tier === "experimental" || diPemenang;
  catatan.push(early ? `early: tier ${tier ?? (diPemenang ? "pemenang" : "-")}` : `bukan wallet early terbukti (tier ${tier ?? "belum dinilai"})`);
  const med = (db.prepare("SELECT size_usd FROM kol_alert WHERE handle = ? AND arah = 'beli' AND size_usd > 0 ORDER BY size_usd").all(a.handle) as Array<{ size_usd: number }>).map((r) => r.size_usd);
  const median = med.length ? med[Math.floor(med.length / 2)]! : null;
  const ukuran = (a.sizeUsd ?? 0) >= 500 && (median === null || (a.sizeUsd ?? 0) >= median * 0.5);
  catatan.push(`ukuran $${Math.round(a.sizeUsd ?? 0)}${median !== null ? ` vs median trader $${Math.round(median)}` : ""}${ukuran ? "" : " — kecil"}`);
  const liq = token?.liquidity_usd ?? 0;
  const likuiditas = liq >= 20_000 && (a.sizeUsd ?? 0) <= liq * 0.05;
  catatan.push(`liq $${Math.round(liq)}${likuiditas ? "" : " — tipis/terlalu besar untuk pool"}`);
  const riwayat = db.prepare("SELECT arah, COUNT(*) n FROM kol_alert WHERE handle = ? AND ca = ? AND pada > ? GROUP BY arah").all(a.handle, a.ca, now - 24 * 3600e3) as Array<{ arah: string; n: number }>;
  const beliSebelum = (riwayat.find((r) => r.arah === "beli")?.n ?? 1) - 1; // termasuk alert ini
  const jualSebelum = riwayat.find((r) => r.arah === "jual")?.n ?? 0;
  // SCAM TRANSFER-IN (user 10 Sep 2026): dibaca dari ringkasan top trader di gmgn_json (bila fakta pernah dirakit); ikut menolak F4/F5
  const scam = token ? alasanScamDariGmgnJsonStr((db.prepare("SELECT gmgn_json FROM tokens WHERE id = ?").get(token.id) as { gmgn_json: string | null } | undefined)?.gmgn_json) : null;
  if (scam) catatan.push(scam);
  const distribusi = jualSebelum > 0 || !!scam;
  const menambah = beliSebelum >= 1 && !distribusi;
  catatan.push(distribusi ? `DISTRIBUSI: sudah jual ${jualSebelum}× di token ini` : menambah ? `menambah (beli ke-${beliSebelum + 1})` : "beli pertama");
  const konfirmasi = (db.prepare("SELECT COUNT(DISTINCT handle) n FROM kol_alert WHERE ca = ? AND arah = 'beli' AND handle != ? AND pada > ?").get(a.ca, a.handle, now - 2 * 3600e3) as { n: number }).n;
  catatan.push(konfirmasi ? `${konfirmasi} trader lain ikut 2 jam` : "belum ada trader lain");
  let struktur = false;
  if (token) {
    const b = token.buys1h ?? 0, s = token.sells1h ?? 0;
    const liqLalu = (db.prepare("SELECT liquidity_usd l FROM token_snapshots WHERE token_id = ? AND ts <= ? AND liquidity_usd > 0 ORDER BY ts DESC LIMIT 1").get(token.id, now - 55 * 60e3) as { l: number } | undefined)?.l ?? null;
    const liqTurun = liqLalu !== null && liq < liqLalu * 0.8;
    struktur = b >= s && !liqTurun;
    catatan.push(`struktur: beli/jual 1j ${b}/${s}${liqTurun ? ", likuiditas turun >20%" : ""}`);
  }
  const skor = (early ? 1 : 0) + (ukuran ? 1 : 0) + (likuiditas ? 1 : 0) + (!distribusi ? 1 : 0) + (konfirmasi > 0 ? 1 : 0) + (struktur ? 1 : 0);
  return { skor, early, ukuran, likuiditas, menambah, distribusi, scam, konfirmasi, struktur, tier, catatan };
}

const usd = (n: number | null) => (n === null ? "?" : "$" + Math.round(n).toLocaleString("en"));

// Dipanggil pembaca DM untuk tiap pesan dari @copyfomo_bot. Mengembalikan ringkasan untuk
// notifikasi, atau null bila pesan bukan alert transaksi.
export async function prosesAlertFomo(teks: string): Promise<string | null> {
  const a = parseAlertCopyfomo(teks);
  if (!a) return null;
  const alertId = simpanAlert(a, teks);
  const cfg = getConfig();
  // DAFTAR BLOKIR (uji.handleBlokir): alert tetap disimpan untuk riwayat & riset, tapi tidak boleh berbuat
  // apa-apa — tidak membuka varian, tidak dicocokkan ke wallet, tidak dipelajari lagi.
  if (cfg.uji.handleBlokir.some((h) => h.toLowerCase() === a.handle.toLowerCase())) {
    logger.info(`Alert ${a.handle} ${a.symbol} diabaikan — handle ada di daftar blokir.`);
    return null;
  }
  // BLOKIR PER CHAIN (uji.handleBlokirChain, user 14 Sep 2026: picadura di Robinhood) — sama seperti blokir global, hanya chain itu.
  if (a.chain && (cfg.uji.handleBlokirChain[a.chain] ?? []).some((h) => h.toLowerCase() === a.handle.toLowerCase())) {
    logger.info(`Alert ${a.handle} ${a.symbol} (${a.chain}) diabaikan — handle diblokir untuk chain ini.`);
    return null;
  }
  // 5 Okt 2026 (boss, opsi A): chain BELUM didukung (mis. ethereum → chain null) → kartu ⛓ CHAIN LAIN bila ≥ 2 KOL / trader inti
  if (!a.chain && a.arah === "beli") void import("./chainLain.js").then((m) => m.kartuChainLain(a, teks)).catch((err) => logger.debug({ err: String(err) }, "chain lain gagal"));
  // Varian FW: bila wallet trader ini sudah kita pantau di chain dan belinya sudah terdeteksi,
  // catat selisih waktunya = berapa detik FW mendahului alert copyfomo (lihat /fomowallet)
  if (a.arah === "beli" && a.chain) {
    const t = tandaiAlertTxFomo(a.chain, a.handle, a.ca, Date.now());
    if (t && t.unggulMs >= 0) {
      // Beli wallet ini disusul alert trader untuk token yang sama → bukti tambahan wallet = trader
      const row = catatWalletFomo(a.handle, a.chain, t.wallet, { token: a.ca, simbol: a.symbol, alertPada: Date.now(), txPada: Date.now() - t.unggulMs, ukuranAlert: a.sizeUsd ?? 0, ukuranTx: t.usd ?? 0 });
      logger.info(`FW mendahului alert copyfomo ${(t.unggulMs / 1000).toFixed(0)} dtk (${a.handle} $${a.symbol}), bukti wallet ${row.hits}`);
      notify(`⏱ FW sudah mendeteksi beli ${a.handle} $${a.symbol} di chain ${(t.unggulMs / 1000).toFixed(0)} dtk sebelum alert copyfomo ini (bukti wallet: ${row.hits} token).`);
    } else if (t && t.unggulMs < -30_000) {
      const n = catatStrikePengikut(a.chain, t.wallet);
      logger.warn(`FW: wallet ${t.wallet.slice(0, 10)} beli $${a.symbol} ${(-t.unggulMs / 1000).toFixed(0)} dtk SETELAH alert ${a.handle} → pengikut? strike ${n}`);
      if (n >= 2) notify(`⚠️ FW: wallet ${t.wallet.slice(0, 10)}… (${a.handle}) 2× beli setelah alert copyfomo — dianggap pengikut, tidak dipantau lagi.`);
    } else if (!t) {
      // Transfer yang ditolak karena "dibayar pihak lain" tapi disusul alert trader yang sama = beli lewat
      // aplikasi (Robinhood/Fomo, kustodial) → pelajari kontrak settlement-nya (dipercaya setelah 2×)
      const s = pelajariSettlement(a.chain, a.handle, a.ca, Date.now());
      if (s) {
        logger.info(`FW: settlement ${s.alamat.slice(0, 10)} (${a.chain}) disusul alert ${a.handle} $${a.symbol}: hit ${s.hit}${s.dipercaya ? " → DIPERCAYA" : ""}`);
        if (s.dipercaya && s.hit === 2) notify(`🔗 FW: kontrak settlement ${s.alamat.slice(0, 10)}… (${a.chain}) terbukti 2× = jalur beli aplikasi trader. Beli lewat kontrak ini kini diverifikasi.`);
      }
    }
    // KANDIDAT WALLET (mode pantau-saja, 10 Sep 2026): beli wallet kandidat handle ini ≤ 5 mnt sebelum alert dengan ukuran
    // 0,7–1,3× = bukti kuat ke-2 → otomatis dipercaya (mulai membuka posisi FW). Ukuran tak cocok → alert dipasangkan
    // saja (bukan strike, bukan bukti). Tidak menyentuh jalur F/F4.
    if (cfg.fomoWallet.kandidat.aktif) {
      try {
        const k = cocokkanAlertKandidat(a.chain, a.handle, a.ca, a.symbol, a.sizeUsd ?? 0, Date.now());
        if (k) {
          const w = `${k.wallet.slice(0, 8)}…${k.wallet.slice(-4)}`;
          logger.info(`FW kandidat ${w} (${a.handle}, ${a.chain}) beli $${a.symbol} ${(k.unggulMs / 1000).toFixed(0)} dtk sebelum alert, rasio ${k.rasio?.toFixed(2) ?? "?"} → ${k.buktiBaru ? `bukti kuat ke-${k.kuat}` : "bukan bukti"}${k.dipercaya ? " → DIPERCAYA" : ""}`);
          if (k.dipercaya && k.buktiBaru) notify(`✅ FW: wallet ${w} terbukti milik ${a.handle} (${a.chain}) — bukti on-chain ke-${k.kuat}: beli $${a.symbol} ${(k.unggulMs / 1000).toFixed(0)} dtk sebelum alert copyfomo, ukuran ${k.rasio?.toFixed(2)}× alert. Naik dari kandidat → dipercaya; beli berikutnya membuka posisi FW.`);
        }
      } catch (err) {
        logger.debug({ err: String(err) }, "FW kandidat: pencocokan alert gagal");
      }
    }
  }
  const inti = `${a.handle} ${a.arah === "beli" ? "BELI" : "JUAL"} $${a.symbol} (${a.chain ?? "?"}) ${usd(a.sizeUsd)} @MC ${usd(a.mcapUsd)}${a.umurMenit !== null ? `, umur ${a.umurMenit < 120 ? Math.round(a.umurMenit) + " mnt" : (a.umurMenit / 60).toFixed(1) + " jam"}` : ""}${a.kelipatan !== null ? ` (${a.arah === "jual" ? "jual di" : "sejak beli pertama"} ${a.kelipatan}x)` : ""}`;

  if (a.arah === "jual") {
    // Trader yang kita pantau keluar — kalau kita memegang token itu, beri tahu
    const open = listOpenPositions();
    for (const p of open) {
      const t = getTokenById(p.token_id);
      if (t && t.address.toLowerCase() === a.ca.toLowerCase()) {
        kvSet(`kol_jual_${t.id}`, JSON.stringify({ pada: Date.now(), handle: a.handle, kelipatan: a.kelipatan }));
        notify(`⚠️ ${a.handle} JUAL $${a.symbol} ${usd(a.sizeUsd)}${a.kelipatan !== null ? ` di ${a.kelipatan}x` : ""} — kita memegang posisi #${p.id}. Pertimbangkan keluar.`);
      }
    }
    if (a.chain === "arc") notifyArc(`🔻 ARC · ${a.handle} JUAL $${a.symbol} ${usd(a.sizeUsd)}${a.kelipatan !== null ? ` di ${a.kelipatan}×` : ""}\nCA:\n\`${a.ca}\``); // grup ARC: jual juga dilaporkan
    return `🔴 ${inti}`;
  }

  // "You'd buy X% above their entry" (panduan copyfomo yang dibagikan user 4 Sep 2026):
  // rata-rata harga beli semua trader terpantau pada token ini vs harga sekarang. Aturan
  // panduan: skip bila masuk ≥2× di atas rata-rata entri mereka. Di sini dicatat sebagai
  // INFO (F dibekukan user) — bahan varian berikutnya & papan sinyal.
  const entri = getDb()
    .prepare("SELECT COUNT(DISTINCT handle) AS n, AVG(harga) AS rata FROM kol_alert WHERE ca = ? AND arah = 'beli' AND harga > 0")
    .get(a.ca) as { n: number; rata: number | null };
  const hargaKini = a.harga ?? null;
  const diAtasEntriPct = entri.rata && hargaKini ? (hargaKini / entri.rata - 1) * 100 : null;
  const catatanEntri = entri.n > 1 && diAtasEntriPct !== null
    ? ` · ${entri.n} trader terpantau, harga kini ${diAtasEntriPct >= 0 ? "+" : ""}${diAtasEntriPct.toFixed(0)}% dari rata-rata entri mereka${diAtasEntriPct >= 100 ? " ⚠️ ≥2× di atas entri (panduan: skip)" : ""}`
    : "";

  // Pembelian → antrean call prioritas (bendera CALL_SMART_MONEY, oleh = handle)
  // catatCallSmartMoney sudah mencatat ke buku sinyal (sumber "fomo-alert") bila antrean masih kosong;
  // bila call untuk token ini sudah ada, tetap catat sinyal beli tambahan (konvergensi trader)
  const hasil = await catatCallSmartMoney([a.ca], teks, { oleh: a.handle, sumber: "fomo-alert", jenis: "beli", sizeUsd: a.sizeUsd, mcapUsd: a.mcapUsd });
  const token = hasil[0] ? getTokenById(hasil[0].tokenId) : undefined;
  if (token && kvGet(`call_smart_${token.id}`) !== null && hasil.length === 0) catatSinyal({ tokenId: token.id, sumber: "fomo-alert", kekuatan: a.sizeUsd, detail: inti });

  // CA SALAH DARI COPYFOMO (7 Sep 2026): bila pasangan dagangnya token meme lain (BABYBREW/BREW, TEST/Sue,
  // Fork/FLORK, Stonks/QQQB), copyfomo mencantumkan alamat token KUOTA, bukan token yang dibeli. 224 alert
  // dalam 5 hari (4,8%) dan 14 posisi paper terlanjur dibuka pada token yang salah — MCAP di alert pun milik
  // token lain sehingga saringan MCAP bisa terlewati. Dikenali dengan pasti: simbol token di CA = sisi KUOTA
  // pasangan, sekaligus berbeda dari simbol alert. Alert tetap tersimpan, tapi tidak boleh membuka posisi.
  if (token && a.pair && a.pair.includes("/")) {
    const norm = (x: string) => x.toLowerCase().replace(/[^a-z0-9]/g, "");
    const [basis, kuota] = a.pair.split("/").map((x) => norm(x.trim()));
    const simbolToken = norm(token.symbol ?? "");
    if (kuota && basis && kuota !== basis && simbolToken === kuota && simbolToken !== norm(a.symbol)) {
      logger.warn(`Alert ${a.handle} ${a.symbol} diabaikan — CA ${a.ca.slice(0, 10)}… ternyata token kuota "${token.symbol}" dari pasangan ${a.pair}, bukan token yang dibeli.`);
      if (kvGet(`ca_kuota_${a.ca.toLowerCase()}`) === null) {
        kvSet(`ca_kuota_${a.ca.toLowerCase()}`, String(Date.now()));
        notify(`⚠️ Alert copyfomo ${a.symbol} (${a.handle}) memakai alamat token kuota "${token.symbol}" dari pasangan ${a.pair} — alamat token yang dibeli tidak ada di pesan. Alert dilewati.`);
      }
      return null;
    }
  }

  // Checklist perilaku → disimpan di kol_alert, ikut notifikasi, memicu uji varian F2
  const perilaku = cekPerilaku(a, token);
  getDb().prepare("UPDATE kol_alert SET perilaku_json = ? WHERE id = ?").run(JSON.stringify(perilaku), alertId);
  const teksPerilaku = ` · checklist ${perilaku.skor}/6: ${perilaku.catatan.join("; ")}`;

  // TRADER BARU DIUJI TERPISAH (user 5 Sep 2026 13:10: "trader tambahan hari ini sebaiknya ditest dulu,
  // jangan mengganggu hasil F4 yang sudah bagus"): alert dari trader di luar kv `trader_inti` (29 trader
  // lama, dicatat sebelum batch alert 5 Sep 12:55 WIB) dibuka sebagai Fb/F4b — aturan persis F/F4,
  // statistik terpisah (/hasil, /trader), TIDAK ikut kartu sinyal maupun jalur live sampai terbukti.
  const traderInti = kvGetJson<string[]>("trader_inti", []);
  const sufiksTrader = traderInti.length > 0 && !traderInti.includes(a.handle.toLowerCase()) ? "b" : "";
  const kodeF = `F${sufiksTrader}`;
  const kodeF4 = `F4${sufiksTrader}`;
  // VARIAN AB v3 (12 Sep 2026): alert beli KOL + holder naik ≥3 %/2 jam → posisi paper AB (jalur terpisah dari F4, fire-and-forget)
  if (token && a.arah === "beli") void abDariAlert(token, a.handle, !sufiksTrader, a.harga ?? undefined).catch((err) => logger.warn({ err: String(err) }, "AB dari alert gagal"));
  // UJI VARIAN F: pembelian trader terpantau, cukup besar, pada token kecil & muda → posisi paper
  const u = cfg.uji;
  if (token && u.aktif && u.alertFomo && u.chains.includes(token.chain as never) && (a.sizeUsd ?? 0) >= u.alertFomoMinUsd && (a.mcapUsd ?? Infinity) <= u.alertFomoMcapMaksUsd && (a.umurMenit ?? Infinity) <= u.alertFomoUmurMaksJam * 60) {
    const kunci = `uji_${kodeF}_${token.id}`;
    if (kvGet(kunci) === null) {
      const open = listOpenPositions();
      const bukaF = open.filter((p) => kvGet(`varian_posisi_${p.id}`) === kodeF).length;
      if (bukaF < u.maksPerVarian && (token.price_usd ?? 0) > 0) {
        kvSet(kunci, String(Date.now()));
        const modal = Math.round(hitungUkuranPosisi().usd * 100) / 100;
        const plan: TradePlan = {
          capitalUsd: modal,
          rungs: [{ label: "UJI_F", tipe: "market", targetPrice: null, usdAmount: modal, diskonPct: 0 }],
          slPct: 35, slStrukturalPrice: null,
          tps: [{ naikPct: 30, jualPorsi: 1 }],
          trailingPct: null, expiresAtMs: Date.now() + 3600e3, hargaSaatRencana: token.price_usd ?? 0,
          catatan: [`Uji varian ${kodeF} (alert copyfomo): ${inti}. Exit aturan B, time stop 240 mnt.`],
        };
        const pos = await bukaPosisiUji(token, plan, kodeF);
        if (pos) {
          kvSet(`uji_posisi_${pos.id}`, JSON.stringify({ kode: kodeF, timeStopMenit: 240, minNaikPct: 10 }));
          notify(`🧪 Uji ${kodeF}${sufiksTrader ? " (trader baru," : " (ikut"} ${a.handle}) $${a.symbol}: posisi #${pos.id} beli market $${modal}. ${inti}\nTP +30% jual semua, SL -35%, time stop 4 jam.`);
        }
      }
    }
  }
  // UJI VARIAN F4 (user 4 Sep 2026 15:00, dicerminkan LIVE): sinyal PERSIS F; +43% jual 40%,
  // +130% jual 30% (=0,5 dari sisa), sisa 30% moonbag TRAILING 35% dari puncak yang baru aktif
  // setelah kedua TP (lantai BEP+12%). Replay 56 posisi F (24 jam, per $1): F 1,28 · F3 1,77 ·
  // moonbag trailing 2,02 — 1 dari 5 token F menyentuh 10×, target tetap 4,5× memotongnya.
  // SARINGAN MASUK F4 (user 4 Sep 15:05 "jelas-jelas rusak kok masih masuk": $CRCL masuk saat trader
  // sudah jual 1×, 11× sejak beli pertama, turnover 49× → thesis stop 9 dtk kemudian, live rugi gas):
  // trader belum pernah jual token ini, belum terlambat (< 2,5× sejak beli pertama), turnover 24 jam
  // < 40× likuiditas (konsisten dengan thesis stop), likuiditas ≥ $10k.
  const turnoverF4 = token && (token.liquidity_usd ?? 0) > 0 ? (token.vol24h_usd ?? 0) / (token.liquidity_usd ?? 1) : 0;
  const alasanTolakF4 = !token ? "" : perilaku.distribusi ? (perilaku.scam ?? "trader sudah jual di token ini") : (a.kelipatan ?? 1) >= 2.5 ? `terlambat ${a.kelipatan}× sejak beli pertama` : turnoverF4 >= 40 ? `turnover ${turnoverF4.toFixed(0)}× likuiditas` : (token.liquidity_usd ?? 0) < 10_000 && !(token.chain === "arc" && !((token.liquidity_usd ?? 0) > 0)) ? `likuiditas $${Math.round(token.liquidity_usd ?? 0)} < $10k` : ""; // Arc: bonding curve launchpad → likuiditas tak dilaporkan Gecko, dinilai lewat volume di F4A
  // GRUP ARC (user 16 Sep 2026: "semua signal dan info ARC ke grup ARC"): SETIAP alert chain arc diteruskan apa adanya —
  // lolos saringan maupun tidak — lengkap dengan alasan tolaknya, supaya user bisa menilai sendiri & ambil manual di Cove.
  if (a.chain === "arc") {
    const liqTeks = token && (token.liquidity_usd ?? 0) > 0 ? `liq ${usd(token.liquidity_usd)}` : `liq ? (bonding curve) · vol24j ${usd(token?.vol24h_usd ?? null)}`;
    notifyArc(
      `🟦 ARC · ${traderInti.some((x) => x.toLowerCase() === a.handle.toLowerCase()) ? "★ TRADER INTI " : ""}${a.handle} BELI $${a.symbol} ${usd(a.sizeUsd)}\n` +
        `MC ${usd(a.mcapUsd)} · umur ${a.umurMenit === null || a.umurMenit === undefined ? "?" : Math.round(a.umurMenit) + " mnt"} · ${liqTeks}` +
        (alasanTolakF4 ? `\n⚠️ saringan F4: ${alasanTolakF4}` : "") +
        `\nCA:\n\`${a.ca}\``,
    );
  }
  if (token && u.aktif && u.alertFomoTrailing && (a.sizeUsd ?? 0) >= u.alertFomoMinUsd && (a.mcapUsd ?? Infinity) <= u.alertFomoMcapMaksUsd && (a.umurMenit ?? Infinity) <= u.alertFomoUmurMaksJam * 60 && alasanTolakF4) {
    // KARTU "F4 LEWAT" DIKIRIM ULANG (10 Sep 2026; Hound 8 Sep 20:20 ditolak diam-diam karena kv penanda sudah ada
    // dari alert sebelumnya): kv uji_F4_tolak_<token> = waktu penolakan terakhir; kartu dikirim lagi bila > 6 jam.
    // Alert trader INTI (kv trader_inti) juga ke chat sinyal (notifySinyal) agar user yang ambil manual tahu
    // F4 sengaja melewatkannya. Aturan tolak (alasanTolakF4) TIDAK diubah.
    const kunciTolak = `uji_F4_tolak_${token.id}`;
    const tolakTerakhir = Number(kvGet(kunciTolak) ?? 0);
    if (!Number.isFinite(tolakTerakhir) || Date.now() - tolakTerakhir > 6 * 3600e3) {
      kvSet(kunciTolak, String(Date.now()));
      const teksLewat = `⚪ F4 lewat $${a.symbol} (ikut ${a.handle}): ${alasanTolakF4}.`;
      notify(teksLewat);
      if (!sufiksTrader) notifySinyal(`${teksLewat}\n${token.chain} · MC ${usd(a.mcapUsd)} · beli ${usd(a.sizeUsd)}\n\`${a.ca}\``);
    }
  }
  if (token && u.aktif && u.alertFomoTrailing && !alasanTolakF4 && cfg.gmgnTrade.chains.includes(token.chain as never) && (a.sizeUsd ?? 0) >= u.alertFomoMinUsd && (a.mcapUsd ?? Infinity) <= u.alertFomoMcapMaksUsd && (a.umurMenit ?? Infinity) <= u.alertFomoUmurMaksJam * 60) {
    // Varian FF (sinyal pertama yang datang): jalur alert, hanya trader inti — kalau FW sudah lebih dulu
    // membuka token ini, alert ini diabaikan oleh bukaPosisiFF (dan sebaliknya). Tidak ditunggu (fire-and-
    // forget) supaya waktu masuk F4 — pemandu live — tidak bergeser.
    if (!sufiksTrader) void bukaPosisiFF(token, "alert", a.handle).catch((err) => logger.warn({ err: String(err) }, "FF via alert gagal"));
    const kunci = `uji_${kodeF4}_${token.id}`;
    if (kvGet(kunci) === null) {
      const open = listOpenPositions();
      const bukaF4 = open.filter((p) => kvGet(`varian_posisi_${p.id}`) === kodeF4).length;
      if (bukaF4 < u.maksPerVarian && (token.price_usd ?? 0) > 0) {
        kvSet(kunci, String(Date.now()));
        const modal = Math.round(hitungUkuranPosisi().usd * 100) / 100;
        const plan: TradePlan = {
          capitalUsd: modal,
          rungs: [{ label: "UJI_F4", tipe: "market", targetPrice: null, usdAmount: modal, diskonPct: 0 }],
          slPct: slStandarPct(), slStrukturalPrice: null,
          tps: tpsStandar(token.chain),
          trailingPct: trailingStandarPct(), expiresAtMs: Date.now() + 3600e3, hargaSaatRencana: token.price_usd ?? 0,
          catatan: [`Uji varian F4 (alert copyfomo, moonbag trailing): ${inti}. TP +43%/40%, +130%/30%, sisa trailing 35% dari puncak; SL -35%; time stop 240 mnt.`],
        };
        const pos = await bukaPosisiUji(token, plan, kodeF4, undefined, a.harga ?? undefined);
        if (pos) {
          kvSet(`uji_posisi_${pos.id}`, JSON.stringify({ kode: kodeF4, timeStopMenit: 240, minNaikPct: 10, trailingSetelahTp: 1, lantaiProfitPct: lantaiMoonbagPct() }));
          // KONTEKS DIP (12 Sep 2026): posisi harga saat KOL masuk relatif puncak 6 jam — dicatat untuk evaluasi, ditampilkan di kartu
          let kd: ReturnType<typeof konteksDip> | null = null;
          try { kd = konteksDip(token.id, pos.avg_entry_price ?? token.price_usd ?? 0); kvSet(`konteks_posisi_${pos.id}`, JSON.stringify(kd)); } catch { kd = null; }
          notify(`${sufiksTrader ? `🧪 Uji F4b (trader baru, ${a.handle})` : `🎯 Sinyal F4 (ikut ${a.handle})`} $${a.symbol}: posisi paper #${pos.id} $${modal}${sufiksTrader ? " (uji trader baru)" : " sebagai pemandu live"}.\nTP +43% jual 40%, +130% jual 30%, sisa 30% trailing 35% dari puncak; SL -35%, time stop 4 jam.` + (kd ? `\n📉 Konteks: ${kd.label}` : ""));
          // VARIAN F4R — RUNNER ENGINE (10 Sep 2026, docs/RENCANA-RUNNER-ENGINE.md A): POSISI KEMBAR dengan entry PERSIS F4
          // (token, momen, harga masuk sama), hanya exit yang berbeda (state machine mikrostruktur). Dibuka SESUDAH F4 selesai
          // dan tidak pernah mengubah apa pun pada F4; gagal pun F4 tidak terpengaruh. Paper saja, tidak dicerminkan live.
          if (u.f4r.aktif && (!sufiksTrader || u.f4r.ikutTraderBaru)) {
            try { await bukaF4RKembar(token, pos, modal, inti); } catch (err) { logger.warn({ err: String(err) }, "F4R kembar gagal dibuka"); }
          }
        }
      }
    }
  }
  // UJI VARIAN F4S — SOLANA, PAPER SAJA (user 7 Sep 2026 00:00 WIB): saringan & exit PERSIS F4, hanya trader inti
  // (trader baru → F4Sb). Tidak pernah dicerminkan live (gmgnTrade.chains tidak memuat solana). 3 hari terakhir:
  // 24 alert trader inti lolos syarat F4 di Solana (13 token) — cukup untuk uji paper.
  if (token && u.aktif && u.alertFomoSolana && token.chain === "solana" && !alasanTolakF4 && (a.sizeUsd ?? 0) >= u.alertFomoMinUsd && (a.mcapUsd ?? Infinity) <= u.alertFomoMcapMaksUsd && (a.umurMenit ?? Infinity) <= u.alertFomoUmurMaksJam * 60) {
    const kodeF4S = `F4S${sufiksTrader}`;
    const kunci = `uji_${kodeF4S}_${token.id}`;
    if (kvGet(kunci) === null) {
      const bukaF4S = listOpenPositions().filter((p) => kvGet(`varian_posisi_${p.id}`) === kodeF4S).length;
      if (bukaF4S < u.maksPerVarian && (token.price_usd ?? 0) > 0) {
        kvSet(kunci, String(Date.now()));
        const modal = Math.round(hitungUkuranPosisi().usd * 100) / 100;
        // EXIT F4S v2 (Profit v1, PM 15 Sep 2026): uji.f4sExit.aktif → angka grid Solana; mati → tangga baku seperti semula
        const ex = u.f4sExit;
        const tpsF4S = ex.aktif ? [{ naikPct: ex.tp1Pct, jualPorsi: ex.tp1Porsi }, ...(ex.tp2Pct ? [{ naikPct: ex.tp2Pct, jualPorsi: ex.tp2Porsi }] : [])] : tpsStandar(token.chain);
        const plan: TradePlan = {
          capitalUsd: modal,
          rungs: [{ label: "UJI_F4S", tipe: "market", targetPrice: null, usdAmount: modal, diskonPct: 0 }],
          slPct: ex.aktif ? ex.slPct : slStandarPct(), slStrukturalPrice: null,
          tps: tpsF4S,
          trailingPct: ex.aktif ? ex.trailingPct : trailingStandarPct(), expiresAtMs: Date.now() + 3600e3, hargaSaatRencana: token.price_usd ?? 0,
          catatan: [ex.aktif
            ? `Varian ${kodeF4S} exit v2: ${inti}. SL −${ex.slPct}%, TP1 +${ex.tp1Pct}% jual ${Math.round(ex.tp1Porsi * 100)}%${ex.tp2Pct ? `, TP2 +${ex.tp2Pct}% jual ${Math.round(ex.tp2Porsi * 100)}% sisa` : ""}, trailing ${ex.trailingPct}% sesudah TP${ex.trailingSetelahTp}; time stop ${ex.timeStopMenit} mnt.`
            : `Uji varian ${kodeF4S} (F4 untuk Solana, paper): ${inti}. TP +43%/40%, +130%/30%, sisa trailing 35%; SL -35%; time stop 240 mnt.`],
        };
        const pos = await bukaPosisiUji(token, plan, kodeF4S, undefined, a.harga ?? undefined);
        if (pos) {
          kvSet(`uji_posisi_${pos.id}`, JSON.stringify(ex.aktif
            ? { kode: kodeF4S, timeStopMenit: ex.timeStopMenit, minNaikPct: 10, trailingSetelahTp: ex.trailingSetelahTp, lantaiProfitPct: lantaiMoonbagPct() }
            : { kode: kodeF4S, timeStopMenit: 240, minNaikPct: 10, trailingSetelahTp: 1, lantaiProfitPct: lantaiMoonbagPct() }));
          notify(`🧪 Uji ${kodeF4S} (Solana, ${sufiksTrader ? "trader baru, " : "ikut "}${a.handle}) ${a.symbol}: posisi paper #${pos.id} ${modal}. Aturan persis F4, paper saja.`);
        }
      }
    }
  }
  // VARIAN PT — PER-TRADER TERBUKTI (17 Sep 2026, direktur: "goal PROFIT, test termasuk fee"). Empat backtest 14 hari dengan fee
  // nyata membuktikan ikut alert secara umum RUGI; yang tersisa hanya trader tertentu di chain tertentu dengan exit tertentu yang
  // untung di kedua paruh waktu (mesin belajar/edgeTrader.ts, kv edge_trader_<chain>). PT membuka posisi HANYA untuk trader lolos,
  // memakai exit hasil ujinya, tanpa saringan F4/gerbang (sebaran uji = sebaran live). Live mengikuti PT (gmgnTrade.varianChain).
  if (token && u.aktif && cfg.pt.aktif && cfg.pt.chains.includes(token.chain)) {
    const lolos = traderLolos(token.chain);
    const exitPt = lolos.get(a.handle.toLowerCase());
    const kunciPt = `uji_PT_${token.id}`;
    if (exitPt && kvGet(kunciPt) === null && (token.price_usd ?? 0) > 0) {
      const bukaPt = listOpenPositions().filter((p) => kvGet(`varian_posisi_${p.id}`) === "PT" && getTokenById(p.token_id)?.chain === token.chain).length;
      if (bukaPt >= cfg.pt.maksPosisiChain) {
        notify(`⚪ PT lewat $${a.symbol} (${a.handle}, ${token.chain}): sudah ${bukaPt} posisi PT terbuka di chain ini (batas ${cfg.pt.maksPosisiChain}).`);
      } else {
        kvSet(kunciPt, String(Date.now()));
        const modal = Math.round(hitungUkuranPosisi().usd * 100) / 100;
        const plan: TradePlan = {
          capitalUsd: modal,
          rungs: [{ label: "UJI_PT", tipe: "market", targetPrice: null, usdAmount: modal, diskonPct: 0 }],
          slPct: exitPt.sl, slStrukturalPrice: null,
          tps: [{ naikPct: exitPt.tp1, jualPorsi: exitPt.porsi }],
          trailingPct: exitPt.trail, expiresAtMs: Date.now() + 3600e3, hargaSaatRencana: token.price_usd ?? 0,
          catatan: [`Varian PT (trader terbukti ${a.handle} di ${token.chain}): SL −${exitPt.sl}%, TP1 +${exitPt.tp1}% jual ${Math.round(exitPt.porsi * 100)}%, sisa trailing ${exitPt.trail}% dari puncak; time stop ${exitPt.ts} mnt bila < +10%.`],
        };
        const pos = await bukaPosisiUji(token, plan, "PT", undefined, a.harga ?? undefined);
        if (pos) {
          kvSet(`uji_posisi_${pos.id}`, JSON.stringify({ kode: "PT", timeStopMenit: exitPt.ts, minNaikPct: 10, trailingSetelahTp: 1, lantaiProfitPct: 0 }));
          const teksPt = `🎯 PT (trader terbukti ${a.handle}, ${token.chain}) $${a.symbol}: posisi paper #${pos.id} $${modal}${cfg.gmgnTrade.chains.includes(token.chain as never) && varianLiveUntukChain(token.chain).includes("PT") ? " — LIVE mengikuti" : ""}.\nExit: SL −${exitPt.sl}%, TP1 +${exitPt.tp1}% jual ${Math.round(exitPt.porsi * 100)}%, sisa trailing ${exitPt.trail}%, time stop ${exitPt.ts} mnt.\nMC ${usd(a.mcapUsd)} · beli trader ${usd(a.sizeUsd)} · umur ${a.umurMenit === null ? "?" : Math.round(a.umurMenit) + " mnt"}\nCA:\n\`${token.address}\``;
          notify(teksPt); notifySinyal(teksPt);
        }
      }
    }
  }
  // VARIAN F4A — ARC, PAPER (rencana Arc 15 Sep 2026): alert beli copyfomo di chain arc, saringan F4 + umur token ≤ arcF4a.umurMaksJam
  // (statistik Robinhood: 87,8 % profit terjadi ≤ 2 jam umur token) + MC ≤ arcF4a.mcapMaksUsd; exit v2 Robinhood (SL, TP1 jual 50 %,
  // sisa trailing, time stop). Trader baru → F4Ab. Tidak live sampai job arc-siap memberi tanda dan jalur eksekusi Arc teruji.
  const ax = u.arcF4a;
  if (token && u.aktif && u.alertFomoArc && token.chain === "arc" && !alasanTolakF4 && (a.sizeUsd ?? 0) >= u.alertFomoMinUsd && (a.mcapUsd ?? Infinity) <= ax.mcapMaksUsd && (a.umurMenit ?? Infinity) <= ax.umurMaksJam * 60 && (!((token.liquidity_usd ?? 0) > 0) ? (token.vol24h_usd ?? 0) >= ax.volMinTanpaLiqUsd : (token.liquidity_usd ?? 0) >= ax.liqMinUsd)) {
    const kodeF4A = `F4A${sufiksTrader}`;
    const kunci = `uji_${kodeF4A}_${token.id}`;
    // GERBANG PELUNCUR (post-mortem NALA 17 Sep 2026): alert KOL pun tidak cukup — pool dari launchpad yang riwayat
    // 72 jamnya rug ditolak di sini, dan yang lolos membawa baris statusnya ke kartu.
    const gerbangA = tolakPeluncurHitam(token.pair_address ?? token.address);
    if (gerbangA) logger.info(`F4A: $${a.symbol} DITOLAK GERBANG PELUNCUR — ${gerbangA.alasan}`);
    if (!gerbangA && kvGet(kunci) === null) {
      const buka = listOpenPositions().filter((p) => kvGet(`varian_posisi_${p.id}`) === kodeF4A).length;
      if (buka < u.maksPerVarian && (token.price_usd ?? 0) > 0) {
        kvSet(kunci, String(Date.now()));
        const modal = Math.round(hitungUkuranPosisi().usd * 100) / 100;
        const plan: TradePlan = {
          capitalUsd: modal,
          rungs: [{ label: "UJI_F4A", tipe: "market", targetPrice: null, usdAmount: modal, diskonPct: 0 }],
          slPct: ax.slPct, slStrukturalPrice: null,
          tps: [{ naikPct: ax.tp1Pct, jualPorsi: ax.tp1Porsi }],
          trailingPct: ax.trailingPct, expiresAtMs: Date.now() + 3600e3, hargaSaatRencana: token.price_usd ?? 0,
          catatan: [`Varian ${kodeF4A} (Arc, paper): ${inti}. SL −${ax.slPct}%, TP1 +${ax.tp1Pct}% jual ${Math.round(ax.tp1Porsi * 100)}%, sisa trailing ${ax.trailingPct}%; time stop ${ax.timeStopMenit} mnt.`],
        };
        const pos = await bukaPosisiUji(token, plan, kodeF4A, undefined, a.harga ?? undefined);
        if (pos) {
          kvSet(`uji_posisi_${pos.id}`, JSON.stringify({ kode: kodeF4A, timeStopMenit: ax.timeStopMenit, minNaikPct: 10, trailingSetelahTp: 1, lantaiProfitPct: 0 }));
          const teksA = `🟦 ${kodeF4A} (Arc, paper, ikut ${a.handle}) $${a.symbol}: posisi #${pos.id} $${modal}. MC ${usd(a.mcapUsd)}, umur ${a.umurMenit === null ? "?" : Math.round(a.umurMenit) + " mnt"}, liq ${usd(token.liquidity_usd)}.\n` +
            `${barisPeluncur(nilaiPeluncurPool(token.pair_address ?? token.address))}\nCA:\n\`${token.address}\``;
          notifyArc(teksA); // grup ARC
          if (!sufiksTrader) notifySinyal(teksA);
        }
      }
    }
  }
  // UJI VARIAN F5 — KHUSUS BSC (user 5 Sep 2026 13:30: "kita butuh BSC, data BSC busuk semua"): 20 dari 24
  // alert BSC/12 jam ditolak F karena umur > 48 jam & MCAP > $3 jt — trader yang sama di BSC membeli token
  // MATANG, bukan yang baru lahir. F5 = saringan F4 (belum jual, < 2,5× sejak beli pertama, turnover < 40×,
  // liq ≥ $10k) dengan batas umur alertFomoBscUmurMaksJam & MCAP alertFomoBscMcapMaksUsd; exit persis F4.
  // Paper saja (tidak live); kartu sinyal ikut bila "F5" ada di telegram.varianSinyal. Trader baru → F5b.
  if (token && u.aktif && u.alertFomoBsc && token.chain === "bsc" && (a.sizeUsd ?? 0) >= u.alertFomoMinUsd && (a.mcapUsd ?? Infinity) <= u.alertFomoBscMcapMaksUsd && (a.umurMenit ?? Infinity) <= u.alertFomoBscUmurMaksJam * 60 && (a.umurMenit ?? 0) > u.alertFomoUmurMaksJam * 60 || (token && u.aktif && u.alertFomoBsc && token.chain === "bsc" && (a.sizeUsd ?? 0) >= u.alertFomoMinUsd && (a.mcapUsd ?? 0) > u.alertFomoMcapMaksUsd && (a.mcapUsd ?? Infinity) <= u.alertFomoBscMcapMaksUsd && (a.umurMenit ?? Infinity) <= u.alertFomoBscUmurMaksJam * 60)) {
    const kodeF5 = `F5${sufiksTrader}`;
    const turnoverF5 = (token.liquidity_usd ?? 0) > 0 ? (token.vol24h_usd ?? 0) / (token.liquidity_usd ?? 1) : 0;
    let launchpadBsc: string | null | undefined; try { launchpadBsc = (JSON.parse(token.gmgn_json ?? "null") as { launchpad?: string | null } | null)?.launchpad; } catch { launchpadBsc = undefined; }
    const alasanTolakF5 = (launchpadBsc === "" || launchpadBsc === null) && (token.liquidity_usd ?? 0) < cfg.gmgnTrade.bscLiqMinNonLaunchpadUsd ? "bukan token launchpad (four.meme/flap), likuiditas kecil" : perilaku.distribusi ? (perilaku.scam ?? "trader sudah jual di token ini") : (a.kelipatan ?? 1) >= 2.5 ? `terlambat ${a.kelipatan}× sejak beli pertama` : turnoverF5 >= 40 ? `turnover ${turnoverF5.toFixed(0)}× likuiditas` : (token.liquidity_usd ?? 0) < 10_000 ? `likuiditas $${Math.round(token.liquidity_usd ?? 0)} < $10k` : "";
    const kunci = `uji_${kodeF5}_${token.id}`;
    // Varian FF jalur alert untuk BSC (token matang lewat F5, bukan F4) — trader inti saja, tidak ditunggu
    if (!alasanTolakF5 && !sufiksTrader) void bukaPosisiFF(token, "alert", a.handle).catch((err) => logger.warn({ err: String(err) }, "FF via alert BSC gagal"));
    if (alasanTolakF5) {
      if (kvGet(`uji_F5_tolak_${token.id}`) === null) { kvSet(`uji_F5_tolak_${token.id}`, String(Date.now())); notify(`⚪ ${kodeF5} lewat $${a.symbol} (BSC, ikut ${a.handle}): ${alasanTolakF5}.`); }
    } else if (kvGet(kunci) === null) {
      const bukaF5 = listOpenPositions().filter((p) => kvGet(`varian_posisi_${p.id}`) === kodeF5).length;
      if (bukaF5 < u.maksPerVarian && (token.price_usd ?? 0) > 0) {
        kvSet(kunci, String(Date.now()));
        const modal = Math.round(hitungUkuranPosisi().usd * 100) / 100;
        const plan: TradePlan = {
          capitalUsd: modal,
          rungs: [{ label: `UJI_${kodeF5}`, tipe: "market", targetPrice: null, usdAmount: modal, diskonPct: 0 }],
          slPct: slStandarPct(), slStrukturalPrice: null,
          tps: tpsStandar(token.chain),
          trailingPct: trailingStandarPct(), expiresAtMs: Date.now() + 3600e3, hargaSaatRencana: token.price_usd ?? 0,
          catatan: [`Uji varian ${kodeF5} (alert copyfomo BSC, token matang: umur ${Math.round((a.umurMenit ?? 0) / 60)} jam, MC $${Math.round((a.mcapUsd ?? 0) / 1e6 * 10) / 10} jt): ${inti}. TP +43%/40%, +130%/30%, sisa trailing 35%; SL -35%; time stop 720 mnt.`],
        };
        const pos = await bukaPosisiUji(token, plan, kodeF5, undefined, a.harga ?? undefined);
        if (pos) {
          kvSet(`uji_posisi_${pos.id}`, JSON.stringify({ kode: kodeF5, timeStopMenit: 720, minNaikPct: 10, trailingSetelahTp: 1, lantaiProfitPct: lantaiMoonbagPct() }));
          notify(`🎯 Sinyal ${kodeF5} BSC (ikut ${a.handle}) $${a.symbol}: posisi paper #${pos.id} $${modal}. Token matang umur ${Math.round((a.umurMenit ?? 0) / 60)} jam, MC $${Math.round((a.mcapUsd ?? 0) / 1e6 * 10) / 10} jt.
TP +43% jual 40%, +130% jual 30%, sisa trailing 35%; SL -35%; time stop 12 jam.`);
        }
      }
    }
  }

  // KONFLUENSI (kerangka "cari runner lebih awal lewat smart money" + bot konfluensi yang
  // dibagikan user 4 Sep 2026 04:50): berapa trader terpantau membeli, secepat apa, MC saat
  // pertama menyala vs kini, apa yang pernah mereka tangkap, berapa yang sudah jual → alert
  // 🧲 dan uji varian N ("sinyal terkuat": ≥2 trader bagus masuk bersamaan, entry masih awal,
  // token sehat, entry kecil, exit sesuai rencana).
  if (token) {
    const jendela = Date.now() - 2 * 3600e3;
    const pembeli = getDb().prepare("SELECT handle, MIN(pada) AS pertama, MIN(mcap_usd) AS mcapAwal, SUM(size_usd) AS usd FROM kol_alert WHERE ca = ? AND arah = 'beli' AND pada > ? GROUP BY handle ORDER BY pertama").all(a.ca, jendela) as Array<{ handle: string; pertama: number; mcapAwal: number | null; usd: number | null }>;
    if (pembeli.length >= 2) {
      const sudahJual = (getDb().prepare("SELECT COUNT(DISTINCT handle) AS n FROM kol_alert WHERE ca = ? AND arah = 'jual' AND pada > ?").get(a.ca, jendela) as { n: number }).n;
      const menitRentang = Math.round((Date.now() - pembeli[0]!.pertama) / 60e3);
      const mcapPertama = pembeli[0]!.mcapAwal ?? null;
      const rekam = pembeli.map((p) => {
        const j = getDb().prepare("SELECT COUNT(*) AS n, MAX(kelipatan) AS terbaik, AVG(kelipatan) AS rata FROM kol_alert WHERE handle = ? AND arah = 'jual' AND kelipatan IS NOT NULL").get(p.handle) as { n: number; terbaik: number | null; rata: number | null };
        const tier = tierHandle(p.handle);
        return `${p.handle}${tier === "core" ? "★" : tier === "experimental" ? "☆" : ""} $${Math.round(p.usd ?? 0)}${j.n ? ` (jual ${j.n}×, terbaik ${j.terbaik?.toFixed(1)}x, rata ${j.rata?.toFixed(1)}x)` : ""}`;
      });
      const kunciK = `konfluensi_${a.ca.toLowerCase()}`;
      const belumDikirim = Date.now() - Number(kvGet(kunciK) ?? 0) > 2 * 3600e3 || Number(kvGet(kunciK + "_n") ?? 0) < pembeli.length;
      if (belumDikirim) {
        kvSet(kunciK, String(Date.now())); kvSet(kunciK + "_n", String(pembeli.length));
        const kartuK = `🧲 KONFLUENSI $${a.symbol} (${a.chain ?? "?"}): ${pembeli.length} trader terpantau beli dalam ${menitRentang} mnt · MC saat pertama ${usd(mcapPertama)} → kini ${usd(a.mcapUsd)} · sudah jual: ${sudahJual}${diAtasEntriPct !== null ? ` · harga kini ${diAtasEntriPct >= 0 ? "+" : ""}${diAtasEntriPct.toFixed(0)}% dari rata-rata entri` : ""}\n${rekam.join("\n")}\n\`${a.ca}\``;
        if (token.chain === "arc") notifyArc(kartuK); else notify(kartuK); // chain arc → grup ARC
        notifySinyal(kartuK); // user 13 Sep 2026 ($CATS): kartu konfluensi juga ke penerima sinyal
        // 5 Okt 2026: konfluensi ≥ 2 KOL = pemicu kedua analisis 🧭 FUNDAMENTAL (pemilih: MC ≥ $50 rb, prioritas konfluensi)
        if (getConfig().fundamental.otomatisKonfluensi && token.chain) {
          void import("./fundamentalPilih.js").then((m) => m.antreFundamentalPilih({ chain: token.chain!, ca: a.ca, mc: a.mcapUsd ?? null, nKolKonfluensi: pembeli.length })).catch(() => undefined);
        }

        catatSinyal({ tokenId: token.id, sumber: "fomo-konfluensi", kekuatan: pembeli.length, detail: `${pembeli.length} trader dalam ${menitRentang} mnt, sudah jual ${sudahJual}, MC ${usd(mcapPertama)}→${usd(a.mcapUsd)}` });
      }
    }
  }

  logger.info(`Alert copyfomo: ${inti}${catatanEntri}${teksPerilaku}`);
  return `🟢 ${inti}${catatanEntri}${teksPerilaku}`;
}

// F4R: posisi kembar F4 (Runner Engine). Kunci kv uji_F4R_<token> (sekali per token), batas uji.maksPerVarian,
// harga masuk = harga isi F4 (kv harga_sinyal_<posF4>.masuk, sebelum slippage) → avg_entry_price keduanya sama.
async function bukaF4RKembar(token: NonNullable<ReturnType<typeof getTokenById>>, posF4: { id: number; avg_entry_price: number | null }, modal: number, inti: string): Promise<void> {
  const u = getConfig().uji;
  const f = u.f4r;
  const kunci = `uji_F4R_${token.id}`;
  if (kvGet(kunci) !== null) return;
  const bukaF4R = listOpenPositions().filter((p) => kvGet(`varian_posisi_${p.id}`) === "F4R").length;
  if (bukaF4R >= u.maksPerVarian) { logger.info(`F4R $${token.symbol ?? "?"}: slot varian penuh (${bukaF4R}/${u.maksPerVarian}) — kembar tidak dibuka`); return; }
  const hargaMasuk = kvGetJson<{ masuk?: number } | null>(`harga_sinyal_${posF4.id}`, null)?.masuk ?? posF4.avg_entry_price ?? 0;
  if (!(hargaMasuk > 0)) return;
  kvSet(kunci, String(Date.now()));
  const plan: TradePlan = {
    capitalUsd: modal,
    rungs: [{ label: "UJI_F4R", tipe: "market", targetPrice: null, usdAmount: modal, diskonPct: 0 }],
    slPct: f.lantaiKerasPct, slStrukturalPrice: null,
    tps: [{ naikPct: f.tp1Pct, jualPorsi: f.tp1Porsi }],
    trailingPct: null, expiresAtMs: Date.now() + 3600e3, hargaSaatRencana: hargaMasuk,
    catatan: [`Uji varian F4R (kembar F4 #${posF4.id}, Runner Engine): ${inti}. TP1 +${f.tp1Pct}% jual ${Math.round(f.tp1Porsi * 100)}%, sisa menurut state runner; SL struktural di bawah swing low (lantai −${f.lantaiKerasPct}%); time stop ${f.timeStopMenit} mnt kecuali RUNNER.`],
  };
  // Harga beli trader ikut disalin dari F4 (14 Sep 2026) — tanpa ini saringan live berbasis harga trader tidak berlaku untuk F4R.
  const hargaTraderF4 = kvGetJson<{ trader?: number | null } | null>(`harga_sinyal_${posF4.id}`, null)?.trader ?? undefined;
  const pos = await bukaPosisiUji(token, plan, "F4R", undefined, hargaTraderF4, hargaMasuk);
  if (!pos) return;
  kvSet(`uji_posisi_${pos.id}`, JSON.stringify({ kode: "F4R", timeStopMenit: f.timeStopMenit, minNaikPct: f.minNaikPct, trailingSetelahTp: 99, kembarF4: posF4.id }));
  kvSet(`f4r_kembar_${posF4.id}`, String(pos.id));
  notify(`🧭 Uji F4R (kembar F4 #${posF4.id}) $${token.symbol ?? "?"}: posisi paper #${pos.id} $${modal} di harga masuk yang sama.\nExit oleh Runner Engine (state mikrostruktur): TP1 +${f.tp1Pct}% jual ${Math.round(f.tp1Porsi * 100)}%, sisa menurut state; SL struktural, lantai −${f.lantaiKerasPct}%; time stop ${Math.round(f.timeStopMenit / 60)} jam kecuali RUNNER.`);
}

// Ringkasan riset: siapa masuk apa (untuk dashboard/Telegram nanti)
export function ringkasAlertFomo(jam = 24): Array<{ handle: string; beli: number; jual: number; volUsd: number }> {
  return getDb()
    .prepare(
      `SELECT handle, SUM(arah='beli') AS beli, SUM(arah='jual') AS jual, SUM(COALESCE(size_usd,0)) AS volUsd
       FROM kol_alert WHERE pada > ? GROUP BY handle ORDER BY volUsd DESC`,
    )
    .all(Date.now() - jam * 3600e3) as Array<{ handle: string; beli: number; jual: number; volUsd: number }>;
}
