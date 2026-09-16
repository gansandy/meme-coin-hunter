-- Fee pool Arc (17 Sep 2026): di Arc banyak pool memakai fee LP 5–92 % (nama pool Gecko "AKA / USDC 92%", swap V4 60 %),
-- jadi strategi apa pun harus diuji BERSAMA fee. V4: dibaca dari field `fee` tiap event Swap; V3: fee(); V2: 3000 (0,3 %).
ALTER TABLE arc_pool ADD COLUMN fee_ppm INTEGER;
