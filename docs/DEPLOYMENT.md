# Deployment Guide

> **Purpose:** Step-by-step instructions to deploy `ProductRegistry.sol` to Avalanche Fuji C-Chain, configure approved wallets and demo seed data, deploy the Next.js frontend on Vercel, manage environment variables, and handle non-upgradeable contract redeployments and QR updates.

## Table of Contents

- [Environment Variables Reference](#environment-variables-reference)
- [Deploying `ProductRegistry.sol` to Avalanche Fuji](#deploying-productregistrysol-to-avalanche-fuji)
- [Approving Roles and Seeding Demo Data](#approving-roles-and-seeding-demo-data)
- [Contract Non-Upgradeability](#contract-non-upgradeability)
- [Deploying the Frontend to Vercel](#deploying-the-frontend-to-vercel)
- [QR Code Base URL and Redeployment](#qr-code-base-url-and-redeployment)
- [Funding Test Wallets and Key Rotation](#funding-test-wallets-and-key-rotation)

---

## Environment Variables Reference

All variable **names** read by Hardhat config, scripts, and the Next.js frontend:

| Variable Name | Used By | Scope | Purpose |
|---|---|---|---|
| `FUJI_RPC_URL` | `hardhat.config.js` | Root `.env` | Fuji JSON-RPC endpoint for Hardhat (defaults to `https://api.avax-test.network/ext/bc/C/rpc`) |
| `PRIVATE_KEY` | `hardhat.config.js`, `deploy.js`, `approve-roles.js`, `approve-manufacturer.js`, `seed-demo.js` | Root `.env` | Admin/deployer EVM private key (`signers[0]`) — keep secret |
| `MANUFACTURER_ADDRESS` | `approve-roles.js`, `approve-manufacturer.js` | Root `.env` | Public address (`0x...`) approved as `Manufacturer` |
| `DISTRIBUTOR_ADDRESS` | `approve-roles.js` | Root `.env` | Public address (`0x...`) approved as `Distributor` |
| `PHARMACY_ADDRESS` | `approve-roles.js` | Root `.env` | Public address (`0x...`) approved as `Pharmacy` |
| `MANUFACTURER_PRIVATE_KEY` | `seed-demo.js` | Root `.env` | Approved manufacturer private key used by the seed script to call `registerProduct` and `updateCustodyStatus` — keep secret |
| `NEXT_PUBLIC_FUJI_RPC_URL` | `frontend/lib/wallet.ts` | Frontend `.env.local` / Vercel | Fuji JSON-RPC URL used by browser clients (defaults to `https://api.avax-test.network/ext/bc/C/rpc`) |
| `NEXT_PUBLIC_BASE_URL` | `frontend/app/manufacturer/page.tsx`, `scripts/seed-demo.js` | Frontend `.env.local` / Vercel & Root `.env` | Deployed origin (no trailing slash) encoded in QR verification URLs (`<baseUrl>/?id=...`) |

See root [`.env.example`](../.env.example) and [`frontend/.env.example`](../frontend/.env.example).

## Deploying `ProductRegistry.sol` to Avalanche Fuji

1. **Install dependencies and compile:**
   ```bash
   npm install
   npm run compile
   npm test
   ```
2. **Verify Admin wallet balance:** Ensure the `PRIVATE_KEY` address in `.env` holds Fuji test AVAX from [https://faucet.avax.network/](https://faucet.avax.network/).
3. **Run the deployment script:**
   ```bash
   npm run deploy:fuji
   ```
   *(Executes `hardhat run scripts/deploy.js --network fuji`.)*
4. **Verify generated outputs:** `scripts/deploy.js` automatically writes:
   - `deployments/fuji.json` (gitignored) — contains `address`, `deploymentBlock`, `txHash`, `network`, `chainId`, `deployedAt`, and `abi`.
   - [`frontend/lib/contract.ts`](../frontend/lib/contract.ts) (tracked in Git) — exports `PRODUCT_REGISTRY_ADDRESS`, `FUJI_CHAIN_ID`, `DEPLOYMENT_BLOCK`, and `PRODUCT_REGISTRY_ABI`.
5. **Commit `frontend/lib/contract.ts`** before pushing so Vercel builds against the new contract address and deployment block.

Currently active deployment values (from `deployments/fuji.json` and `frontend/lib/contract.ts`):
- Address: `0x717D47d6975D2c6c016810A13eb672a4BEb346af`
- Deployment Block: `61740958`
- Chain ID: `43113`

## Approving Roles and Seeding Demo Data

1. **Approve Manufacturer, Distributor, and Pharmacy addresses** configured in `.env`:
   ```bash
   npx hardhat run scripts/approve-roles.js --network fuji
   ```
   The script skips any role whose `*_ADDRESS` variable is empty or already approved, sends approval transactions via Admin, and verifies `getRoles()` after confirmation. *(Note: `scripts/approve-manufacturer.js` is the earlier single-role script kept for compatibility.)*

2. **Seed demo products:**
   ```bash
   npx hardhat run scripts/seed-demo.js --network fuji
   ```
   Ensure `MANUFACTURER_PRIVATE_KEY` in `.env` corresponds to an approved `Manufacturer` address with Fuji AVAX. The script idempotently registers `DEMO-AMOX-500-001`, `DEMO-AUGM-625-002`, `DEMO-PANADOL-500-003`, and `DEMO-CEFT-1G-004`, sets their initial states, moves `DEMO-AMOX-500-001` from `Manufactured` to `InWarehouse` (with `relatedRequestId = 0`), and prints a summary table including `DEMO-UNREGISTERED-999`.

## Contract Non-Upgradeability

`ProductRegistry.sol` does **not** use a proxy or upgradeability pattern:

- Any Solidity code change requires a brand-new contract deployment (`npm run deploy:fuji`).
- A redeploy creates a **new contract address** with empty `_products`, `_approved*`, and `_requests` state.
- After any redeploy, you must:
  1. Re-run `approve-roles.js` on the new address.
  2. Re-run `seed-demo.js` (or register products again).
  3. Commit the updated `frontend/lib/contract.ts` and redeploy the frontend.
  4. Regenerate any printed QR codes if they pointed to an older deployment context (although QR codes point to the Verify URL, the frontend at that URL queries whichever `PRODUCT_REGISTRY_ADDRESS` is compiled into `frontend/lib/contract.ts`).

## Deploying the Frontend to Vercel

1. Push the repository to GitHub (`{{REPO_URL}}`).
2. Create a new Vercel project importing the repository.
3. **Set Root Directory to `frontend`:** Under **Project Settings -> General -> Root Directory**, enter `frontend`. Next.js (`package.json`, `next.config.mjs`, `app/`) lives inside `frontend/`, not the repository root.
   - *(Note: When running `next build` in a monorepo-like root that also has a root `package-lock.json`, Next.js prints an `outputFileTracingRoot` multi-lockfile informational warning, which does not affect `next build` success when `frontend` is the Vercel root directory.)*
4. **Configure Environment Variables in Vercel:**
   - `NEXT_PUBLIC_FUJI_RPC_URL` (optional; custom Fuji RPC or `https://api.avax-test.network/ext/bc/C/rpc`)
   - `NEXT_PUBLIC_BASE_URL` (set to your assigned `https://...vercel.app` URL once known)
5. Deploy from the **production branch** (`main`).
6. Validate locally before pushing:
   ```bash
   cd frontend
   npm run typecheck
   npm run build
   ```

## QR Code Base URL and Redeployment

`NEXT_PUBLIC_BASE_URL` is a `NEXT_PUBLIC_*` build-time inline variable read in `frontend/app/manufacturer/page.tsx`:

```ts
const envBase = (process.env.NEXT_PUBLIC_BASE_URL || "").replace(/\/+$/, "");
const origin = envBase || (typeof window !== "undefined" ? window.location.origin : "");
```

- **First Vercel deploy caveat:** Until you deploy once, you may not know the final Vercel domain (`{{LIVE_URL}}`). After adding or updating `NEXT_PUBLIC_BASE_URL` in Vercel **Environment Variables**, you **must trigger a fresh Vercel redeploy** so Next.js bakes the updated value into the client bundle.
- **After URL changes:** If `NEXT_PUBLIC_BASE_URL` was missing when QR codes were earlier exported (or pointed to `http://localhost:3000`), re-enter or inspect the product IDs on the deployed URL and download updated QR PNGs (`prooftag-<productId>.png`). Existing QR codes pointing to a retired domain will no longer resolve that domain.

## Funding Test Wallets and Key Rotation

- **Funding:** Request Fuji AVAX for the Admin, Manufacturer, Distributor, Pharmacy, and any test reporter wallets from [https://faucet.avax.network/](https://faucet.avax.network/). Each wallet needs small amounts of test AVAX for write transactions; read-only verification requires `0` AVAX.
- **Rotating operational keys (`Manufacturer`, `Distributor`, `Pharmacy`):**
  1. Connect as Admin on `/admin`.
  2. Enter the new wallet address and click **Approve** under the desired role.
  3. Enter the old wallet address and click **Remove** under that role.
- **Rotating `admin` key:** Not supported on the existing contract because `admin` is set once in `constructor()`. Rotating an Admin key requires deploying a fresh `ProductRegistry` instance.
