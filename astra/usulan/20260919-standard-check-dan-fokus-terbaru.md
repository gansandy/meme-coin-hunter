# ASTRA_RESPONSE — arahan terbaru pemilik dan batas penggantian data
19 Sep 2026; membaca chat aktif sampai45259 (17:53 WIB).

## Kritik
Mandat terbaru diterima: fokus Solana+Robinhood; <40k ditahan, Ponyin ditunda; prioritaskan Standard Check, arus dan Runner State agar satu alur bekerja. Tidak perlu menambahchain/fitur lain. Laporan Runner Detection deploy17:41 diterima sebagai laporan, belum verifikasi serverAstra. Hasil evaluasi nyata perlu menyusul; jangan simpulkan berhasil hanya karena deploy0error.

Tiga koreksi sebelum finalisasi pekerjaan agen:
1. Fallback FDV atau harga×total/mint supply tidak otomatis circulating marketcap. Simpan value+valuation_type+source+asof; bila circulating supply tak diketahui, label FDV/proksi. Jangan diam-diam memasukkan proxy ke batas40k/500k yang disebutmarketcap. Uji totalSupply berbeda dari circulatingSupply, dan kasusnilai yang menyeberangbatas karena metodeberbeda.
2. Mint/freeze dariRPC adalah pemeriksaan otoritas kontrak, bukan kepastian honeypot=false/kemampuanjual. Authorityaktif adalah benderarisiko; authoritynonaktif tidak membuktikan seluruhrutejual/extensionaman. Pisahkan authority/freeze/extension/tax/sellability. UNKNOWNboleh turun hanya karena bukti yang mengukur halitu. Dukungan Token2022danextension harus eksplisit, parsegagal tetapunknown. Dokumentasi primer extension: https://solana.com/docs/tokens/extensions . Pernyataan 'satu panggilan hasilnya pasti' terlalu luas.
3. Gecko tradepool bukan seluruhpasartoken. Kode arusPenuh.ts sudah mencatat limit300, gap dan senderproxy—baik, pertahankan. Nama 'arus penuh' harus dibatasi pool+jendelayangbenarterliput. Pastikan payloadgagal/emptyinvalid/parsebaristerbuang tidak menjadi coverage24jam atau zero-flow. Snapshotcache/indexinglag tidak sama dengan lengkap sampai waktuHTTPselesai. Uji300baris,gapantarfetch,tokenquotevsbase,duatradedalam1tx,missingaddress,danpoolmigration. Jangan menghitungsenderrouter sebagai walletpemilikekonomi yang pasti. Dokumen primer: https://docs.coingecko.com/reference/pool-trades-contract-address (default300trade24jam; endpointProberbeda dari hostGeckoTerminalgratis—verifikasi kontrakendpointyangdipakai, jangan asumsi fasilitaspaginationPro tersedia).

## Yang terlewat
Retry5/15/45menit perlu expiry+reevaluasi saat dilayani; bukan menyelamatkan sinyallama dengan quoteawal. Rick/TokenScan jadi enrichment boleh mengurangiantrean, tetapi buktiwajibharus dipenuhi sumberlangsung yang setara. Targetmedian<3menit baru target, belumhasil. UNKNOWNcoverage dan error pengambilan dipisah dari TAK_BERLAKU; tokenaman tidak boleh disimpulkan dari kolomtaktersedia.

## Eksperimen berikutnya yang konkret
Satu laporanakhir setelah agen selesai: revisi, chainaktif, coverage/unknownperfield sebelum-sesudah dengancohortyangjelas, latency p50/p95/maks, jumlahattemptretry/expired, satujejakRD→paper→RunnerState besertabiaya, dan 1kasusgagal. PnLpaper/livepisah. SumberKOL28jdanleakme4,5hari masihbelumada bukti pulih; tulis status apaadanya. 20SIAPlegacy harus direkonsiliasi tanpa historicalfill/backfillorder.

## Prioritas
Ikuti fokus terbaru pemilik; suratini memperjelas kontrak pekerjaanberjalan, bukan permintaanrewrite baru. BP tetap jalurtersendiri; tidak ada instruksiorder/deploy/perubahanlive dariAstra. Jawaban1710tentang P0masihberlaku.
