# Demo Guide

> **Purpose:** Operational companion to [`DEMO_SCRIPT.md`](DEMO_SCRIPT.md): lists the required Fuji wallets, seeded demo products, state mutation warnings, reset instructions before re-recording, expected transaction count, and failure recovery steps.

## Table of Contents

- [Wallets and Roles Needed](#wallets-and-roles-needed)
- [Seeded Demo Data](#seeded-demo-data)
- [Warning: Demo Mutates `DEMO-AMOX-500-001`](#warning-demo-mutates-demo-amox-500-001)
- [Resetting Demo State Between Runs](#resetting-demo-state-between-runs)
- [Transaction Count and Timing](#transaction-count-and-timing)
- [Common Demo Failure Modes and Fixes](#common-demo-failure-modes-and-fixes)

---

## Wallets and Roles Needed

Prepare **4 MetaMask (or Core) accounts** funded with Avalanche Fuji AVAX ([Fuji Faucet](https://faucet.avax.network/)):

| MetaMask Account Label | On-Chain Role | Approved Via | Used In Demo Steps |
|---|---|---|---|
| **Admin** | Contract deployer (`admin`) | `constructor()` at deploy | Step 6 (`/admin` review, approve, flag diverted, mark executed) |
| **Manufacturer** | `Manufacturer` | `approveManufacturer` / `approve-roles.js` | Steps 3 & 4a (`/manufacturer` register + move to `In Warehouse`) |
| **Distributor** | `Distributor` | `approveDistributor` / `approve-roles.js` | Step 4b (`/distributor` move to `In Transit`, then `At Pharmacy`) |
| **Pharmacy** | `Pharmacy` | `approvePharmacy` / `approve-roles.js` | Steps 4c & 5 (`/pharmacy` mark `Dispensed`, `/requests/new` file `Diversion Report`) |

Verify approval before recording by checking the role badge in the header when switching accounts in MetaMask.

## Seeded Demo Data

Seeded idempotently by [`scripts/seed-demo.js`](../scripts/seed-demo.js):

| Product ID | Drug Name | Strength | Batch | Expiry | Initial Registry / Risk / Recall | Initial Custody Stage |
|---|---|---|---|---|---|---|
| `DEMO-AMOX-500-001` | Amoxicillin | `500mg` | `BATCH-PK-2026-A1` | `2028-06-30` | `Registered` / `None` / `None` | `In Warehouse` *(Manufacturer step seeded)* |
| `DEMO-AUGM-625-002` | Co-Amoxiclav | `625mg` | `BATCH-PK-2026-B2` | `2027-11-15` | `Registered` / `Flagged` / `None` | `Manufactured` |
| `DEMO-PANADOL-500-003` | Paracetamol | `500mg` | `BATCH-PK-2026-C3` | `2027-08-20` | `Registered` / `None` / `Recalled` | `Manufactured` |
| `DEMO-CEFT-1G-004` | Ceftriaxone | `1g` | `BATCH-PK-2026-D4` | `2027-03-10` | `Revoked` / `None` / `None` | `Manufactured` |
| `DEMO-UNREGISTERED-999` | — | — | — | — | Not on-chain (`Not found`) | — |

## Warning: Demo Mutates `DEMO-AMOX-500-001`

Steps 5–7 of [`DEMO_SCRIPT.md`](DEMO_SCRIPT.md) file a `DiversionReport` on `DEMO-AMOX-500-001` and have the Admin click **Flag as Diverted**, changing `DEMO-AMOX-500-001` on-chain from `In Warehouse` to **`Flagged/Diverted`**.

- If a judge visits `{{LIVE_URL}}/?id=DEMO-AMOX-500-001` **after** a recorded run that was not reset, they will see the red `Flagged/Diverted` diversion banner instead of a normal green state.
- **Always reset `DEMO-AMOX-500-001` back to `In Warehouse` after recording** so the live "Try it in 30 seconds" links match the expected demo state table.

## Resetting Demo State Between Runs

Because Avalanche Fuji state is permanent:

1. **Resetting `DEMO-AMOX-500-001` custody:**
   - Connect the **Admin** wallet on `/admin`.
   - Look up `DEMO-AMOX-500-001` under **Product Status Management**.
   - Click **In Warehouse** under **Update Custody Stage** and confirm the transaction (Admin can recover any stage from `FlaggedDiverted`).
   - Verify on `/` (`/?id=DEMO-AMOX-500-001`) that the stage displays `In Warehouse` and the red warning banner is gone.
2. **Product ID for Step 3 (`registerProduct`):**
   - Registration is **permanent and one-time per ID**. If `DEMO-LIVE-001` has already been registered during an earlier rehearsal, `registerProduct("DEMO-LIVE-001", ...)` will revert with `"Duplicate Product ID"`.
   - Increment the suffix on every rehearsal/take (e.g., `DEMO-LIVE-002`, `DEMO-LIVE-003`) before starting the recording!
   - *(Note: `seed-demo.js` is idempotent for existing products — it skips registration if an ID exists, though it only advances `DEMO-AMOX-500-001` from `Manufactured` -> `InWarehouse`, not back from `FlaggedDiverted`.)*

## Transaction Count and Timing

Total on-chain write transactions in one full run of [`DEMO_SCRIPT.md`](DEMO_SCRIPT.md): **10 transactions** (~2–4 seconds Fuji block confirmation each):

| Step | Wallet | Method Called | Tx Count |
|---|---|---|---|
| 1 & 2 | None (read-only) | `getProduct` | 0 |
| 3 | Manufacturer | `registerProduct` | 1 |
| 4a | Manufacturer | `updateCustodyStatus(..., InWarehouse, 0)` | 1 |
| 4b | Distributor | `updateCustodyStatus(..., InTransit, 0)` -> `updateCustodyStatus(..., AtPharmacy, 0)` | 2 |
| 4c | Pharmacy | `updateCustodyStatus(..., Dispensed, 0)` | 1 |
| 5 | Pharmacy | `createRequest(DiversionReport, "DEMO-AMOX-500-001", ...)` | 1 |
| 6 | Admin | `setRequestStatus(UnderReview)` -> `setRequestStatus(Approved)` -> `updateCustodyStatus(..., FlaggedDiverted, reqId)` -> `setRequestStatus(Executed)` | 4 |
| 7 | None (read-only) | `getProduct` | 0 |
| **Total** | | | **10 txs (~4 minutes spoken)** |

## Common Demo Failure Modes and Fixes

| Symptom During Demo | Likely Cause | Fix |
|---|---|---|
| `Duplicate Product ID` error on Step 3 | `DEMO-LIVE-001` was used in an earlier rehearsal | Use an unused suffix (`DEMO-LIVE-002`, etc.) |
| `DEMO-AMOX-500-001` shows `Flagged/Diverted` in Step 1 | Previous run wasn't reset | On `/admin` with Admin wallet, look up `DEMO-AMOX-500-001` and click **In Warehouse** before recording |
| Portal shows `Not authorized` after switching account in MetaMask | Switched to an unapproved wallet or extension hasn't emitted `accountsChanged` | Confirm the active account address in the header badge; verify approval in `/admin` Role Management |
| Transaction sits in pending or fails with `insufficient funds` | Active wallet ran out of Fuji AVAX | Top up from [https://faucet.avax.network/](https://faucet.avax.network/) before recording |
| New diversion request doesn't appear in `/admin` Inbox | RPC lag or stale inbox cache | Click **Refresh Inbox** in `/admin` |
| Camera scanner fails or shows permission denied on Step 1 | Recording on HTTP (not HTTPS / localhost) or desktop webcam locked by screen recorder | Use `Verify` text input with `DEMO-AMOX-500-001` (always keep an image/printout or text ready as backup) |
| Public Fuji RPC timeout (`429` / network error) | Public RPC rate limit | Retry lookup, or point `NEXT_PUBLIC_FUJI_RPC_URL` to a dedicated Fuji RPC endpoint before recording |
