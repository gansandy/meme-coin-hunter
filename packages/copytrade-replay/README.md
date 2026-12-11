# copytrade-replay

**Would copying that wallet really have made money?** An offline simulator that replays a copy-trade against the leader's actual buys/sells and price candles, with realistic costs, and only trusts a strategy that profits in **two separate periods**.

- Zero dependencies, no network, no wallets, never trades. Pure functions.
- TP ladders, stop loss with slippage, "follow the leader's sells", % and fixed fees.
- Pullback ("retrace") entry mode instead of chasing.
- Explicit warnings when the data is ambiguous instead of silently guessing.

> Not financial advice. Results are hypothetical (`evidence: "offline_hypothetical_not_actual_execution"`).

## Install

```bash
npm install copytrade-replay
```

## Usage

```js
const { replay, evaluateTwoPeriods } = require('copytrade-replay');

const entry = {
  t0: 1700000000,   // when you copied (unix seconds)
  E: 0.0001,        // YOUR realistic entry price (see "Realistic entries")
  ev: [             // leader activity: [time, type, tokenAmount, price?]
    [1700000000, 'buy', 1000],
    [1700000600, 'sell', 500, 0.00018],
  ],
  c: [              // candles: [time, high, low, close, volumeUSD?]
    [1700000060, 0.00013, 0.00009, 0.00012],
  ],
};

const r = replay(entry, {
  positionUSD: 15,
  sl: 0.7,            // stop at -30 %
  tps: [[2, 0.5]],    // at 2x sell 50 % of the remaining position
  follow: true,       // sell when the leader sells (same fraction)
  sellFeePct: 0.02,
});

console.log(r.pnlIncludingMark); // 11.46 (USD, open part marked to last price)
console.log(r.actions);          // [{ reason: 'follow', priceRatio: 1.8, ... }]
console.log(r.warnings);         // [ 'no_price_at_horizon' ]
```

### Two-period validation

```js
const res = evaluateTwoPeriods(entries, { sl: 0.5, tps: [[2, 0.3]], follow: true }, {
  start: lastWeekStart, split: thisWeekStart, end: now,
});
res.periods.forEach(p => console.log(p.pnlIncludingMark, p.maxLossStreak));
console.log(res.positiveBoth); // true only if BOTH periods are profitable
```

`positiveBoth` is a minimum bar, not proof: if you tuned the settings while looking at both periods, it is still in-sample. The result says so in `res.warning`.

### Retrace entry

`replayRetrace(entry, { ...cfg, retrace: { minSpikeRatio: 1.5, targetRatio: 1.05, maxWaitSec: 600 } })` waits for the price to spike and come back near the leader's entry, and skips (`skipReason`) if the leader already sold, volume dried up, or no pullback came.

## Config

| Option | Default | Meaning |
|---|---|---|
| `positionUSD` | 15 | Size per copied position |
| `endTime` | `t0 + 86400` | Horizon; open positions are marked at the last price |
| `buyFeePct` / `sellFeePct` | 0 / 0.02 | Percentage fees |
| `buyFixedUSD` / `sellFixedUSD` | 0 / 0 | Fixed costs (gas, priority fee) per trade |
| `sl` | 0 (off) | Stop as entry-price ratio, e.g. `0.7` |
| `stopSlippagePct` | 0.03 | Extra loss when the stop fills |
| `tps` | `[]` | `[[priceRatio, fractionOfRemaining], ...]`, ascending |
| `follow` | false | Mirror the leader's sells |
| `candleMode` | `'close'` | `'ohlc-stop-first'` = pessimistic when TP and SL hit the same candle |

## Realistic entries

Most copy-trade backtests assume you buy at the leader's price. In practice many copiers buy in the same second and you pay more. Set `E` to something like:

`max(close of the leader's second, highest other buy in [t0, t0+1s]) × 1.01`

This model was checked against a real fill: simulated ×1.52 vs. actual ×1.50 on the same trade.

## Warnings

| Warning | Meaning |
|---|---|
| `same_timestamp_order_unverified` | Events share a timestamp; order inside the second is unknown |
| `leader_sell_exceeds_observed_inventory` | Leader sold more than the buys you supplied |
| `leader_transfer_out_inventory_unverified` | Leader moved tokens out (not a sale) |
| `same_candle_tp_sl_order_unknown_stop_first` | TP and SL in one candle; stop assumed first |
| `no_price_at_horizon` / `no_candles_in_horizon` | Not enough price data to the end |
| `invalid_candle_skipped` | A candle had non-positive values |

## Part of Meme Coin Hunter

Extracted from [Meme Coin Hunter](https://github.com/gansandy/meme-coin-hunter), an open-source on-chain research toolkit.

## License

MIT
