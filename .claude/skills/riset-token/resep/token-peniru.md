# Token peniru
1. `search_v3?q=<SIMBOL>` di chain itu → semua CA bernama sama (buang wNAMA/tNAMA = wrapper).
2. Token info batch → lahir, creator, holder, liquidity, MC.
3. Asli = lahir paling awal dengan likuiditas nyata & holder terbanyak (cek juga link X di DexScreener `api.dexscreener.com/latest/dex/tokens/<CA>`). Peniru: liq ≈ $0, MC besar palsu.
4. Kreator yang membuat ≥2 peniru → catat di temuan.md.
Catatan: `twitter_create_token_count` GMGN menghitung semua token yang memakai akun X itu (peniru termasuk), BUKAN token buatan dev.
