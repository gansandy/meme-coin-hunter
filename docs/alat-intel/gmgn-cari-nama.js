// gmgn-cari-nama.js — cari token BARU dengan nama/ticker tertentu di Solana & BSC lewat GMGN, tandai PEMIMPIN
// (anti-vamp, §3 "Japanese Ape") vs kemungkinan pool anomali. Jalankan di TAB gmgn.ai (mana pun, endpoint
// same-origin, tidak perlu di halaman token tertentu).
//
// CARA PAKAI: edit INPUT di bawah, jalankan lewat javascript_tool. Tidak perlu navigate dulu (fetch same-origin).
//
// KELUARAN: { kata, sesudahUnix, sol: [...], bsc: [...] }
//   tiap token: { chain, addr, nama, simbol, cocokPersis, createdAt, umurMenit, holder, mcp, athMc, launchpad,
//                 twitter, kolCount, totalFee, pemimpin, anomaliPool, alasanAnomali }
//   pemimpin = holder terbanyak di antara hasil DAN bukan anomali (lihat anomaliPool).
//
// BATASAN:
//   - search_v3 mengembalikan hasil TERATAS menurut relevansi/ATH GMGN, BUKAN daftar kronologis lengkap —
//     kalau ada > `limit` token dengan nama sama, sebagian tidak akan terlihat (lihat studi-token-katalis.md).
//   - anomaliPool = heuristik (holder < 10 TAPI mcp > $50K) dari playbook §2 — bukan analisis on-chain penuh
//     (bukan pengganti Bubblemaps/rugcheck untuk gerbang keamanan riil).
//   - `cocokPersis` membandingkan nama/simbol lowercase trim, bukan fuzzy matching sungguhan — nama dengan
//     emoji/spasi ekstra bisa keliru dianggap "mirip".
//   - endpoint /vas/api/v1/search_v3 tidak resmi didokumentasikan GMGN (ditemukan lewat inspeksi jaringan
//     24-25 Sep 2026) — bisa berubah sewaktu-waktu tanpa pemberitahuan.

(async () => {
  const INPUT = {
    kata: ["jirachi"], // <-- EDIT: daftar kata/ticker/nama yang dicari
    sesudahUnix: 1790240000, // <-- EDIT: hanya token created_at >= nilai ini yang dianggap "baru"
  };

  async function cariSatuChain(chain, kata) {
    const url = `/vas/api/v1/search_v3?chain=${chain}&q=${encodeURIComponent(kata)}&limit=20`;
    try {
      const r = await fetch(url, { credentials: "include" });
      if (!r.ok) return { kata, chain, error: `HTTP ${r.status}` };
      const j = await r.json();
      const coins = (j && j.data && j.data.coins) || [];
      return { kata, chain, coins };
    } catch (e) {
      return { kata, chain, error: String(e) };
    }
  }

  function olah(coins, kataAsli) {
    const baru = coins.filter((c) => c.created_at && c.created_at >= INPUT.sesudahUnix);
    const kataLower = kataAsli.trim().toLowerCase();
    const diolah = baru.map((c) => {
      const holder = c.holder_count || 0;
      const mcp = Number(c.mcp) || 0;
      const anomali = holder < 10 && mcp > 50000;
      return {
        chain: c.chain,
        addr: c.address,
        nama: c.name,
        simbol: c.symbol,
        cocokPersis: (c.name || "").trim().toLowerCase() === kataLower || (c.symbol || "").trim().toLowerCase() === kataLower,
        createdAt: c.created_at,
        umurMenit: c.created_at ? Math.round((Date.now() / 1000 - c.created_at) / 60) : null,
        holder,
        mcp,
        athMc: Number(c.ath_market_cap) || null,
        launchpad: c.launchpad_platform || c.launchpad || null,
        twitter: c.token_link ? c.token_link.twitter_username || null : null,
        kolCount: c.kol_count || 0,
        totalFee: Number(c.total_fee) || 0,
        anomaliPool: anomali,
        alasanAnomali: anomali ? `holder ${holder} < 10 tapi MC $${Math.round(mcp)} > $50K` : null,
      };
    });
    const kandidatPemimpin = diolah.filter((t) => !t.anomaliPool);
    const maxHolder = kandidatPemimpin.reduce((m, t) => Math.max(m, t.holder), -1);
    for (const t of diolah) t.pemimpin = !t.anomaliPool && t.holder === maxHolder && maxHolder >= 0;
    return diolah;
  }

  const hasil = { kata: INPUT.kata, sesudahUnix: INPUT.sesudahUnix, sol: [], bsc: [] };
  for (const kata of INPUT.kata) {
    const s = await cariSatuChain("sol", kata);
    hasil.sol.push({ kata, error: s.error || null, token: s.coins ? olah(s.coins, kata) : [] });
    await new Promise((r) => setTimeout(r, 400));
    const b = await cariSatuChain("bsc", kata);
    hasil.bsc.push({ kata, error: b.error || null, token: b.coins ? olah(b.coins, kata) : [] });
    await new Promise((r) => setTimeout(r, 400));
  }
  return hasil;
})();
