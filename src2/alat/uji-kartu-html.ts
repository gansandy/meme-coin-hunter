// Uji konversi kartu Markdown ringan → HTML Telegram (CA harus tetap <code> walau nama token memuat _ * [ ]).
import { markdownRinganKeHtml } from "../telegram/bot.js";
let gagal = 0;
const cek = (nama: string, got: string, want: string) => { if (got !== want) { gagal++; console.error(`GAGAL ${nama}\n  dapat: ${got}\n  harap: ${want}`); } else console.log(`OK ${nama}`); };
cek("ca backtick", markdownRinganKeHtml("CA: `0xAbC_123`"), "CA: <code>0xAbC_123</code>");
cek("nama token dengan _ dan *", markdownRinganKeHtml("$MUSE_ARC* naik <5% & `Abc`"), "$MUSE_ARC* naik &lt;5% &amp; <code>Abc</code>");
cek("tebal", markdownRinganKeHtml("*TRADER INTI* beli"), "<b>TRADER INTI</b> beli");
cek("kurung siku", markdownRinganKeHtml("[x] `y` [z]"), "[x] <code>y</code> [z]");
cek("multibaris", markdownRinganKeHtml("a\n`b`\nc"), "a\n<code>b</code>\nc");
if (gagal) { console.error(`${gagal} uji gagal`); process.exit(1); } console.log("semua uji lulus");
