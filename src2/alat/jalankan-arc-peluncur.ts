// Jalankan satu siklus ringkasan peluncur Arc dan cetak hasilnya: npx tsx src2/alat/jalankan-arc-peluncur.ts
//
// Dipakai sesudah deploy (job arc-peluncur baru berdenyut 10 menit kemudian) dan untuk memeriksa bahwa
// /arc peluncur benar-benar menjawab — jalur kode yang dipanggil di sini persis sama dengan perintah Telegram.
// Hanya menulis ke tabel turunan arc_peluncur; tidak menyentuh posisi, tidak mengirim pesan apa pun.
import { arcPeluncurTick, teksPeluncur } from "../belajar/arcPeluncur.js";

await arcPeluncurTick();
console.log(teksPeluncur(10));
process.exit(0);
