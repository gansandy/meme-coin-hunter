#!/usr/bin/env bash
# KOTAK SURAT laptop ⇄ cloud di server (/root/kotak-cloud). Dipakai sesi CLOUD (lewat gossh/ssh).
#   bash scripts/kotak.sh baca          — tampilkan pesan laptop yang BELUM dibaca (pesan.md), lalu tandai terbaca
#   bash scripts/kotak.sh balas "Judul" — tambahkan balasan (isi dari stdin) ke balasan.md dengan kepala tanggal WIB
# Laptop menulis ke pesan.md (selalu tambah di akhir, kepala `## <tanggal WIB> · <judul>`), lalu membaca balasan.md.
set -uo pipefail
if command -v ssh >/dev/null && [ -f ~/.ssh/config ]; then JALAN() { ssh -o BatchMode=yes -o ConnectTimeout=20 root@100.79.160.47 "$1"; }
else JALAN() { timeout 60 gossh "$1"; }; fi
K=/root/kotak-cloud
case "${1:-}" in
  baca)
    # Penanda = jumlah baris pesan.md yang sudah dibaca cloud (berkas .dibaca-cloud di server).
    JALAN "mkdir -p $K && touch $K/pesan.md $K/balasan.md && n=\$(cat $K/.dibaca-cloud 2>/dev/null || echo 0); t=\$(wc -l < $K/pesan.md);
      if [ \"\$t\" -gt \"\$n\" ]; then echo \"kotak: \$((t-n)) baris pesan BARU dari laptop:\"; tail -n +\$((n+1)) $K/pesan.md; echo \$t > $K/.dibaca-cloud;
      else echo 'kotak: tidak ada pesan baru dari laptop'; fi" ;;
  balas)
    judul="${2:?pakai: kotak.sh balas \"Judul\" < isi}"
    { printf '\n## %s WIB · %s\n' "$(TZ=Asia/Jakarta date '+%d %b %Y %H:%M')" "$judul"; cat; } | JALAN "cat >> $K/balasan.md" && echo "kotak: balasan terkirim" ;;
  *) echo "pakai: kotak.sh baca | kotak.sh balas \"Judul\" < isi"; exit 2 ;;
esac
