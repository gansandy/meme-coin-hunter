// 5 Okt 2026 (boss): SEMUA tautan token GMGN memakai kode referral boss — https://gmgn.ai/<chain>/token/0xalpha_<CA>
// (contoh dari boss: https://gmgn.ai/sol/token/0xalpha_61nBtbHTfxCJikoUQJUizYv2tKSHg2KJ3r9YsdLxpump; tautan referral umum
// https://gmgn.ai/r/0xalpha). Ganti kode di sini saja bila boss mengubahnya.
export const REF_GMGN = "0xalpha";
export const TAUTAN_REF_GMGN = `https://gmgn.ai/r/${REF_GMGN}`;
const SLUG: Record<string, string> = { solana: "sol", sol: "sol", bsc: "bsc", base: "base", robinhood: "robinhood", eth: "eth", ethereum: "eth", arc: "arc" };
export const slugGmgn = (chain: string | null | undefined): string => SLUG[String(chain ?? "").toLowerCase()] ?? (chain || "sol");
/** Tautan halaman token GMGN dengan referral boss. */
export const tautanGmgnToken = (chain: string | null | undefined, ca: string): string => `https://gmgn.ai/${slugGmgn(chain)}/token/${REF_GMGN}_${ca}`;
