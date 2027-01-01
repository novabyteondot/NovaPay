# NovaPay

**A non-custodial stablecoin invoicing and payment-link application for freelancers.** Generate an immutable USDC invoice, share a customer checkout, and verify the corresponding finalized Solana transaction server-side. Money goes from the customer's wallet to the merchant's own wallet. No wallet seed, private key, custody, custom smart contract, or MoonPay account is required for the cryptocurrency checkout.

> Portfolio project by NovaByte. The default mode is a simulation, not a live payment service. The devnet/mainnet integrations need deployment configuration and independent end-to-end testing before accepting real funds. Card payments are not implemented.

## Features

- Responsive merchant dashboard, invoice creation, search and filtering, payment history and settlement activity.
- Private merchant login for configured deployments; public, unguessable invoice links without exposing client names.
- Solana Pay transfer requests and QR codes for exact USDC amounts (devnet or mainnet, selected by server configuration).
- Finalized transaction verification against the expected invoice reference, wallet, native USDC mint and exact amount. Server-controlled state, atomic settlement and a unique payment signature.
- Downloadable receipts with transaction explorer links, and separate simulated receipts in demo mode.
- Persistent SQLite database, no client-side payment authority, no secret keys in frontend.
- Explicit mainnet gate, HTTPS requirement, secure session cookies, bounded request size, authentication attempt and RPC rate limiting.

## Start locally

Requirements: Node.js 24+ and npm.

```sh
npm ci
cp .env.example .env
npm start
```

Open http://localhost:3000 and create an invoice. The default local demo mode intentionally accepts simulated payments only. Click Checkout, simulate the payment and return to the dashboard to see its status. No real funds move.

```sh
npm test
```

The automated tests cover invoice creation, authentication, QR output, settlement deduplication, expected payment fields, and mode isolation. On-chain verification is tested with deterministic fixtures; no actual mainnet transaction has been executed.

## Real test-token checkout (recommended before going live)

Use a disposable Solana devnet wallet and devnet USDC. Configure the environment on the server, not in the browser:

| Variable | Development value |
|---|---|
| PAYMENTS_MODE | devnet |
| SOLANA_NETWORK | devnet |
| SOLANA_RECIPIENT | Your **public** devnet wallet address |
| SOLANA_RPC_URL | https://api.devnet.solana.com (default) |
| ADMIN_PASSWORD | Strong unique password, minimum 24 characters |
| PUBLIC_ORIGIN | Exact deployed HTTPS origin, or localhost for development |
| HOST | 127.0.0.1 locally; 0.0.0.0 behind HTTPS proxy |
| DATABASE_PATH | Persistent SQLite path, separate from any demo or live database |
| ALLOW_MAINNET_PAYMENTS | false |

Open the merchant dashboard, create a small invoice, and use a compatible Solana Pay wallet on the correct network to scan/open the request. Confirm the amount and merchant address shown in the wallet. Use **Check payment status** after finalization. The server checks the chain; the buyer can't mark a real payment paid. Test receipt, duplicate refresh, delayed confirmation, invalid amounts, and the correct network. The customer must use a Solana Pay-compatible wallet so the unique reference is included; address-only manual transfers are not automatically reconciled.

## Mainnet deployment checklist

Never use real funds until your devnet test is complete and a qualified reviewer has reviewed the payment and deployment configuration. Configure persistent storage and backups, HTTPS, a dedicated trusted Solana RPC with appropriate rate limits, a strong admin password, and your own receiving public address. Verify the recipient and USDC account in your wallet. Use a separate database from the test environment. The built-in verification gate rejects a wrong-network RPC endpoint.

Once ready, the explicit production configuration is `PAYMENTS_MODE=live`, `SOLANA_NETWORK=mainnet-beta`, and `ALLOW_MAINNET_PAYMENTS=true`. Use an exact HTTPS `PUBLIC_ORIGIN`. The server does not sign or submit transactions. A buyer must approve a clear, fixed Solana Pay transfer in their own wallet. Native USDC is fixed by network; arbitrary token mints are not accepted.

This is a single-merchant starter, not a multi-tenant payment platform and not a licensed financial service. It has not undergone an independent security audit. Actual settlement, merchant obligations, refunds, over/underpayments, expired invoices, and manual reconciliation must be addressed before commercial use. Public links expose description, amount and destination by design; avoid putting sensitive information in invoice descriptions.

### Deployment

NovaPay requires a small Node.js server with a durable volume. It is not a GitHub Pages-only app. A Dockerfile is included for deployments behind an HTTPS reverse proxy. Give the service a persistent writable data directory and supply the environment values using the hosting provider's secret manager. Never commit `.env` or payment credentials.

### Card payments

Not enabled. MoonPay Commerce offers provider-hosted checkout but requires eligibility, account onboarding, and approval; a regular MoonPay account alone does not enable live APIs. An integration would require merchant-approved API keys, a provider-hosted UI, server-owned charges, authenticated callbacks and a matching settlement record. The crypto path never stores card information or private keys.

## Architecture

```text
Merchant dashboard → Node HTTP API → SQLite invoice/settlement store
Customer checkout  → Solana Pay link / QR → Customer's wallet
Server verification → trusted Solana RPC → finalized payment → receipt
```

- `public/` — responsive browser UI
- `src/config.mjs` — closed-by-default environment configuration
- `src/payment.mjs` — fixed-asset payment request and verification
- `src/store.mjs` — SQLite invoice records and unique settlement signatures
- `src/server.mjs` — APIs, session handling and static UI
- `test/` — automated verification and HTTP tests

References: [Solana Pay transfer requests](https://solana.com/developers/docs/tools/solana-pay/quickstart/transfer-requests), [Circle official USDC mints](https://developers.circle.com/stablecoins/usdc-contract-addresses), [Solana RPC getTransaction](https://solana.com/developers/docs/rpc/http/gettransaction).

Built for the [NovaByte portfolio](https://novabyteondot.github.io/Novabyteondot/).

## Supabase hosted backend (alternative deployment)

NovaPay includes a TypeScript Edge Function and Postgres migration under `supabase/`. The hosted backend uses per-merchant authorization with Supabase Auth and a merchant allowlist. Only the service role may read or write the payment tables directly; public checkout routes expose only non-sensitive fields. No production payment mode is enabled by default.

1. Apply the migrations in `supabase/migrations/` to your dedicated project, in filename order.
2. Deploy the `novapay` function with `verify_jwt=false`, because its health and invoice checkout routes are public. Merchant routes **independently validate Supabase Auth user JWTs and the merchant allowlist**.
3. Create a confirmed Auth user using your own email in the Supabase dashboard and register their Auth user UUID in the merchant allowlist. Only grant access to the intended merchant. Do not enable broad public signup or direct table access.
4. Set `NOVAPAY_FRONTEND_ORIGIN` to the exact domain serving the intended frontend. Configure `NOVAPAY_MODE=demo` initially; test mode is the default. The Supabase runtime provides its own database and authentication keys to the function; never expose service-role keys.
5. Call `GET /functions/v1/novapay/health` to verify the database and mode. Use authenticated requests to `GET/POST /functions/v1/novapay/admin/invoices` and public invoice checkout at `GET /functions/v1/novapay/invoice/{uuid}`. Use the returned Solana Pay request with a locally generated QR. The check endpoint is `POST /functions/v1/novapay/invoice/{uuid}/check` and simulation exists only in demo mode.
6. For devnet, save your public receiving address through the authenticated merchant Settings screen, optionally configure `NOVAPAY_RPC_URL`, and set `NOVAPAY_MODE=devnet`. Do not enable live until a real devnet payment and independent review validate the deployed integration.

The existing Node.js frontend is for the Node server. A browser frontend consuming this alternative Edge API needs Supabase Auth and the separately configured public API base. The Edge Function does not serve HTML or collect user credentials.


## React + TypeScript dashboard

The original green NovaPay dashboard is now implemented in React and TypeScript using Vite, with typed invoice models and a Supabase API client. The React version lives in `web/`; the earlier Node server remains a separate backend option.

```sh
cd web
npm ci
npm run dev
npm run build
```

This preserves the sandbox: create invoices, filter/search, share links, simulate checkout and download demo receipts. Use **Connect workspace** for the optional approved Supabase merchant account. The public API key is browser-safe; merchant authentication and authorization are enforced on the server. The deployed origin is owner-private. Other connected frontend origins require configuring `NOVAPAY_FRONTEND_ORIGIN`. No real funds have been moved and card processing is not enabled.

## GitHub Pages portfolio demo

The repository root `index.html` and `assets/` contain the compiled React dashboard. Deploy the `main` branch from `/ (root)` in GitHub Pages. The public demo uses local simulated invoices and links to the private workspace for merchant access. Public UUID checkout links for connected invoices retrieve only the invoice's buyer-facing fields; admin API routes remain private. No public merchant or live payment flow is enabled. Rebuild in `web/` and copy `web/dist/` to the repository root to update the hosted demo.

## Merchant receiving address and share links

In Settings, save your public Solana receiving address. Connected merchants save their address with the authenticated API at `/admin/wallet`; new invoices use that address only when chain settlement is enabled, and existing destinations remain fixed. The public dashboard stores demo settings locally; it cannot configure real settlement. Click **Copy buyer link** to share an invoice. The merchant preview cannot process payment. The public buyer page retrieves connected invoice records using their unguessable UUID and displays only buyer-facing details; the merchant dashboard refreshes automatically. Browser-local demo invoices do not sync across devices. Real payments remain disabled.
