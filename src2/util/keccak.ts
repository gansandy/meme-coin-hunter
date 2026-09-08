// keccak256 (Ethereum) mandiri — dipakai penjaga harga untuk menghitung slot storage pool Uniswap V4
// (keccak256(poolId ‖ POOLS_SLOT)). Tidak ada dependensi hash di proyek. Implementasi BigInt, dipanggil
// sangat jarang (satu hash per pengecekan harga). Diuji sendiri saat modul dimuat (vektor "" dan "abc").
const RC: bigint[] = [
  0x1n, 0x8082n, 0x800000000000808an, 0x8000000080008000n, 0x808bn, 0x80000001n, 0x8000000080008081n, 0x8000000000008009n,
  0x8an, 0x88n, 0x80008009n, 0x8000000an, 0x8000808bn, 0x800000000000008bn, 0x8000000000008089n, 0x8000000000008003n,
  0x8000000000008002n, 0x8000000000000080n, 0x800an, 0x800000008000000an, 0x8000000080008081n, 0x8000000000008080n, 0x80000001n, 0x8000000080008008n,
];
// offset rotasi r[x][y]
const ROT: number[][] = [
  [0, 36, 3, 41, 18],
  [1, 44, 10, 45, 2],
  [62, 6, 43, 15, 61],
  [28, 55, 25, 21, 56],
  [27, 20, 39, 8, 14],
];
const M64 = (1n << 64n) - 1n;
const rotl = (v: bigint, n: number): bigint => (n === 0 ? v : ((v << BigInt(n)) | (v >> BigInt(64 - n))) & M64);

function keccakF(A: bigint[]): void {
  for (let r = 0; r < 24; r++) {
    const C = [0, 1, 2, 3, 4].map((x) => A[x]! ^ A[x + 5]! ^ A[x + 10]! ^ A[x + 15]! ^ A[x + 20]!);
    const D = [0, 1, 2, 3, 4].map((x) => C[(x + 4) % 5]! ^ rotl(C[(x + 1) % 5]!, 1));
    for (let i = 0; i < 25; i++) A[i] = A[i]! ^ D[i % 5]!;
    const B: bigint[] = new Array<bigint>(25).fill(0n);
    for (let x = 0; x < 5; x++) for (let y = 0; y < 5; y++) B[y + 5 * ((2 * x + 3 * y) % 5)] = rotl(A[x + 5 * y]!, ROT[x]![y]!);
    for (let x = 0; x < 5; x++) for (let y = 0; y < 5; y++) A[x + 5 * y] = B[x + 5 * y]! ^ (~B[((x + 1) % 5) + 5 * y]! & M64 & B[((x + 2) % 5) + 5 * y]!);
    A[0] = A[0]! ^ RC[r]!;
  }
}

export function keccak256(data: Uint8Array): Uint8Array {
  const rate = 136;
  const A: bigint[] = new Array<bigint>(25).fill(0n);
  const padded = new Uint8Array(Math.ceil((data.length + 1) / rate) * rate);
  padded.set(data);
  padded[data.length] = (padded[data.length] ?? 0) ^ 0x01;
  padded[padded.length - 1] = (padded[padded.length - 1] ?? 0) ^ 0x80;
  for (let off = 0; off < padded.length; off += rate) {
    for (let i = 0; i < rate / 8; i++) {
      let lane = 0n;
      for (let b = 7; b >= 0; b--) lane = (lane << 8n) | BigInt(padded[off + i * 8 + b] ?? 0);
      A[i] = A[i]! ^ lane;
    }
    keccakF(A);
  }
  const out = new Uint8Array(32);
  for (let i = 0; i < 4; i++) {
    let lane = A[i]!;
    for (let b = 0; b < 8; b++) { out[i * 8 + b] = Number(lane & 0xffn); lane >>= 8n; }
  }
  return out;
}

export const hexDari = (u: Uint8Array): string => "0x" + Array.from(u, (b) => b.toString(16).padStart(2, "0")).join("");
export const hexKe = (h: string): Uint8Array => Uint8Array.from((h.replace(/^0x/, "").match(/.{2}/g) ?? []).map((x) => parseInt(x, 16)));

// Uji mandiri: keccak256("") dan keccak256("abc")
export const KECCAK_OK =
  hexDari(keccak256(new Uint8Array())) === "0xc5d2460186f7233c927e7db2dcc703c0e500b653ca82273b7bfad8045d85a470" &&
  hexDari(keccak256(new TextEncoder().encode("abc"))) === "0x4e03657aea45a94fc7d47ba826c8d667c0d1e6e33a64a036ec44f58fa12d6c45";
