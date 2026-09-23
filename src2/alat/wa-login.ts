// LOGIN WHATSAPP (sekali) — dijalankan PEMILIK di konsol server:
//   cd /opt/memehunter && npx tsx src2/alat/wa-login.ts
// Menampilkan QR di terminal → pindai dari HP (WhatsApp → Perangkat tertaut → Tautkan perangkat). Sesudah tersambung,
// sesi tersimpan di data/wa-auth dan skrip berhenti sendiri. Bot lalu membaca grup (config wa.aktif = true).
// Selama wa.aktif = false bot tidak membuka koneksi WhatsApp, jadi login ini aman dijalankan saat bot hidup.
// @ts-expect-error qrcode-terminal tidak punya tipe
import qrcode from "qrcode-terminal";
import { sambungWa, DIR_AUTH } from "../wa/klienWa.js";

console.log(`Menyiapkan login WhatsApp (sesi disimpan di ${DIR_AUTH}). QR berganti tiap ±20 detik — pindai yang terbaru.`);
let n = 0;
const sock = await sambungWa({
  bacaPesan: false,
  onQr: (qr) => { n++; console.log(`\n=== QR #${n} — WhatsApp → Perangkat tertaut → Tautkan perangkat ===`); qrcode.generate(qr, { small: true }); },
  onTerbuka: () => {
    console.log("\n✅ WhatsApp tersambung. Sesi tersimpan. Menutup dalam 5 detik…");
    setTimeout(() => { try { sock.end(); } catch { /* */ } process.exit(0); }, 5000);
  },
});
setTimeout(() => { console.log("Waktu habis (3 menit) tanpa pemindaian. Jalankan ulang bila perlu."); process.exit(1); }, 180_000);
