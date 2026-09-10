// Wallet sebagai CONFIRMATION LAYER (rencana cari-runner §6, 10 Sep 2026).
// Kontrak dibekukan lebih dulu: Entry Score (src2/runner/skorMasuk.ts) memanggil kualitasWalletToken();
// bila datanya belum ada, kembalikan skor null supaya bobotnya dikeluarkan dari penyebut (pola hitungSkor).
// Implementasi penuh menyusul di jalur B (walletMemori.ts + tabel wallet_profil/wallet_token).
export interface WalletDikenal { wallet: string; handle: string | null; tier: "A" | "B" | "C" | "X"; skorEdge: number; hitRate: number | null; nRunner: number; nToken: number; masukTs: number | null; masihPegang: boolean | null; sumber: string[] }
export interface RepeatBuyer { wallet: string; handle: string | null; nBeli: number; usdBeli: number; nJual: number; menambah: boolean; tier: string | null }
export interface EarlyWallet { wallet: string; menitSetelahPair: number; tier: string | null; usd: number | null }
export interface RotasiWallet { tsLama: number; tsBaru: number; keluar: number; masuk: number; masukBerkualitas: number; hargaBertahan: boolean | null }
export interface KomponenWallet { nilai: number; maks: number; adaData: boolean; catatan: string }
export interface KualitasWalletToken {
  skor: number | null; // 0–100; null = data belum cukup
  dataCukup: boolean;
  walletDikenal: WalletDikenal[];
  repeatBuyers: RepeatBuyer[];
  earlyWallets: EarlyWallet[];
  rotasi: RotasiWallet | null;
  komponen: Record<"dikenal" | "repeat" | "early" | "rotasi" | "penalti", KomponenWallet>;
  catatan: string[];
}
const KOSONG = (): KualitasWalletToken => ({
  skor: null, dataCukup: false, walletDikenal: [], repeatBuyers: [], earlyWallets: [], rotasi: null,
  komponen: {
    dikenal: { nilai: 0, maks: 40, adaData: false, catatan: "belum ada data" },
    repeat: { nilai: 0, maks: 20, adaData: false, catatan: "belum ada data" },
    early: { nilai: 0, maks: 15, adaData: false, catatan: "belum ada data" },
    rotasi: { nilai: 0, maks: 15, adaData: false, catatan: "belum ada data" },
    penalti: { nilai: 0, maks: 0, adaData: false, catatan: "" },
  },
  catatan: ["lapisan wallet belum dibangun (stub tahap 0)"],
});
/** DB saja, tanpa RPC/GMGN. Stub: selalu "belum ada data" sampai jalur B terpasang. */
export function kualitasWalletToken(_tokenId: number, _tsKini?: number): KualitasWalletToken {
  return KOSONG();
}
