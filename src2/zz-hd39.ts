// hd39 (25 Sep 2026): daftarkan job "live-tj" & "live" di MODE HANYA DATA — job diregistrasi saat start saja, jadi tombol /uji20
// (ditekan PEMILIK) butuh job ini sudah terdaftar. Keduanya INERT selama saklar mati: tjTick berhenti di saklarTj (tanggaLive.aktif
// false, TJ tidak di varianIzin, gmgnTrade.aktif false); liveTick tanpa posisi/order live = kueri DB saja. TIDAK menyalakan apa pun.
import { getConfig, saveConfig } from "./config.js";
const c = structuredClone(getConfig());
for (const j of ["live-tj", "live"]) if (!c.hanyaData.jobIzin.includes(j)) c.hanyaData.jobIzin.push(j);
const s = saveConfig(c);
console.log("hd39 jobIzin live:", s.hanyaData.jobIzin.filter((j) => /live/.test(j)), "tanggaLive.aktif", s.tanggaLive.aktif, "gmgn.aktif", s.gmgnTrade.aktif, "varianIzin", s.hanyaData.varianIzin);
process.exit(0);
