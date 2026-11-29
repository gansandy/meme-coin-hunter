# Meme Coin Hunter

Open-source multi-chain on-chain research, token risk screening, smart-money wallet analytics, and paper-trading / copytrade replay simulator built with TypeScript and Node.js.

> **Disclaimer:** This project is built for on-chain data research, analytics, and simulation (**data-only mode by default**). It is **not** financial advice.

## Features

- **Multi-chain Token Screening & Risk Scoring**: Automated collectors and analyzers for Solana, Robinhood Chain, and EVM DEX markets (DexScreener, GeckoTerminal, GoPlus, and on-chain RPC).
- **Smart-Money & Holder Analytics**: Tracks wallet holding behavior, entry/exit timing, and cross-token holder quality while filtering out high-frequency bot sprayers.
- **Two-Period Copytrade Replay Simulator (`docs/alat-riset/copytrade-replay-v2.cjs`)**: Out-of-sample simulation with realistic same-second entry slippage, fixed fees, partial TP/SL exits, and retrace-entry modeling.
- **Dashboard & Alerting**: Fastify web dashboard, Telegram bot integration (`grammy`), and local notification scripts (`scripts/kirim-tg-lokal.mjs`, `scripts/kirim-wa-lokal.mjs`).
- **SQLite Storage**: High-throughput local persistence via `better-sqlite3`.

## Tech Stack

- **Runtime**: Node.js `>= 20` (ESM)
- **Language**: TypeScript
- **Database**: SQLite (`better-sqlite3`)
- **Web / Messaging**: Fastify, `grammy`, `@whiskeysockets/baileys`
- **Blockchain**: `@solana/web3.js`, JSON-RPC

## Getting Started

1. **Install dependencies**
   ```bash
   npm install
   ```

2. **Configure locally**
   Copy `config/config.default.json` to `config/config.json` (or run `npm run setup`) and fill in your own RPC/Telegram settings.  
   Never commit `config/config.json`, private keys, or `*.key` files — they are excluded by `.gitignore`.

3. **Typecheck & run**
   ```bash
   npm run typecheck
   npm start
   ```

4. **Run simulator tests**
   ```bash
   node docs/alat-riset/copytrade-replay-v2.test.cjs
   ```

## License

Licensed under the [MIT License](LICENSE).
