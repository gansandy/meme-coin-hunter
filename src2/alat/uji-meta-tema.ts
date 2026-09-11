// Uji pencocokan keluarga meta dari nama token (metaTema.cocokKeluarga). Pakai: npx tsx src2/alat/uji-meta-tema.ts
import { cocokKeluarga, urutkanAlertWalletFomo } from "../belajar/metaTema.js";

let lulus = 0, gagal = 0;
function uji(nama: string, dapat: string | null, harap: string | null) {
  if (dapat === harap) { lulus++; console.log(`  ✓ ${nama}`); } else { gagal++; console.log(`  ✗ ${nama}: dapat ${dapat}, harap ${harap}`); }
}
uji("METCAT → kucing", cocokKeluarga("METCAT", "Meteor Cat"), "kucing");
uji("RAYCAT → kucing", cocokKeluarga("RAYCAT", null), "kucing");
uji("MEOW → kucing", cocokKeluarga("MEOW", "Meow Coin"), "kucing");
uji("猫 di nama → kucing", cocokKeluarga("MM", "招财猫"), "kucing");
uji("CATE → kucing (substring)", cocokKeluarga("CATE", "Cate"), "kucing");
uji("INU → anjing", cocokKeluarga("INU", "Robin Inu"), "anjing");
uji("DOGSHIT → anjing", cocokKeluarga("DOGSHIT", null), "anjing");
uji("PEPE → kodok", cocokKeluarga("PEPE", "Pepe"), "kodok");
uji("AI (kata utuh) → ai", cocokKeluarga("AI", "AI Agent"), "ai");
uji("CHAIN bukan ai", cocokKeluarga("CHAIN", "Chain Link"), null);
uji("CLAUDE → ai", cocokKeluarga("CLAWDHOOD", "Claude Hood"), "ai");
uji("TRUMP → tokoh", cocokKeluarga("TRUMP", "Official Trump"), "tokoh");
uji("STONK → saham", cocokKeluarga("STONK", "Stonks"), "saham");
uji("DEBT → tidak ada keluarga", cocokKeluarga("DEBT", "Debt Ceiling"), null);
uji("keluarga kustom", cocokKeluarga("BURGER", "Burger King", { makanan: ["burger", "pizza"] }), "makanan");
uji("kosong → null", cocokKeluarga(null, null), null);
const a = urutkanAlertWalletFomo("3 wallets purchased #CINDER\n📊 MC: $41.6k\n⏳ Age: 25m\n💵 Volume: $1,692.11\n📂 Lists: 🏷 FomoMaster\n🔍 Wallets: HanzoYasunaga, fomo 3046, fomo 1125\n🕔 5m\nToken: 6ZNubRGunwWXArKqcCpNF55524gdKBqairVcKiktXefw\n#solana | #MeteoraDbc | 📊Trade | ViewTx | Chart | X");
uji("alert wallet fomo: simbol", a?.simbol ?? null, "CINDER");
uji("alert wallet fomo: chain tag", a?.chainTag ?? null, "solana");
uji("alert wallet fomo: mcap 41.6k", a?.mcap === 41_600 ? "ok" : String(a?.mcap), "ok");
uji("alert wallet fomo: 3 wallet", a?.wallets.length === 3 && a.wallets[0] === "HanzoYasunaga" ? "ok" : JSON.stringify(a?.wallets), "ok");
uji("alert wallet fomo: CA", a?.ca ?? null, "6ZNubRGunwWXArKqcCpNF55524gdKBqairVcKiktXefw");
const b = urutkanAlertWalletFomo("3 wallets purchased #ARGO\n📊 MC: $132.6k\n🔍 Wallets: fomo 1821, fomo 1583, fomo 2270\n🕔 15m\nToken: 0x0400530a45fbcca043020a24c0080bb511e0fcb6\n#ethereum | 📊Trade");
uji("alert wallet fomo evm: CA & tag", b?.ca === "0x0400530a45fbcca043020a24c0080bb511e0fcb6" && b.chainTag === "ethereum" ? "ok" : JSON.stringify(b), "ok");
uji("bukan alert wallet → null", urutkanAlertWalletFomo("halo") === null ? "ok" : "x", "ok");
console.log(`\n${lulus} lulus, ${gagal} gagal`);
process.exit(gagal ? 1 : 0);
