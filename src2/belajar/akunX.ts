// AKUN X TOKEN untuk kartu ⚡ EARLY (26 Sep 2026, pemilik: "dicek juga x nya. Follower berapa. Gonta ganti ga. Kalau follower 5 ya sampah.
// Kalau follower 5k ya luar biasa ... Kalau ga ada x ya penilaian lebih jelek. At least ditaruh keterangannya").
// Username X dari GMGN token info (link.twitter_username); profil dari API publik FxTwitter (api.fxtwitter.com/<username>, tanpa login):
// follower, following, tweet, tanggal dibuat, id akun, bio. GANTI NAMA dideteksi dari riwayat kita sendiri: id akun yang sama pernah
// terlihat dengan username lain (kv x_id_<id>), atau username yang sama dulu milik id lain (kv x_nama_<username>). Riwayat mulai 26 Sep,
// jadi rename sebelum bot pertama kali melihat akun itu tidak terdeteksi (ditulis apa adanya di kartu: "belum ada riwayat").
import { getJson } from "../util/http.js";
import { kvGet, kvSet } from "../db/database.js";

export interface AkunX {
  username: string | null; ada: boolean; followers: number | null; following: number | null; tweets: number | null;
  dibuatMs: number | null; id: string | null; bioAdaCa: boolean; gantiNama: string | null; galat: string | null;
}

interface JawabFx { code?: number; user?: { screen_name?: string; id?: string; followers?: number; following?: number; tweets?: number; joined?: string; description?: string } }

/** Baca profil X (≤ 4 dtk, cache 30 mnt). Galat jaringan → galat terisi, `ada` false tetapi BUKAN bukti tidak ada akun. */
export async function cekAkunX(username: string | null, ca: string, ambil: (u: string) => Promise<JawabFx> = (u) =>
  getJson<JawabFx>(`https://api.fxtwitter.com/${encodeURIComponent(u)}`, { timeoutMs: 4000, retries: 0, cacheTtlMs: 30 * 60_000, headers: { "User-Agent": "Mozilla/5.0" } }),
): Promise<AkunX> {
  const kosong: AkunX = { username, ada: false, followers: null, following: null, tweets: null, dibuatMs: null, id: null, bioAdaCa: false, gantiNama: null, galat: null };
  const u = (username ?? "").trim().replace(/^@/, "");
  if (!u) return kosong;
  let j: JawabFx;
  try { j = await ambil(u); } catch (err) { return { ...kosong, galat: String(err).slice(0, 80) }; }
  if (!j?.user || (j.code && j.code !== 200)) return { ...kosong, galat: j?.code === 404 ? null : `kode ${j?.code ?? "?"}` };
  const x = j.user;
  const id = x.id ? String(x.id) : null;
  let gantiNama: string | null = null;
  const nama = (x.screen_name ?? u).toLowerCase();
  if (id) {
    const lama = kvGet(`x_id_${id}`);
    if (lama && lama !== nama) gantiNama = `dulu @${lama}`;
    kvSet(`x_id_${id}`, nama);
    const idLama = kvGet(`x_nama_${nama}`);
    if (idLama && idLama !== id) gantiNama = gantiNama ?? `username ini dulu milik akun lain`;
    kvSet(`x_nama_${nama}`, id);
  }
  const dibuat = x.joined ? Date.parse(x.joined) : NaN;
  return {
    username: x.screen_name ?? u, ada: true, followers: x.followers ?? null, following: x.following ?? null, tweets: x.tweets ?? null,
    dibuatMs: Number.isFinite(dibuat) ? dibuat : null, id, bioAdaCa: !!(x.description && x.description.includes(ca)), gantiNama, galat: null,
  };
}

/** Ambang tingkat follower (pemilik 26 Sep: "follower 5 ya sampah, 5k luar biasa"); batas bawah "kecil" = followerMin config. */
export const TINGKAT_FOLLOWER = { luarBiasa: 5000, bagus: 1000 } as const;
export type TingkatFollower = "luar biasa" | "bagus" | "kecil" | "sangat kecil";
/** FUNGSI MURNI: tingkat follower tanpa HTML/emoji (dipakai Cek CA 𝕏 & PROYEK, 3 Okt 2026). */
export function tingkatFollower(f: number, followerMin: number): TingkatFollower {
  return f >= TINGKAT_FOLLOWER.luarBiasa ? "luar biasa" : f >= TINGKAT_FOLLOWER.bagus ? "bagus" : f >= followerMin ? "kecil" : "sangat kecil";
}
export const IKON_TINGKAT_FOLLOWER: Record<TingkatFollower, string> = { "luar biasa": "🟢🟢 luar biasa", bagus: "🟢 bagus", kecil: "🟡 kecil", "sangat kecil": "🔴 sangat kecil (sampah)" };

/** FUNGSI MURNI: baris kartu + bendera ⑥ (tanpa X / ganti nama / follower < followerMin). Tingkat follower = keterangan saja. */
export function nilaiAkunX(x: AkunX, nowMs: number, followerMin: number): { bendera: boolean; teks: string } {
  if (x.galat) return { bendera: false, teks: `𝕏 ❔ profil @${x.username} tak terbaca (${x.galat})` };
  if (!x.username || !x.ada) return { bendera: true, teks: x.username ? `𝕏 ❌ @${x.username} tidak ditemukan` : "𝕏 ❌ tidak ada akun X (penilaian lebih jelek)" };
  const f = x.followers ?? 0;
  const tingkat = IKON_TINGKAT_FOLLOWER[tingkatFollower(f, followerMin)];
  const umur = x.dibuatMs ? Math.max(0, (nowMs - x.dibuatMs) / 86_400_000) : null;
  const teks = `𝕏 @${x.username}: <b>${f.toLocaleString("en-US")} follower</b> ${tingkat} · ${x.tweets ?? "?"} tweet${umur !== null ? ` · akun ${umur < 1 ? `${Math.round(umur * 24)} jam` : `${Math.round(umur)} hari`}` : ""}`
    + `${x.bioAdaCa ? " · ✅ CA di bio" : ""}${x.gantiNama ? ` · ⚠ GANTI NAMA (${x.gantiNama})` : ""}`;
  return { bendera: !!x.gantiNama || f < followerMin, teks };
}
