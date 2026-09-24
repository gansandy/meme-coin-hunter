// gmgn-poster-pegang.js — "wallets don't lie, people do" (PDF §4/§5): apakah wallet/KOL yang posting bullish
// tentang token ini MASIH PEGANG atau sudah jual. Jalankan di TAB gmgn.ai (same-origin fetch, tidak perlu di
// halaman token tertentu).
//
// CARA PAKAI: edit INPUT (wallet ATAU handle — cukup satu), jalankan lewat javascript_tool.
//
// LOGIKA:
//   - Sumber TUNGGAL: daftar top trader token ini (`token_traders`, diurutkan profit, limit 100). Endpoint
//     wallet_activity/wallet_stat resmi GMGN memerlukan token sesi (Authorization Bearer) yang tidak bisa
//     dibaca lewat fetch same-origin biasa dari sini (balasannya 401 "empty token") — didokumentasikan sebagai
//     batasan, BUKAN diam-diam diganti data lain.
//   - wallet diketahui → cari langsung di daftar.
//   - hanya handle → cocokkan `twitter_username` di daftar top trader token ini (lemah: hanya wallet yang MASUK
//     top 100 profit token ini yang bisa ketemu; wallet KOL yang rugi/kecil di token ini tidak akan muncul).
//
// KELUARAN (wallet ditemukan):
//   { ca, chain, dicariDenganWallet|dicariDenganHandle, ditemukan:true, wallet:{address,handle,tagGmgn,
//     tagsExtra,masihPegang,persenTerjual,saldoUsdSekarang,profitUsd,realizedProfitUsd,jumlahBeli,jumlahJual} }
// KELUARAN (tidak ditemukan): { ..., ditemukan:false, alasan, jumlahTraderDicek }
//
// BATASAN:
//   - `masihPegang` didekati dari sell_amount_percentage < 1 ATAU usd_value saat ini > 0 di token INI SAJA —
//     bukan seluruh portofolio wallet, dan tidak menghitung transfer keluar ke wallet lain (lihat memori
//     fw-verifikasi-beli.md: transfer masuk ≠ beli, prinsip yang sama berlaku terbalik untuk keluar).
//   - Daftar top trader dibatasi `limit` (default 100) — wallet kecil di luar top 100 profit token ini tidak
//     akan pernah ketemu meski benar-benar berdagang di token ini.
//   - endpoint /vas/api/v1/token_traders tidak resmi didokumentasikan GMGN — ditemukan lewat inspeksi jaringan
//     24-25 Sep 2026, bisa berubah.

(async () => {
  const INPUT = {
    ca: "HMD6LV9hj6SdSKF4oTd7dYTVUhVL8MzYvPZYgb7BQSrW", // <-- EDIT: contract address token
    chain: "sol", // <-- EDIT: sol | bsc | base | ...
    wallet: null, // <-- EDIT: alamat wallet persis, ATAU isi handle di bawah (bukan keduanya)
    handle: null, // <-- EDIT: handle X tanpa @ (mis. "gardenersbed")
    limit: 100,
  };

  const url = `/vas/api/v1/token_traders/${INPUT.chain}/${INPUT.ca}?limit=${INPUT.limit}&orderby=profit&direction=desc`;
  let list = [];
  try {
    const r = await fetch(url, { credentials: "include" });
    if (!r.ok) return { ca: INPUT.ca, chain: INPUT.chain, error: `HTTP ${r.status} dari token_traders` };
    const j = await r.json();
    list = (j && j.data && j.data.list) || [];
  } catch (e) {
    return { ca: INPUT.ca, chain: INPUT.chain, error: String(e) };
  }

  function ringkas(t) {
    const masihPegang = (t.sell_amount_percentage || 0) < 0.999 || (t.usd_value || 0) > 1;
    return {
      address: t.address,
      handle: t.twitter_username || null,
      tagGmgn: t.wallet_tag_v2 || null,
      tagsExtra: t.maker_token_tags || [],
      masihPegang,
      persenTerjual: t.sell_amount_percentage != null ? Math.round(t.sell_amount_percentage * 1000) / 10 : null,
      saldoUsdSekarang: t.usd_value || 0,
      profitUsd: t.profit != null ? Math.round(t.profit) : null,
      realizedProfitUsd: t.realized_profit != null ? Math.round(t.realized_profit) : null,
      jumlahBeli: t.buy_tx_count_cur || 0,
      jumlahJual: t.sell_tx_count_cur || 0,
    };
  }

  const dasar = { ca: INPUT.ca, chain: INPUT.chain, jumlahTraderDicek: list.length };

  if (INPUT.wallet) {
    const found = list.find((t) => (t.address || "").toLowerCase() === INPUT.wallet.toLowerCase());
    if (!found) return { ...dasar, dicariDenganWallet: INPUT.wallet, ditemukan: false, alasan: "wallet tidak ada di top " + INPUT.limit + " trader token ini" };
    return { ...dasar, dicariDenganWallet: INPUT.wallet, ditemukan: true, wallet: ringkas(found) };
  }

  if (INPUT.handle) {
    const h = INPUT.handle.replace(/^@/, "").toLowerCase();
    const found = list.find((t) => (t.twitter_username || "").toLowerCase() === h);
    if (!found) return { ...dasar, dicariDenganHandle: INPUT.handle, ditemukan: false, alasan: "handle tidak cocok dengan twitter_username trader mana pun di daftar ini" };
    return { ...dasar, dicariDenganHandle: INPUT.handle, ditemukan: true, wallet: ringkas(found) };
  }

  return { ...dasar, error: "isi INPUT.wallet atau INPUT.handle" };
})();
