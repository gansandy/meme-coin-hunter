// Uji pencocokan keluarga meta dari nama token (metaTema.cocokKeluarga). Pakai: npx tsx src2/alat/uji-meta-tema.ts
import { cocokKeluarga } from "../belajar/metaTema.js";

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
console.log(`\n${lulus} lulus, ${gagal} gagal`);
process.exit(gagal ? 1 : 0);
