#!/usr/bin/env bash
# GERBANG PEMBACA X → BOT (28 Sep 2026, P4). Dipasang sebagai PERINTAH-PAKSA kunci SSH server browser di authorized_keys server
# bot (oleh laptop), mis.:
#   command="/opt/memehunter/src2/alat/pembaca-masuk.sh",from="100.110.122.97",no-pty,no-port-forwarding,no-agent-forwarding,no-X11-forwarding ssh-ed25519 AAAA… pembaca-x@browser
# Hanya lima subperintah (dibaca dari $SSH_ORIGINAL_COMMAND); JSON masuk lewat stdin (≤ 2 MB). Tidak ada shell bebas.
#   kol-handle            → JSON handle kolCall + tweet terakhir tercatat
#   kol-masuk             → stdin JSON posting → kol-call-masuk.ts masuk
#   xriset-antre <n≤5>    → JSON antrean riset X (baris ditandai 'diambil')
#   xriset-hasil          → stdin JSON hasil → x-riset.ts hasil
#   tokoh-masuk           → stdin JSON cuitan tokoh → x-tokoh-masuk.ts masuk
set -uo pipefail
cd /opt/memehunter || exit 1
export LOG_LEVEL=error
read -r -a arg <<< "${SSH_ORIGINAL_COMMAND:-}"
tsx() { nice -n 15 node_modules/.bin/tsx "$@"; }
masukStdin() {
  local f; f=$(mktemp /tmp/pembaca-XXXXXX.json) || exit 1
  head -c 2097152 > "$f"
  tsx "$1" "$2" "$f"; local rc=$?
  rm -f "$f"; return $rc
}
case "${arg[0]:-}" in
  kol-handle)   tsx src2/alat/kol-call-masuk.ts handle ;;
  kol-masuk)    masukStdin src2/alat/kol-call-masuk.ts masuk ;;
  xriset-antre) n="${arg[1]:-2}"; [[ "$n" =~ ^[1-5]$ ]] || n=2; tsx src2/alat/x-riset.ts antre "$n" ;;
  xriset-hasil) masukStdin src2/alat/x-riset.ts hasil ;;
  tokoh-masuk)  masukStdin src2/alat/x-tokoh-masuk.ts masuk ;;
  *) echo "pembaca-masuk: subperintah ditolak" >&2; exit 2 ;;
esac
