<div align="center">

<img src="public/icons/akipoly-head@320.png" alt="Akipoly fox" width="120" />

# Akipoly

### Build your hold. Raid theirs.

A real-time base-building and raiding game for 2–6 players, with a USDC pot on the [Arc](https://www.arc.network/) blockchain.

[**Play**](https://akipoly-ten.vercel.app/play) · [**Website**](https://akipoly-ten.vercel.app) · [**How it works**](https://akipoly-ten.vercel.app/docs) · [**Watch the trailer**](https://akipoly-ten.vercel.app/media/akipoly-trailer.mp4)

![Astro](https://img.shields.io/badge/Astro-BC52EE?logo=astro&logoColor=white)
![React](https://img.shields.io/badge/React-20232A?logo=react&logoColor=61DAFB)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white)
![Node](https://img.shields.io/badge/Node-20+-339933?logo=nodedotjs&logoColor=white)
![Postgres](https://img.shields.io/badge/Postgres-Neon-4169E1?logo=postgresql&logoColor=white)
![Network](https://img.shields.io/badge/Arc-testnet-fff500)
![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)

<img src="public/media/akipoly-battle.jpg" alt="A raid in progress: troops attacking a base around the Omega Core" width="820" />

</div>

---

## Contents

- [The game](#the-game)
- [Heroes, troops and buildings](#heroes-troops-and-buildings)
- [Architecture](#architecture)
- [Tech stack](#tech-stack)
- [Getting started](#getting-started)
- [Configuration](#configuration)
- [Deployment](#deployment)
- [Project structure](#project-structure)
- [Security](#security)
- [Contributing](#contributing)
- [License](#license)

## The game

A match is **5 rounds**. Every round has two phases, and every player plays both at the same time.

1. **Buy in.** Someone opens a room with a USDC buy-in. Each player picks a hero and presses **Ready**, which pays the buy-in from their wallet. The server checks the transfer on Arc before seating them. The match starts once at least 2 players are ready (up to 6).
2. **Build.** Each player spends credits on their own base, on a 28 × 28 isometric field: defenses, Barriers, traps and Quantum Mines, all around the Omega Core. They also train an army in their Hangars; everyone starts with one free Hangar. Players start with 3,000 credits and earn more every round from income, mines and loot. Every build phase lasts 45 s.
3. **Raid.** Players are paired up and raid each other's bases at the same moment. Each raid lasts 45 s. Tap outside the enemy walls to drop a troop, or hold to drop up to 5 at once. With an odd number of players, the player left over raids Baron Dread's outpost, which gets tougher every round. That raid wins a crown at 50% destruction.
4. **Crowns.** The deeper raid wins the duel and a crown. A tie on destruction goes to whoever got there faster. Felling the enemy's Omega Core wins outright. Raids also loot up to 20% of the defender's credits.
5. **The pot.** After round 5, the player with the most crowns takes the USDC pot. Total destruction breaks ties, and a full tie splits the pot.

### Play vs AI

Nobody to play with? The **play vs AI** card starts a free practice match straight away against the Akipoly AI. Practice matches have no buy-in and no pot, and they don't appear in the public room list. There are three difficulty levels:

- **Easy** follows its plan head-on.
- **Normal** tests every side of your base and attacks the weakest one.
- **Hard** also tries every raid style before it strikes.

The AI uses [`openai/gpt-oss-20b`](https://console.groq.com/docs/model/openai/gpt-oss-20b) on [Groq](https://groq.com) as its strategist. Each round the model decides what to build, which army to train, and which side and style to raid with, and it posts a line of trash talk to the game log. The server turns that advice into legal moves: it places buildings on valid tiles and scores each candidate raid with the same battle simulation that decides the result. If the model is slow, rate-limited or unavailable, a built-in planner plays instead, so the AI always takes its turn.

The battle is a **deterministic simulation** that runs in 100 ms ticks. The server scores every raid from the defender's base snapshot and the timestamped troop drops, so the result never depends on whose screen showed what.

## Heroes, troops and buildings

All names and art are original to Akipoly.

**Heroes (the Omega Assembly).** Each player picks one of 10 heroes. The hero raids with you for free and guards your base while you are away. Each hero has one power, for example:

- **Compass Captain:** every building on your base has 15% more HP.
- **Micro Nova:** +5 army capacity.
- **Axiom Core:** your defenses deal 15% more damage.

**Troops.** There are 10 troops, each with its own walk and attack animation:

| Troop | Role |
| --- | --- |
| Trooper | Cheap and sturdy; hits the nearest thing |
| Ranger | Fragile; fires from behind the line |
| Looter | Runs for Quantum Mines and wrecks them at double damage |
| Ram Drone | Rushes the nearest Barrier and blows a hole in it |
| Marksman | Hits defenses from outside most of their range |
| Field Medic | Never attacks; heals every troop around it |
| Bulwark | Tower shield; draws defense fire onto itself |
| Sky Wasp | Flies over Barriers; immune to Cannons, Mortars and Spark Traps |
| Blast Blimp | Slow airship that drops splash bombs on defenses |
| Siege Titan | Heavy armour; walks straight to the defenses |

**Buildings.** There are 15 buildings, each with 3 levels. The Omega Core's level caps every other building.

- **Economy and army:** Omega Core, Quantum Mine, and Hangar (more Hangars mean bigger raids).
- **Defenses:** Pulse Cannon, Arc Coil, Sky Lance, Quake Mortar, Flak Battery, Prism Beam, Frost Tower, Flame Vent.
- **Support:** Aegis Generator, which shields nearby buildings.
- **Walls and traps:** Barrier, Spark Trap, Sky Mine.

Selling a building refunds half of what was spent on it.

All tuning numbers live in one file, [`backend/src/shared/siege.ts`](backend/src/shared/siege.ts), which both the server and the client import.

## Architecture

```
┌──────────────────────────┐   wss://   ┌──────────────────────────────┐
│  Website (Astro + React) │───────────▶│  Game server (Node, ws)      │
│  /  /docs  /play  /card  │   https:// │  lobbies · siege engine      │
│  Vercel                  │───────────▶│  payouts · /api/card         │
└────────────┬─────────────┘            │  Render (Docker)             │
             │ Privy embedded wallet    └───────┬──────────────┬───────┘
             ▼                                  │ SQL          │ viem
┌──────────────────────────┐            ┌───────▼───────┐ ┌────▼─────────────┐
│  Arc: USDC (ERC-20)      │◀───────────│ Postgres      │ │ Arc: treasury    │
└──────────────────────────┘            │ (Neon)        │ │ hot wallet       │
                                        └───────────────┘ └──────────────────┘
```

- **The website** is static Astro pages. `/play` is a React island that draws the isometric field and the rigged SVG troops. Players sign in with [Privy](https://privy.io), which creates an embedded wallet on Arc, so no browser extension is needed.
- **The game server** is the only authority over game state:
  - It verifies incoming USDC buy-ins and runs every match.
  - It schedules the build → battle → results phases and simulates each raid.
  - It pays the pot from a treasury hot wallet.
- **One match is one row.** Each match is stored as a single `jsonb` document and only changed under a row lock, so player actions and phase timeouts can never race each other.
- **No double payouts.** Payouts are written in the same transaction that ends the match. A single worker then signs and broadcasts each transfer. If the server crashes, it can only rebroadcast the same transaction, never pay twice.
- **Waitlist cards.** The game server also serves `/api/card`: each X handle claims a numbered "founding raider" card (1–9999), which has its own share page at `/card/<n>`.

The Solidity contracts in `contracts/` are an on-chain VRF (randomness) system built for Akipoly's earlier dice game. The siege game does not use them, because its battles are deterministic.

## Tech stack

| Layer     | Technologies                                                       |
| --------- | ------------------------------------------------------------------ |
| Frontend  | Astro 7, React 19, TypeScript, Privy, viem; hand-built SVG + CSS animation |
| Backend   | Node.js ≥ 20, TypeScript, `ws`, Zod, Pino, PostgreSQL (`pg`), viem |
| Contracts | Solidity 0.8, solc-js build, Ganache tests                          |
| Infra     | Vercel (website), Render or Docker (game server), Neon (Postgres), Arc |

## Getting started

### Prerequisites

- Node.js 20 or newer, and npm.
- A PostgreSQL database. A [Neon](https://neon.tech) pooled endpoint is recommended.
- A [Privy](https://privy.io) app with **identity tokens enabled**.
- For testnet play: test USDC from the [Circle faucet](https://faucet.circle.com/).

### 1. Website

```sh
npm install
cp .env.example .env      # set PUBLIC_PRIVY_APP_ID, PUBLIC_WS_URL, PUBLIC_ARC_NETWORK
npm run dev               # http://localhost:4321
```

| Command           | What it does                  |
| ----------------- | ----------------------------- |
| `npm run dev`     | Start the local dev server    |
| `npm run build`   | Build for production          |
| `npm run preview` | Preview the production build  |
| `npm run check`   | Type-check the project        |

### 2. Game server

```sh
cd backend
cp .env.example .env      # set DATABASE_URL, PRIVY_APP_ID, TREASURY_PRIVATE_KEY, …
npm ci
npm run migrate:dev       # apply database migrations
npm run dev               # ws://localhost:8081  (health checks: /health, /ready)
npm test                  # engine, battle and rules tests
```

> **Warning:** migration `001_init` drops and recreates the game tables (it keeps `app_users`). Only run it against a database you are happy to reset.

### 3. Contracts (optional)

The siege game does not need these.

```sh
cd contracts
npm install
npm test                  # compile and run the Ganache test suite
```

## Configuration

### Website (`.env`)

| Variable              | Required | Description                                                          |
| --------------------- | -------- | -------------------------------------------------------------------- |
| `PUBLIC_PRIVY_APP_ID` | Yes      | Privy App ID (public). Never put the Privy App **Secret** here.      |
| `PUBLIC_WS_URL`       | Yes      | Game server, e.g. `ws://localhost:8081` or `wss://your-server`.      |
| `PUBLIC_ARC_NETWORK`  | Yes      | `testnet` or `mainnet`. Must match the server's `ARC_NETWORK`.       |

### Game server (`backend/.env`)

[`backend/.env.example`](backend/.env.example) documents every option. These are the main ones:

| Variable                                    | Description                                                        |
| ------------------------------------------- | ------------------------------------------------------------------ |
| `DATABASE_URL`, `DB_POOL_MAX`               | Postgres connection (use the pooled endpoint) and pool size.       |
| `PRIVY_APP_ID`                              | Used to verify players' identity tokens.                           |
| `ARC_NETWORK`, `ARC_RPC_URL`                | `testnet` (chain 5042002) or `mainnet` (chain 5042), with an optional RPC override. |
| `TREASURY_PRIVATE_KEY`                      | Hot wallet that receives buy-ins and pays out the pot.             |
| `HOUSE_FEE_BPS`, `MIN_BUY_IN_USDC`, `MAX_BUY_IN_USDC` | Table economics.                                         |
| `MAX_AUTO_PAYOUT_USDC`                      | Payouts above this are held for manual review.                     |
| `ALLOWED_ORIGINS`, `MAX_CONNECTIONS`        | Which website origins may connect, and the total connection cap.  |
| `GROQ_API_KEY`, `GROQ_MODEL`                | Optional. Groq key and model for the practice AI (default `openai/gpt-oss-20b`). |

On both networks, USDC is the ERC-20 at `0x3600000000000000000000000000000000000000` (6 decimals).

## Deployment

### Website: Vercel

Import the repository into Vercel, which detects Astro automatically. Set the website variables above under **Project → Settings → Environment Variables**. Or deploy from the command line with `vercel deploy --prod`.

### Game server: Render

[`render.yaml`](render.yaml) is a Render Blueprint: it builds `backend/` with Docker and checks `/ready`.

1. Create a Blueprint from this repository.
2. Render will ask for the secrets (`DATABASE_URL`, `PRIVY_APP_ID`, `TREASURY_PRIVATE_KEY`, and optionally `GROQ_API_KEY`).
3. Add your website's URL to `ALLOWED_ORIGINS`.

> **Note:** Render's free plan sleeps after 15 idle minutes, which drops matches in progress. Use a paid plan for real-money play.

### Game server: your own machine

To run it with Docker on your own server, run these commands from `backend/`:

```sh
cp .env.example .env                       # once: fill in the real values
docker compose up -d --build               # build, migrate, start
docker compose logs -f                     # follow the logs
```

The container listens on port 8081, bound to `127.0.0.1`. Put nginx or another reverse proxy in front of it for TLS and `wss://`. Run **exactly one** instance, because the treasury must have a single signer.

## Project structure

```
akipoly/
├── src/                      Website (Astro)
│   ├── pages/                index, docs, play, card/[n]
│   ├── components/           site chrome (rh/), /play dashboard and lobby
│   ├── features/siege/       battlefield, build panel, building art, rigged troops (troops.tsx), sound
│   ├── features/brand/       waitlist claim and founding-raider card
│   ├── lib/                  Arc network config and API client
│   └── styles/               neo-brutalist site styles and game styles
├── backend/                  Game server
│   ├── src/shared/           protocol (Zod) and siege definitions, shared with the website
│   ├── src/domain/           pure, deterministic engine and battle simulation (unit tested)
│   ├── src/ai/               practice AI: Groq client, prompts, build and raid planner
│   ├── src/services/         lobbies, games, payouts, waitlist cards
│   ├── src/chain/            USDC verification and treasury transactions
│   ├── src/scheduler/        advances phases when their timers run out
│   ├── src/ws/               WebSocket transport, router, per-player push
│   └── migrations/           SQL migrations
├── contracts/                VRF coordinator and rounds contracts (earlier dice game)
└── public/                   icons, hero art, trailer and share images
```

## Security

- **Never commit secrets.** `.env` files are git-ignored. Only the `.env.example` templates belong in the repo.
- **The treasury is a custodial hot wallet.** Keep its balance small and move funds out regularly. Payouts above `MAX_AUTO_PAYOUT_USDC`, or that never land, are marked `held` for manual review.
- **Testnet first.** The hosted game runs on Arc testnet. Review the payout path and the treasury setup before you point it at mainnet.
- **Reporting.** If you find a vulnerability, please report it privately to the maintainer instead of opening a public issue.

## Contributing

1. Fork the repository and create a branch from `main`.
2. Make your change.
3. Run `npm run build`. If you touched `backend/`, also run its `npm test`.
4. Open a pull request with a clear description. For UI changes, include screenshots.

## License

[MIT](LICENSE). Parts of `contracts/` (the VRF verifier, BlockhashStore and consumer base) are adapted from [Chainlink](https://github.com/smartcontractkit/chainlink), which is also MIT-licensed.
