#!/usr/bin/env node
/*
 * PASANG PENJAGA PROSES RISET — mempersempit cron penjaga yang terlalu umum (18 Sep 2026).
 *
 * MASALAHNYA (Astra `astra/jawaban/STATUS-20260918-2.md` §"Operasi database"):
 *   "Cron membunuh semua 'node -e' berumur >30 menit terlalu umum; identifikasi hanya job riset milik proyek
 *    dengan lifecycle/timeout yang jelas, agar job sah tidak kena."
 * Cron yang terpasang ±08:45 WIB 18 Sep membunuh SETIAP proses `node -e` berumur > 30 menit di server —
 * termasuk proses sah milik orang/paket lain, dan termasuk (kelak) proses bot sendiri bila ia pernah dijalankan
 * lewat `node -e`. Itu penjaga yang menebak, bukan mengidentifikasi.
 *
 * PENGGANTINYA: hanya proses yang MENGAKU sebagai riset proyek ini yang boleh dibunuh. Tiga penanda, dan proses
 * harus memenuhi SALAH SATU:
 *   (a) env `MCH_RISET=1`                                  ← penanda utama, WAJIB dipakai skrip riset baru
 *   (b) cmdline mengandung `MCH_RISET=1`                    ← untuk `env MCH_RISET=1 node …`
 *   (c) cwd = /opt/memehunter DAN cmdline `node -e` / `tsx src2/alat/`  ← jaring pengaman skrip lama
 * Proses `systemd` `memecoinhunter` (bot) DIKECUALIKAN secara eksplisit, apa pun penandanya.
 *
 * SKRIP RISET KITA WAJIB:
 *   1. memakai penanda: `MCH_RISET=1 timeout 900 npx tsx src2/alat/<skrip>.ts`
 *   2. memakai `timeout` sendiri — penjaga adalah JARING TERAKHIR, bukan mekanisme kontrol utama;
 *   3. membaca SALINAN DB yang konsisten bila kuerinya berat (`sqlite3 hunter.db ".backup /tmp/riset.db"`),
 *      supaya reader berumur panjang tidak menahan checkpoint WAL (lihat job `pantau-db`).
 *
 * SKRIP INI TIDAK MENJALANKAN APA PUN DI SERVER. Ia hanya MENCETAK berkas + perintah yang harus dijalankan
 * oleh agen yang memang sedang men-deploy. Jalankan:  node scripts/pasang-penjaga-riset.cjs
 * (opsional: `--tulis <dir>` untuk menuliskan berkasnya ke direktori lokal agar bisa di-scp.)
 */
"use strict";
const fs = require("node:fs");
const path = require("node:path");

const UMUR_MENIT = 30;
const PENJAGA_PATH = "/usr/local/bin/penjaga-riset-mch.sh";
const LOG_PATH = "/var/log/penjaga-riset-mch.log";

const PENJAGA_SH = `#!/usr/bin/env bash
# PENJAGA PROSES RISET Meme Coin Hunter — dipasang oleh scripts/pasang-penjaga-riset.cjs.
# Membunuh HANYA proses riset milik proyek ini yang berumur > ${UMUR_MENIT} menit. Bukan setiap 'node -e'.
set -uo pipefail
UMUR_DETIK=$(( ${UMUR_MENIT} * 60 ))
LOG="${LOG_PATH}"
PROYEK="/opt/memehunter"

# PID bot (systemd) — JANGAN PERNAH dibunuh, apa pun penandanya.
BOT_PIDS="$(systemctl show -p MainPID --value memecoinhunter 2>/dev/null || true)"
if [ -n "\${BOT_PIDS}" ] && [ "\${BOT_PIDS}" != "0" ]; then
  BOT_PIDS="\${BOT_PIDS} $(pgrep -P "\${BOT_PIDS}" 2>/dev/null | tr '\\n' ' ' || true)"
fi

adalah_bot() {
  for p in \${BOT_PIDS:-}; do [ "\$1" = "\$p" ] && return 0; done
  return 1
}

# ps: pid, elapsed(detik), cmdline penuh.
ps -eo pid=,etimes=,args= | while read -r PID ETIME CMD; do
  [ -z "\${PID:-}" ] && continue
  [ "\${ETIME:-0}" -le "\${UMUR_DETIK}" ] && continue
  adalah_bot "\${PID}" && continue

  # (a) env penanda
  PENANDA=""
  if tr '\\0' '\\n' < "/proc/\${PID}/environ" 2>/dev/null | grep -qx 'MCH_RISET=1'; then
    PENANDA="env MCH_RISET=1"
  # (b) penanda di cmdline
  elif printf '%s' "\${CMD}" | grep -q 'MCH_RISET=1'; then
    PENANDA="cmdline MCH_RISET=1"
  else
    # (c) jaring pengaman: cwd proyek + bentuk perintah riset yang kita kenal
    CWD="\$(readlink -f "/proc/\${PID}/cwd" 2>/dev/null || true)"
    case "\${CWD}" in
      "\${PROYEK}"*)
        if printf '%s' "\${CMD}" | grep -Eq 'node +-e|tsx +src2/alat/'; then
          PENANDA="cwd proyek + node -e/tsx src2/alat"
        fi
        ;;
    esac
  fi
  [ -z "\${PENANDA}" ] && continue

  echo "\$(date -Is) BUNUH pid=\${PID} umur=\${ETIME}s penanda='\${PENANDA}' cmd=\${CMD}" >> "\${LOG}"
  kill -TERM "\${PID}" 2>/dev/null || true
  sleep 5
  kill -0 "\${PID}" 2>/dev/null && kill -KILL "\${PID}" 2>/dev/null || true
done
`;

const CRON = `# PENJAGA PROSES RISET Meme Coin Hunter (menggantikan cron 'pkill node -e' yang terlalu umum)
*/5 * * * * root ${PENJAGA_PATH} >/dev/null 2>&1
`;

const INSTRUKSI = `
╔══════════════════════════════════════════════════════════════════════════════════════════════════╗
║ PENJAGA PROSES RISET — INSTRUKSI PASANG (JANGAN dijalankan dari skrip ini)                        ║
╚══════════════════════════════════════════════════════════════════════════════════════════════════╝

Skrip ini TIDAK menyentuh server. Agen yang sedang men-deploy menjalankan langkah di bawah SENDIRI,
sesudah restart bot selesai dan log bersih.

1. LIHAT dulu cron penjaga lama yang terlalu umum (yang membunuh SEMUA 'node -e' > 30 mnt):
     ssh root@162.243.55.229 "crontab -l; ls -l /etc/cron.d/ | head -30; grep -rn 'node -e' /etc/cron.d/ /var/spool/cron 2>/dev/null"

2. SALIN penjaga baru & buat eksekutabel:
     scp penjaga-riset-mch.sh root@162.243.55.229:${PENJAGA_PATH}
     ssh root@162.243.55.229 "chmod 755 ${PENJAGA_PATH} && touch ${LOG_PATH}"

3. UJI KERING dulu — pastikan ia TIDAK memilih proses bot:
     ssh root@162.243.55.229 "bash -x ${PENJAGA_PATH} 2>&1 | tail -40; cat ${LOG_PATH}"
   Bot (systemd memecoinhunter) TIDAK boleh muncul sebagai kandidat. Kalau muncul: BATALKAN, jangan pasang.

4. Baru HAPUS cron lama, lalu pasang cron baru:
     ssh root@162.243.55.229 "crontab -l | grep -v 'node -e' | crontab -"
     scp penjaga-riset-mch.cron root@162.243.55.229:/etc/cron.d/penjaga-riset-mch
     ssh root@162.243.55.229 "chmod 644 /etc/cron.d/penjaga-riset-mch && systemctl restart cron"

5. CATAT di astra/STATUS.md: kapan cron lama dicabut, kapan yang baru terpasang.

── ATURAN UNTUK SEMUA SKRIP RISET KITA (wajib, mulai sekarang) ──────────────────────────────────────
  MCH_RISET=1 timeout 900 npx tsx src2/alat/<skrip>.ts
  • MCH_RISET=1 → penjaga bisa MENGIDENTIFIKASI, bukan menebak dari bentuk perintah;
  • timeout      → skrip mematikan dirinya sendiri; penjaga hanya jaring TERAKHIR;
  • kueri berat  → pakai SALINAN DB, bukan hunter.db hidup:
      sqlite3 /opt/memehunter/data/hunter.db ".backup /tmp/riset-\$(date +%s).db"
    Reader berumur panjang pada DB hidup menahan checkpoint WAL → WAL tumbuh tanpa batas
    (journal_size_limit BUKAN hard cap; lihat job 'pantau-db').
`;

function main() {
  const iTulis = process.argv.indexOf("--tulis");
  if (iTulis !== -1) {
    const dir = process.argv[iTulis + 1];
    if (!dir) { console.error("--tulis butuh direktori tujuan"); process.exit(1); }
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, "penjaga-riset-mch.sh"), PENJAGA_SH, { mode: 0o755 });
    fs.writeFileSync(path.join(dir, "penjaga-riset-mch.cron"), CRON);
    console.log(`Ditulis ke ${dir}: penjaga-riset-mch.sh, penjaga-riset-mch.cron`);
  } else {
    console.log("── penjaga-riset-mch.sh ──────────────────────────────────────────────────────────────");
    console.log(PENJAGA_SH);
    console.log("── /etc/cron.d/penjaga-riset-mch ─────────────────────────────────────────────────────");
    console.log(CRON);
  }
  console.log(INSTRUKSI);
}

main();
