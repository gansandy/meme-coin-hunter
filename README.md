# Meme Coin Hunter

**Open-source on-chain research toolkit for meme-coin markets: token risk screening, smart-money wallet analytics, and an honest copy-trade replay simulator.**

Solana · Robinhood Chain · BSC · Base · Kinetiq Elysium — TypeScript / Node.js — MIT

> **Disclaimer:** Meme Coin Hunter runs in **data-only mode** by default. It collects, scores and simulates; it does not place trades unless you explicitly build and enable that yourself. Nothing here is financial advice. Meme coins are extremely risky.

---

## Why this exists

Retail traders on new chains (Robinhood Chain, Kinetiq Elysium, fresh Solana launchpads) mostly rely on closed, paid dashboards. Three questions come up again and again, and existing tools answer them poorly:

1. **Is this token a trap?** Honeypots, dev dumps, copycat tickers, wallet clusters posing as "holders".
2. **Which wallets are actually good, and who owns them?** Many "smart money" lists are bots or one trader spread over several wallets.
3. **Would copying this wallet really have made money?** Most copy-trade backtests assume you buy at the leader's price. In reality, dozens of copiers buy in the same second and you pay more.

Meme Coin Hunter is a working attempt at all three. It is built and used daily for real research.

## Features

### 1. Multi-chain token screening and risk scoring
- Collectors for DexScreener, GeckoTerminal, GoPlus, Birdeye, GMGN signals and raw JSON-RPC (`src2/collectors/`).
- Flags common traps: honeypot/tax contracts, dev holding and selling, copycat tickers of a successful token, holder concentration, dust-airdrop "holders", stale market-cap data.

### 2. Smart-money and holder analytics
- Tracks entry/exit timing and PnL of followed wallets per chain.
- Filters high-frequency bot "sprayers" so they don't count as conviction.
- **Multi-wallet linking:** finds a trader's other wallets from direct transfers, shared funding wallets and cross-chain bridge history. Example: one trader's linked wallets on Robinhood Chain, Elysium and Solana.
- Watches for **address poisoning** (fake look-alike transfers) so they are not mistaken for real links.

### 3. Copy-trade replay simulator (two-period validation)
`docs/alat-riset/copytrade-replay-v2.cjs`: a pure, offline, dependency-free evaluator. It never makes HTTP calls, never signs and never trades.

- `replay(entry, cfg)`: replays one copied position against 1-second / 1-minute candles and the leader's own buys and sells.
  - Take-profit ladder, stop loss with slippage, optional "follow the leader's sells".
  - Percentage and fixed fees on both sides.
  - Two candle modes: `close`, or `ohlc-stop-first` (pessimistic when TP and SL fall in the same candle).
- `replayRetrace(entry, cfg)`: models waiting for a pullback entry instead of chasing.
- `evaluateTwoPeriods(entries, cfg, {start, split, end})`: runs the same settings over **two separate time periods** and reports PnL, open/closed positions and max losing streak for each.
  - A setting must make money in **both** periods.
  - The function itself warns that this proves nothing if the parameters were tuned on both periods.

The simulator returns explicit warnings instead of guessing silently, for example:
- `same_timestamp_order_unverified`
- `leader_sell_exceeds_observed_inventory`
- `same_candle_tp_sl_order_unknown_stop_first`

**Realistic entries matter.** The research method models entry price as the worst of the leader's second and other buyers in the following second (+1 %). That model was checked against real fills: simulated ×1.52 vs. actual ×1.50 on the same trade.

### 4. Dashboard and alerts
- Fastify web dashboard (`src2/dashboard/`, default port `8787`) with a JSON API: signals, followed-wallet buys, health, decisions.
- Telegram alerts (`grammy`) and optional WhatsApp delivery.
- Dashboard UI in English, Indonesian and Turkish (`src2/dashboard/public/i18n/`).

### 5. Storage
- Local SQLite via `better-sqlite3`; production databases have grown past 20 GB without issue.

## Quick start

Requirements: Node.js ≥ 20.

```bash
git clone https://github.com/gansandy/meme-coin-hunter.git
cd meme-coin-hunter
npm install

cp config/config.default.json config/config.json   # or: npm run setup
# edit config/config.json: your RPC endpoints, optional Telegram bot token

npm run typecheck
npm start            # starts collectors + dashboard on http://localhost:8787
```

Never commit `config/config.json`, private keys or `*.key` files; they are already in `.gitignore`.

### Try the simulator in 10 seconds

```bash
node docs/alat-riset/copytrade-replay-v2.test.cjs
# PASS: transfer, horizon, fixed fees, partial sales, addon inventory, candle ambiguity, explicit periods, retrace-entry
```

```js
const { replay } = require('./docs/alat-riset/copytrade-replay-v2.cjs');

const result = replay(
  {
    t0: 1700000000,          // copy entry time (unix seconds)
    E: 0.0001,               // your realistic entry price
    ev: [[1700000000, 'buy', 1000], [1700000600, 'sell', 500, 0.00018]], // leader activity
    c:  [[1700000060, 0.00013, 0.00009, 0.00012]],                       // candles: [time, high, low, close]
  },
  { positionUSD: 15, sl: 0.7, tps: [[2, 0.5]], follow: true, sellFeePct: 0.02 },
);
console.log(result.pnlIncludingMark, result.actions, result.warnings);
```

## Project layout

| Path | What's inside |
|---|---|
| `src2/index.ts` | Main entry (v2 engine) |
| `src2/collectors/` | Market and on-chain data collectors |
| `src2/dashboard/` | Fastify server, JSON API, web UI |
| `src2/telegram/`, `src2/wa/` | Alert delivery |
| `src2/db/` | SQLite schema and migrations |
| `src2/alat/` | Research and backtest scripts |
| `docs/alat-riset/` | Copy-trade simulator, browser research helpers |
| `docs/` | Architecture notes and research logs (mostly Indonesian) |
| `.claude/skills/riset-token/` | Living research notes: recipes, verified findings, corrections |

## Language note

The project started as a personal tool in Indonesia, so many file names, variables and docs are in **Indonesian** (e.g. `alat` = tools, `dagang` = trading, `keputusan` = decisions, `riset` = research, `temuan` = findings). Translating the core modules and docs to English is on the roadmap. Issues asking "what does X mean?" are welcome.

## Research principles

These rules are enforced in the research workflow because breaking them produced wrong conclusions before:

1. **Realistic entry price:** account for other copiers buying in the same second.
2. **Profit in two separate periods,** or the setting is treated as overfit.
3. **Open positions are marked to market,** not counted as −100 %.
4. **Name a wallet's owner only with on-chain proof** (signed transfer, bridge record), never by guesswork.
5. **Cross-check results against the source UI** before reporting.

## Roadmap

- [ ] English names and docs for core modules (`collectors`, `dashboard`, simulator)
- [x] Simulator packaged as [`copytrade-replay`](packages/copytrade-replay) (npm)
- [ ] Packaged wallet-linking tool (transfers + bridge history → wallet clusters)
- [ ] First-class support for Kinetiq Elysium and Base
- [ ] Docker image and sample dataset for a no-config demo
- [ ] Unit tests for scoring and collectors

## Contributing

Issues and pull requests are welcome, especially:
- translations,
- new chain collectors,
- simulator edge cases.

Please don't submit code that trades automatically by default. The project stays data-only unless a user opts in.

## License

[MIT](LICENSE)
