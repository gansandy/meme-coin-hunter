# Baca kontrak (EVM)
1. Blockscout MCP: `__unlock_blockchain_analysis__` sekali → session_id. Kuota gratis 8 panggilan/sesi! Robinhood chain_id 4663. (robinhoodchain.blockscout.com REST diblok Cloudflare dari curl.)
2. `inspect_contract_code` (tanpa file → metadata + daftar file; lalu file utama). `get_address_info` → is_verified, creator, holder.
3. Checklist: mint baru, pajak, blacklist/pause/maxTx, owner & renounce, proxy/upgrade, hook (Uniswap v4) & siapa yang bisa ganti, ke mana suplai awal.
4. Bedakan klaim deskripsi/pemasaran vs kode. Kode tidak terverifikasi = tidak bisa dibuktikan → katakan begitu.
5. Launchpad punya API? cek `/api/v1` situsnya (contoh Ignition: `https://www.ignition.family/api/v1/launches`, `/launches/<CA>` → owner, hook, factory).
