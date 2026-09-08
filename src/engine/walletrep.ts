import { creditWallets, getTokenById } from "../db/repos.js";
import { fetchTopTraders } from "../collectors/gmgnOpen.js";
import { kvGet, kvSet } from "../db/database.js";
import type { Chain } from "../collectors/types.js";
import { logger } from "../util/logger.js";

// REKAM JEJAK WALLET — versi diperbaiki total.
//
// KESALAHAN LAMA: kredit diberikan ke siapa pun yang "hadir di daftar holder" awal
// sebuah token yang kemudian naik. Itu keliru fatal, karena operator scam menyebar
// token ke ribuan wallet lewat transfer (Tx In). Wallet penampung debu — 0 transaksi,
// 0 saldo, 1.130 token berbeda, di-rename 927 kali — jadi ikut terhitung "menang"
// berkali-kali, lalu direkomendasikan bot ke user. (Kasus nyata, Agustus 2026.)
//
// ATURAN BARU: kredit HANYA untuk wallet yang TERBUKTI MEMBELI di token itu
// (buy_tx_count > 0 dan tidak berstatus "didebu"). Kehadiran di daftar holder saja
// tidak lagi bernilai apa pun.

export async function creditEarlyHoldersForToken(
  tokenId: number,
  outcome: "win" | "rug",
): Promise<void> {
  const guard = `wcredit_${tokenId}_${outcome}`;
  if (kvGet(guard) !== null) return; // sekali saja per token per hasil
  const token = getTokenById(tokenId);
  if (!token) return;

  // Ambil top TRADER (punya data beli/jual), bukan sekadar daftar holder
  const tt = await fetchTopTraders(token.chain as Chain, token.address);
  if (!tt.dataAda) return;

  const pembeliAsli = tt.traders
    .filter((t) => !t.didebu && (t.buyTx ?? 0) > 0 && t.address)
    .map((t) => t.address);

  if (pembeliAsli.length === 0) {
    kvSet(guard, "1"); // tandai sudah diproses agar tidak dicoba terus
    return;
  }

  creditWallets(token.chain, pembeliAsli, outcome);
  kvSet(guard, "1");
  logger.info(
    `Rekam jejak: ${pembeliAsli.length} pembeli NYATA di ${token.symbol ?? token.address} diberi kredit "${outcome}" ` +
      `(${tt.jumlahDidebu} wallet didebu diabaikan).`,
  );
}
