// gmgn-dev.js — reputasi deployer (pr6spr §"dev pernah membuat coin tembus jutaan?", video $75K "reputasi
// deployer"): dev pabrik serial vs baru, token sebelumnya pernah ATH berapa, berapa kali ganti nama X.
// Jalankan di TAB gmgn.ai (same-origin fetch).
//
// CARA PAKAI: edit INPUT (ca + chain), jalankan lewat javascript_tool.
//
// LOGIKA (dua panggilan berurutan):
//   1) search_v3 dengan q=<CA PERSIS> → dapat address creator + sinyal Twitter token INI (twitter_rename_count,
//      twitter_change_flag, kol_count, total_fee, holder_count, ath_market_cap).
//   2) dev_created_tokens/<chain>/<creator> → daftar SEMUA token lain yang dibuat wallet creator itu (dibatasi
//      API, kemungkinan n=20, lihat batasan), dengan ATH terbaik & berapa yang "mati" (< $10K).
//
// KELUARAN:
//   { ca, chain, tokenIni: {creator, holderCount, kolCount, athMc, totalFee, twitterRenameCount, twitterChangeFlag},
//     dev: { jumlahTokenTerlihat, athTerbaik:{token,simbol,athMc}, matiDiBawah10rb, tokenLain:[...] },
//     ringkasan: "dev pabrik (>=Nx) | dev baru (1 token) | dev kecil (2-Nx)" }
//
// BATASAN:
//   - `mutil_window_token_info` (endpoint yang disebut di PROSEDUR-RISET-NP.md untuk rename/delete history)
//     TIDAK ditemukan aktif saat pengujian 24-25 Sep 2026 (404 di semua path yang dicoba) — diganti
//     `twitter_rename_count`/`twitter_change_flag` dari search_v3, yang mengukur hal yang sama (info berubah
//     nama akun) tapi bukan endpoint yang sama persis; kalau butuh riwayat nama LENGKAP (bukan cuma hitungan),
//     itu belum tersedia lewat alat ini.
//   - `dev_created_tokens` tampak dibatasi ukuran halaman (n<=20 pada sampel 24 Sep) — jumlah token per dev di
//     bawah ini adalah BATAS BAWAH (>=), bukan jumlah total sebenarnya bila dev sangat produktif.
//   - search_v3 by CA mengembalikan token itu sendiri (biasanya match tunggal); tapi tetap tunduk pada
//     batasan search_v3 umum (hasil "teratas", bukan indeks penuh) — dalam kasus langka bisa kosong walau CA valid.

(async () => {
  const INPUT = {
    ca: "HMD6LV9hj6SdSKF4oTd7dYTVUhVL8MzYvPZYgb7BQSrW", // <-- EDIT
    chain: "sol", // <-- EDIT
  };

  const rSearch = await fetch(`/vas/api/v1/search_v3?chain=${INPUT.chain}&q=${INPUT.ca}&limit=5`, { credentials: "include" });
  if (!rSearch.ok) return { ca: INPUT.ca, chain: INPUT.chain, error: `HTTP ${rSearch.status} dari search_v3` };
  const jSearch = await rSearch.json();
  const coin = ((jSearch.data && jSearch.data.coins) || []).find((c) => c.address === INPUT.ca) || (jSearch.data && jSearch.data.coins && jSearch.data.coins[0]);
  if (!coin) return { ca: INPUT.ca, chain: INPUT.chain, error: "token tidak ditemukan lewat search_v3 (CA salah, atau token terlalu baru/kecil untuk terindeks)" };

  const tokenIni = {
    creator: coin.creator || null,
    holderCount: coin.holder_count || 0,
    kolCount: coin.kol_count || 0,
    athMc: Number(coin.ath_market_cap) || null,
    totalFee: Number(coin.total_fee) || 0,
    twitterRenameCount: coin.twitter_rename_count || 0,
    twitterChangeFlag: !!coin.twitter_change_flag,
  };

  if (!tokenIni.creator) return { ca: INPUT.ca, chain: INPUT.chain, tokenIni, dev: null, ringkasan: "creator tidak diketahui dari search_v3" };

  const rDev = await fetch(`/api/v1/dev_created_tokens/${INPUT.chain}/${tokenIni.creator}`, { credentials: "include" });
  if (!rDev.ok) return { ca: INPUT.ca, chain: INPUT.chain, tokenIni, dev: { error: `HTTP ${rDev.status} dari dev_created_tokens` } };
  const jDev = await rDev.json();
  const tokens = (jDev.data && jDev.data.tokens) || [];

  const tokenLain = tokens.map((t) => ({
    address: t.token_address,
    simbol: t.symbol,
    athMc: Number(t.token_ath_mc) || 0,
    mcSaatIni: Number(t.market_cap) || 0,
    holder: t.holders || 0,
    mati: (Number(t.token_ath_mc) || 0) < 10000,
  }));
  const athTerbaik = tokenLain.reduce((best, t) => (!best || t.athMc > best.athMc ? t : best), null);
  const matiDiBawah10rb = tokenLain.filter((t) => t.mati).length;

  let ringkasan;
  if (tokenLain.length <= 1) ringkasan = "dev baru/sekali pakai (1 token termasuk ini terlihat lewat API)";
  else if (tokenLain.length >= 10) ringkasan = `dev pabrik serial (>=${tokenLain.length} token terlihat)`;
  else ringkasan = `dev kecil (${tokenLain.length} token terlihat)`;

  return {
    ca: INPUT.ca,
    chain: INPUT.chain,
    tokenIni,
    dev: {
      creator: tokenIni.creator,
      jumlahTokenTerlihat: tokenLain.length,
      athTerbaik,
      matiDiBawah10rb,
      tokenLain,
    },
    ringkasan,
  };
})();
