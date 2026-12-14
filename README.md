# Check Before You Buy 🛡️

**A plain-English risk check for Solana tokens, built for beginners.** Paste a token address (or tap a brand-new token) and get a simple risk card: **Looks OK / Be careful / High risk**, with one plain sentence explaining every flag.

**Live demo:** https://check-before-you-buy-psi.vercel.app

Built for the Coingecko × Superteam **Long Tail** hackathon, Consumer Apps track. Data by Coingecko API.

![Home](docs/screenshots/00-home.png)

## The problem
Every day thousands of new meme tokens launch on Solana, and many are rugs. The data that would warn you is public: pool age, liquidity, holder concentration, mint and freeze authority, sell pressure. But beginners can't read raw onchain data or a DEX screener. They need someone to say, in plain words, "this is 5 minutes old, has $10K behind it, and the creator can still print tokens".

## The solution
Check Before You Buy turns Coingecko's onchain data into a beginner-friendly risk card:
- A clear **verdict** and counts (red flags, things to watch, checks passed)
- **One plain-English line per flag**, plus the exact Coingecko endpoint and field it came from
- **Brand-new and trending token lists** you can check with one tap
- A **shareable PNG card** (server-rendered) to post or send to a friend
- Works on mobile. You can paste a pool address too; it finds the token.

If Coingecko doesn't return a field for a token (for example, holder data for a token that is a few minutes old), that check is **skipped and shown as skipped**. Nothing is guessed. No LLM, no predictions.

| New token (high risk) | Mobile |
|---|---|
| ![New token](docs/screenshots/02-desktop-new-token.png) | ![Mobile](docs/screenshots/03-mobile-bonk.png) |

## How the Coingecko API is used
All calls go to the Coingecko Pro API (`https://pro-api.coingecko.com/api/v3`) from the server, cached for 60 seconds.

| Check | Endpoint | Field(s) | Rule |
|---|---|---|---|
| How new is it? | `/onchain/networks/solana/tokens/{address}?include=top_pools` | pools `pool_created_at` | < 1 day = red flag, < 7 days = watch |
| Liquidity | same | `total_reserve_in_usd` | < $5K = red flag, < $50K = watch |
| Liquidity vs token value | same | `market_cap_usd` / `fdv_usd` | < 1% and < $500K liquidity = watch |
| Few wallets own most of it? | `/onchain/networks/solana/tokens/{address}/info` + `/tokens/{address}/top_holders` | `holders.distribution_percentage.top_10`, `holders[].percentage` | top 10 > 80% = red flag, > 50% or one wallet > 30% = watch |
| How many holders? | `/tokens/{address}/info` | `holders.count` | < 100 = red flag, < 1,000 = watch |
| Can more tokens be printed? | `/tokens/{address}/info` | `mint_authority` | yes = red flag |
| Can tokens be frozen? | `/tokens/{address}/info` | `freeze_authority` | yes = red flag |
| Honeypot | `/tokens/{address}/info` | `is_honeypot` | yes = red flag (only shown when Coingecko marks it) |
| Creator holding | `/tokens/{address}/info` | `developer_holding_percentage` | > 20% = red flag, > 5% = watch |
| Buys vs sells (24h) | `/tokens/{address}?include=top_pools` | pools `transactions.h24`, `volume_usd.h24` | < 20 trades or < $1K volume, or sells > 1.5× buys = watch |
| Latest trades right now | `/onchain/networks/solana/pools/{pool}/trades` | `kind`, `volume_in_usd` | sell volume > 2× buy volume = watch |
| Big price move | `/tokens/{address}?include=top_pools` | `price_change_percentage.h24` | ≤ −50% or ≥ +300% = watch |
| Still on a launchpad? | `/tokens/{address}/info` | `launchpad_details` | not graduated = watch |
| Coingecko trust score | `/tokens/{address}/info` | `gt_score`, `gt_verified` | < 25 = red flag, < 50 or unscored = watch |
| Real project links? | `/tokens/{address}/info` | `websites`, `twitter_handle`, `telegram_handle`, `discord_url` | none = watch |
| Token lists | `/onchain/networks/solana/new_pools`, `/trending_pools` | `include=base_token,dex` | |
| Pool address input | `/onchain/networks/solana/pools/{pool}` | `base_token` | |

**Verdict:** any red flag = **High risk**; 2+ things to watch = **Be careful**; otherwise **Looks OK**.

## How Solana is used
The app is Solana-only: it checks SPL token mints and Solana DEX pools (Raydium, Orca, Meteora, Pump.fun, PumpSwap and more) through Coingecko's Solana onchain endpoints. It explains Solana-specific risks in plain words, like SPL **mint authority** and **freeze authority**, and the Pump.fun launchpad bonding-curve stage. Each result links to the token on Solscan and to its main pool.

## Setup
Requires Node.js 20.12+ and a Coingecko Pro API key (Analyst plan or higher).

```bash
git clone https://github.com/rumi404x/check-before-you-buy
cd check-before-you-buy
npm install
cp .env.example .env    # then put your own key in .env
npm start               # http://127.0.0.1:3000
```

The key is read only on the server (`src/coingecko.js`). It is never sent to the browser, logged, or committed.

**Deploy on Vercel:** `vercel`, then add `COINGECKO_API_KEY` as an environment variable. `server.js` exports the Express app.

### API routes
- `GET /api/check/:address`: full risk report (JSON)
- `GET /api/check/:address/card.png`: shareable 1200×675 risk card
- `GET /api/pools/new`, `GET /api/pools/trending`: token lists
- `GET /api/meta`: which endpoint powers which check
- `GET /api/health`

## Tech
Node.js + Express, vanilla HTML/CSS/JS (no framework), `@napi-rs/canvas` for the PNG card, deployed on Vercel.

## Disclaimer
**Not financial advice.** Check Before You Buy shows rules-based signals from public data only. It makes no predictions and no guarantees. A token can pass every check and still lose value. Always do your own research.

Data by Coingecko API.
