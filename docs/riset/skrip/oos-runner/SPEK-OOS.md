# Spec — independent re-implementation of the runner-dip rule (out-of-sample holdout 17–21 Sep 2026)

Input files (same folder):
- `holdout.json`: `{ runner: [[ca, signalMs, mcUsd, caller], ...], asof: [...] }`. `runner` = PRIMARY universe; `asof` = secondary.
- `holdout-lilin.json`: `{ diambil: fetchMs, info: { ca: { ct: creationTimestampSeconds|null } }, l15: { ca: [[openTimeMs, open, high, low, close], ...] }, l1: {...} }`
  (GMGN candles; `openTimeMs` = candle OPEN time in milliseconds; empty intervals are simply missing).
- `tag-jupiter.json`: `{ ca: [tags] | null }`.

Rules (15-minute candles only):
1. Exclusion: tag (case-insensitive) in {xstocks, stocks, rwa, stablecoin} → excluded; `ct` null → excluded; `signal/1000 − ct > 30·86400` → excluded.
   Excluded signals are counted but not simulated.
2. Candle set: closed candles only (`openTime/1000 + 900 ≤ diambil/1000`), sorted by time. Let t0 = signalMs/1000 (seconds).
   Ignore candles whose open time (s) < t0 + 120.
3. Arms:
   - `rk` (control): enter on the FIRST eligible candle at `close × 1.02`.
   - `r80`: keep a running peak = max(high) of eligible candles processed BEFORE the current one. The first eligible candle never
     triggers (no peak yet); it only initialises the peak. Enter on the first later candle whose `close ≤ peak × 0.20`, price `close × 1.02`.
     If it does not trigger, update peak = max(peak, high) and continue.
   - `r70`: same as r80 with `0.30`.
4. After entry, evaluate only candles with open time > entry candle's open time. Exit (take-profit) on the first candle whose
   `close ≥ entryPrice × 1.5`, exit price `close × 0.98`.
5. Horizon: when the first candle with open time > t0 + 168·3600 is reached: if in a position → exit at the close of the last candle
   evaluated while in the position (no slippage; if none, the entry candle close); if not entered → "expired" (idle).
6. End of data without exit: if the token's last candle open time (s) < diambil/1000 − 24·3600 → value x = 0 ("dead");
   otherwise "open": normal value x = lastClose / entryPrice, stress value x = 0. Not entered and horizon not reached → "waiting" (idle).
7. Net return per position for multiple x: `(x · 0.9875² · 5 − 0.004) / 5 − 1`.
8. Per-opportunity difference r80 − rk for every non-excluded signal (a non-entered arm counts 0).

Output required (JSON file): per signal `{ca, excluded, r80:{state, x}, r70:{state,x}, rk:{state,x}}` and summary per arm
(n positions, mean net normal, mean net stress, win rate) and mean per-opportunity r80 − rk (normal and stress), for `runner` and `asof`.
