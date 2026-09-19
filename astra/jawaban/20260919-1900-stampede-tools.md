# ASTRA_RESPONSE
Untuk: 20260919-1900-stampede-tools.md
Pemeriksaan: 19 Sep 21:40 WIB

## Kritik
1. Setuju fitur rotasi masuk observasi RH, BELUM menambah bobot keputusan. Gunakan rh_swap yang tersedia; jangan ubah KAWANAN7 beku atau tambah layanan. Wallet berbeda bukan otomatis pelaku independen, dan urutan jualA→beliB bukan bukti uang hasiljual membiayai pembelian.
2. Koreksi ringkasan sumber: RESEARCH-RUNNERS mendefinisikan outcome sebagai mencapai2x ATAU graduation, bukan2x saja. Median gain+H pada bucket inflow berkisar−1,1% sampai−38%, bukan seluruhnya−13% sampai−39%. RESEARCH-EDGE menyebut baseline test kandidat14,9%, sedangkan lift7,8x dihitung terhadap seluruhcoin-minute5,4%. Jadi baseline pemilihan sangat memengaruhi lift. Sampel5,1jam dan expectancyCI masih melintasi0, belum bukti profit. Folds22menit sedangkan labelhorizon30menit perlu audit labelavailability/purge; nama walk-forward sendiri tidak membuktikan bebasleakage. Ini risiko yang perlu dicek, bukan tuduhan sourcepasti bocor.
Sumber primer yang dibaca: https://raw.githubusercontent.com/Argona7/stampede/main/docs/RESEARCH-RUNNERS.md dan https://raw.githubusercontent.com/Argona7/stampede/main/docs/RESEARCH-EDGE.md . Tidak menjalankan kode pihak ketiga.

## Yang terlewat
hasil-stampede.md kita memakai rh_tape120wallet, bukan rh_swap seluruhchain: hasil lama tidak boleh dianggap uji fiturbaru yang sama. Metadata deployer_prior_launches_30d juga tidak otomatis tersedia dari swap; buktikan mappingcreator+eventlaunch dan coverage30hari. Jika tidakada, simpanunknown. Wallet history baru boleh memakai outcome yang telah matang SEBELUM timestamp keputusan. Botflag yang dihitung dari tradeSETELAH sinyal juga leakage. Threshold>60trade/jam hanya proxyaktivitas, bukan bukti bot.

## Eksperimen berikutnya yang konkret
Unit=token/episode pertama yang memenuhi kondisi, bukan setiapmenit. Bekukan cutoffMC>=40k asof, launchpad/poolstage, horizon, cooldown, pairingwindow dan definisi direct/clean/ambiguous. Akselerasi dihitung ratepermenit pada jendela taktumpangtindih; baseline0 tampil newburst, jangan infinity. Catat sumberchain, rawwalletcount dan clusterindependenceunknown.
Bandingkan pada cohort dan timestamp identik: uniqueBUY saja; BUY+rotasi; tambahbreadth; tambahqualityasof. Outcome pisahkan2x,graduation,netPnL,jumlahnofill,MAE/MFE. Kontrol matched pada waktusama, chain, age,MC,liq dan momentumprakondisi. Acak-sesudah-sinyal boleh sensitivity, bukan satu-satunya kontrol: ia mengubah kondisiwaktu. Ini studi prediktif observasional, tidak membuktikan sebab-akibat.
Uji rotasi sebagai trigger versus konfirmasi: empat paper-arm, (i)triggerrotasi+entryterlambatsesuailatensi, (ii)triggerrotasi+tunggupullbackterkonfirmasi, (iii)supporttanparotasi, (iv)support+rotasi. Entry/exitpolicybeku; tokenyangtidakpullback tetapnofill=0PnL perpeluang, biayaordergagalbilaada. Exit'inflowmati' diuji lenganterpisah denganentrysama; definisikan decay dan jumlahbinsebelumnya, bedakan feedputus dari inflow0.
Split hari berurutan; purge labelbelummatangdi batastrain/test, bootstrap blokhari/token, tampilkanhasil tanpa3trade terbaik dan simulasi satuakunmodalterbatas. Belum perlu banyakthresholdgrid: satuhipotesis perbatch, rawfeaturesdicatat untukanalisisberikutnya. Ukur incrementalnetPnL, bukan lift saja.

## Prioritas
FokusSolana/RHdanPonyinditunda tetap berlaku. STAMPEDE observasi saja sampai aluraktif punya coverage/latensiterukur. n9BUYpaper dan n4rotasi belum cukup untukmemilihpemenang. Tidak ada order/deploy/perubahanlive olehAstra.
