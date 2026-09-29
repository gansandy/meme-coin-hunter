// Uji penulisTweet (29 Sep 2026): pemetaan jawaban fxtwitter, aturan F1, baris kartu. Tanpa jaringan.
import { petakanFx, nilaiF1, barisPenulis, idTweet } from "../belajar/penulisTweet.js";

let gagal = 0, lulus = 0;
function uji(nama: string, ok: boolean, info?: unknown): void {
  if (ok) { lulus++; return; }
  gagal++;
  console.log(`GAGAL: ${nama}`, info ?? "");
}

const T = Date.parse("2026-09-26T07:19:00Z");
const fx = (followers: number, menitSebelum: number, ver: string | null = "individual") => ({
  code: 200, tweet: { text: "It's going to be called Kardashev Research.", created_timestamp: Math.floor((T - menitSebelum * 60_000) / 1000), views: 500_000, likes: 3000,
    author: { screen_name: "beffjezos", followers, verification: { type: ver } } },
});

uji("idTweet x.com", idTweet("https://x.com/beffjezos/status/2103?s=46")?.id === "2103");
uji("idTweet twitter.com", idTweet("https://twitter.com/Elonmusk/status/99")?.handle === "Elonmusk");
uji("idTweet bukan status", idTweet("https://x.com/beffjezos") === null);

const p = petakanFx("1", fx(304_177, 3));
uji("peta follower", p.follower === 304_177 && p.handle === "beffjezos" && p.verifikasi === "individual" && p.gagal === null, p);
uji("peta waktu ms", p.tweetPada === T - 3 * 60_000, p.tweetPada);
uji("peta tanpa tweet → gagal", petakanFx("2", { code: 404 }).gagal === "fx code 404");

uji("F1 lolos: persona 304K, 3 mnt, MC 9K", nilaiF1(p, 8_754, T).lolos);
uji("F1 tolak <100K", !nilaiF1(petakanFx("3", fx(90_000, 3)), 9_000, T).lolos);
uji("F1 tolak ≥1 jt (Elon/media)", !nilaiF1(petakanFx("4", fx(241_000_000, 3)), 9_000, T).lolos);
uji("F1 tolak organisasi", !nilaiF1(petakanFx("5", fx(500_000, 3, "organization")), 9_000, T).lolos);
uji("F1 tolak tweet lama (7,5 j — KARDASHEV tiruan kedua)", !nilaiF1(petakanFx("6", fx(304_177, 450)), 9_000, T).lolos);
uji("F1 tolak MC ≥ $30K", !nilaiF1(p, 41_000, T).lolos);
uji("F1 MC tak diketahui tidak menolak", nilaiF1(p, null, T).lolos);
uji("F1 tanpa penulis", nilaiF1(null, 9_000, T).alasan === "tanpa tweet sumber");
uji("F1 data gagal", !nilaiF1(petakanFx("7", null), 9_000, T).lolos);

const b = barisPenulis(p, nilaiF1(p, 8_754, T), T + 60_000) ?? "";
uji("baris kartu memuat handle & follower & F1", b.includes("@beffjezos") && b.includes("304K") && b.includes("🟢 F1"), b);
uji("baris kartu escape HTML", (barisPenulis({ ...p, teks: "<b>x</b>" }, null, T) ?? "").includes("&lt;b&gt;"));
uji("baris kartu null bila gagal", barisPenulis(petakanFx("8", null), null, T) === null);

console.log(`uji-penulis-tweet: ${lulus} lulus, ${gagal} gagal`);
if (gagal) process.exit(1);
