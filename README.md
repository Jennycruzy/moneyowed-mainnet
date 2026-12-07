# MONEY OWED on mainnet

Every mainnet transaction [MONEY OWED](https://github.com/Jennycruzy/moneyowed) has made, with real USDC on Solana and Base, and one command that rechecks all of them from public sources. No key, no account.

**Page:** https://moneyowed.vercel.app/mainnet

MONEY OWED tells a company whether a vendor broke its uptime promise (SLA), what credit it is owed, and the last day to claim it. On mainnet it sells that check to agents for USDC over x402, reads vendor bills paid in USDC straight from the chain, and writes each result's fingerprint to Solana so anyone can prove later what it said and when.

## Recheck everything (about a minute)

```bash
git clone https://github.com/Jennycruzy/moneyowed-mainnet && cd moneyowed-mainnet
npm install        # installs the MONEY OWED engine from GitHub
npm run recheck
```

```
ok   x402 sale on solana mainnet, check ti59FzRs
     0.05 USDC from 8Crbmvv9… to 6Y1dgKhp…, read from the chain; proof VERIFIED and STAMPED at 2026-12-04T20:46:31.000Z
ok   x402 sale on base mainnet, check pNfZj9cJ
     0.05 USDC from 0x2CFe06… to 0x2d87B5…, read from the chain; proof VERIFIED and STAMPED at 2026-12-04T20:46:35.000Z
ok   USDC bill read from Base mainnet, check nrVceE9w
     bill 0.3 USDC read from Base; credit 0.03 USDC; proof VERIFIED and STAMPED at 2026-12-04T20:46:38.000Z
ok   proof stamp checked by Steady before it was sent, check P18Q0z2a
     Steady verdict "caution" on mainnet, signature valid (signer 0x364C521eee6694304f22b8eAFA8F618c08e8f5b2); proof VERIFIED and STAMPED at 2026-12-07T09:38:31.000Z

4 of 4 rechecked
```

For each one, [scripts/recheck.mjs](scripts/recheck.mjs):
- has the MONEY OWED engine recompute the proof file from an empty data folder, so only the file itself decides the result, and match it to the fingerprint written in its Solana mainnet transaction;
- reads the payment or bill from Solana or Base and checks who paid whom and how much;
- for the Steady check, asks Steady's own `POST /verify` whether the signed verdict is genuine, and confirms Steady's trial run carried this exact proof's fingerprint.

## The transactions

| Date | What happened | Chain | Transactions | Evidence |
|---|---|---|---|---|
| 4 Dec 2026 | Our own buyer agent paid $0.05 USDC over x402 for a full check: Bitbucket, November 2026, **$200 owed**. Settled in 2.5 s; the facilitator paid the network fee, so the buyer needed only USDC | Solana mainnet | [payment](https://explorer.solana.com/tx/WGzZ6RwStkvgsafh2XnVWgHcYxhie1Q96HDVBFMuJ1J5gfykvBPFjkQhbdfddmKqgFT2E3vp55kiTsEabGByLtC) · [proof stamp](https://explorer.solana.com/tx/42SvAgDQ1GZqsc8GiternrZNdCo1Vvsf7EYdvktpQYFWDYQkhjwUE66raryAoPJMjX7X4DnWLmN9BrgZiSQBEuXi) | [proof file](evidence/ti59FzRs.proof.json) |
| 4 Dec 2026 | The same check sold for $0.05 USDC on Base, settled in 2.3 s | Base mainnet | [payment](https://basescan.org/tx/0xd6351a474aab3abf681627a1090ee8cc33c078931998f490d5fe658612ad8fab) · [proof stamp](https://explorer.solana.com/tx/63uhm9UAKQe2vQkrQUN25mydvXwSUMWK6LpY92PQYd1dzCTf8jXKWjHdQk6CgYNXK57qzH7qQ4jiXDt5MeapM5M1) | [proof file](evidence/pNfZj9cJ.proof.json) |
| 4 Dec 2026 | A vendor bill paid in USDC, read from its own transaction: 0.30 USDC paid, so the credit (10%) is 0.03 USDC back to the wallet that paid | Base mainnet | [bill](https://basescan.org/tx/0x4ca6b8aa122092a062da634ae01e01b40728fcd8b8c0ff86ccdb06af86c01daf) · [proof stamp](https://explorer.solana.com/tx/4hcpB9koYKALdWmMMJx2PA6bcqCCEquBgM7HrHN51jADkSjBebc3FncnyycW6ouh5nB5a4PiqDBiP6YdY3ovaLcz) | [proof file](evidence/nrVceE9w.proof.json) |
| 7 Dec 2026 | A check's proof stamp, signed and then held back while [Steady](https://steady.jdollar.site) tried it on Solana mainnet without sending it. Steady's verdict: `caution` (it does not list the Memo program; the only change it found was the 0.000005 SOL fee). Only then was it sent | Solana mainnet | [proof stamp](https://explorer.solana.com/tx/4gaYrjAE13UznjJZbXfArg9bJXKtpkJ7mXMsnQXqv2p9A5wAiaopHNRZuMUMaGbivp36aqKRZou6hfUecPv6iw3V) | [proof file](evidence/P18Q0z2a.proof.json) · [Steady's signed verdict](evidence/P18Q0z2a.steady.json) |

The run record with every address and amount is [evidence/run.json](evidence/run.json).

## How it runs on mainnet

The same MONEY OWED server, with two settings changed:

```
MONEYOWED_NETWORK=mainnet
X402_FACILITATOR=https://facilitator.payai.network
```

- **Selling to agents.** `GET /x402/check?vendor=bitbucket&period=2026-11&spend=2000` answers 402 with an offer in USDC on Solana and on Base; an agent with any x402 client pays and gets the full check, its proof file and the proof's Solana stamp.
- **Bills paid in USDC.** A customer who paid the vendor in USDC pastes the payment's transaction; MONEY OWED reads the amount and the paying wallet from the chain, so the credit is worked out from what was actually paid.
- **Proof stamps.** Each proof file's SHA-256 goes into a Solana memo transaction as soon as the check is made. If the vendor later edits its status history, the stamp shows what the records said at the time. A stamp costs about 0.000005 SOL.
- **Checked before signing.** With `STEADY_KEY` set, every Solana transaction MONEY OWED signs (proof stamps, and payments to Telegraph miners) is first tried by Steady's `/presign` on the right cluster. A `block` verdict means it is never sent.
- **Money guards.** On mainnet, offers on test networks are refused before anything is signed, and every spend has a per-answer, per-visitor and daily limit. The full list is in [MAINNET.md](https://github.com/Jennycruzy/moneyowed/blob/build/MAINNET.md).

Telegraph's node takes payment on Solana devnet, Base Sepolia and Ethereum Sepolia today, so the answers MONEY OWED buys from Telegraph miners are paid on those networks. Everything MONEY OWED charges, reads or stamps itself is shown above on mainnet.

## MONEY OWED repos

Each partner's work has its own repo, with its own results and a way to rerun them. The partner repos install the MONEY OWED engine from the main repo.

| Repo | What it is |
|---|---|
| [moneyowed](https://github.com/Jennycruzy/moneyowed) | The app: website, Telegram bot, command line, MCP server and agent integrations ([live](https://moneyowed.vercel.app)) |
| [moneyowed-sla](https://github.com/Jennycruzy/moneyowed-sla) | Telegraph miner 6198: SLA compliance, uptime, API health and contract answers for any buyer, with a daily public accuracy check |
| **moneyowed-mainnet** | This repo. Every mainnet transaction (real USDC on Solana and Base), rechecked with one command |
| [moneyowed-nvidia](https://github.com/Jennycruzy/moneyowed-nvidia) | NVIDIA (#22, #23): Nemotron in the NeMo Agent Toolkit with MONEY OWED's tools, cost per completed job and results in dollars |
| [moneyowed-tencent](https://github.com/Jennycruzy/moneyowed-tencent) | Tencent (#30, #02): support requests resolved with Hunyuan, against Hunyuan alone |
| [moneyowed-statseeker](https://github.com/Jennycruzy/moneyowed-statseeker) | Statseeker, Walmart, CVS (#39-#44): carrier SLA credits across 2,000 stores from Statseeker telemetry |

## License

MIT
