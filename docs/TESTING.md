# Testing Guide

> **Purpose:** Summarize the automated Hardhat test suite covering `ProductRegistry.sol`, show how to run contract and frontend checks, and provide a manual end-to-end QA checklist before demo or submission.

## Table of Contents

- [Automated Smart-Contract Tests (42 Passing)](#automated-smart-contract-tests-42-passing)
- [Running Automated Checks](#running-automated-checks)
- [Manual End-to-End Test Checklist](#manual-end-to-end-test-checklist)

---

## Automated Smart-Contract Tests (42 Passing)

All **42 automated tests** live in [`test/ProductRegistry.test.js`](../test/ProductRegistry.test.js) and run against Hardhat's local EVM using Chai + `ethers` v6:

| Test Group (`describe`) | Count | What Is Verified |
|---|---|---|
| **Deployment** | 1 | Sets `deployer` as `admin`. |
| **Role management** | 7 | Approving/removing Manufacturer (`ManufacturerApproved` / `ManufacturerRemoved` + `RoleUpdated`), Distributor (`RoleUpdated`), Pharmacy (`RoleUpdated`), accurate `getRoles` flags across all roles, non-admin reverts, zero-address revert on approval. |
| **Product registration** | 10 | Manufacturer registration & `ProductRegistered` timestamp/event, initial state (`Registered`/`None`/`None`/`Manufactured`), unknown ID returns `exists=false`, duplicate ID revert, unapproved/removed wallet revert, empty/over-256B `productId` revert, empty/over-4096B `metadataURI` revert. |
| **Status updates** | 5 | Admin `updateRegistryStatus` (`Revoked`), `updateRiskStatus` (`Flagged` -> `Cleared`), `updateRecallStatus` (`Recalled` -> `UnderInvestigation` -> `None`), `relatedRequestId` logging in rich events, non-admin reverts, unknown `productId` revert. |
| **Custody status transitions** | 9 | Happy path (`Manufactured` -> `InWarehouse` -> `InTransit` -> `AtPharmacy` -> `Dispensed`), bounce `InTransit` <-> `InWarehouse`, direct `Manufactured` -> `InTransit`, `NotProductManufacturer` revert when a different manufacturer moves a pack, `UnauthorizedCustodyRole`, `InvalidCustodyTransition`, `AdminRequiredForDiversion` (setting & leaving `FlaggedDiverted`), Admin unrestricted overrides/recovery, unknown product revert, removed distributor revert. |
| **Requests system** | 10 | Public creation (`DiversionReport`, `GeneralComplaint`, `ManufacturerApproval`), zero mutation of product state on request creation, `StatusChange` & `CustodyUpdate` role checks, `EmergencyRecall` restricted to Manufacturer/Admin, length bounds on `metadataURI`/`productId`, full lifecycle (`Open` -> `UnderReview` -> `Approved` -> `Executed`), `Open` -> `Rejected` & `Open` -> `Approved` -> `Executed`, creator `cancelRequest` while `Open` & blocks on non-creator/non-Open, invalid transition reverts (`Open` -> `Executed`, Admin calling `Cancelled`, terminal states), `RequestNotFound` on `0` and `999`. |

## Running Automated Checks

```bash
# 1. Smart contract compile + 42 tests
npm run compile
npm test

# 2. Frontend TypeScript + Next.js production build
cd frontend
npm run typecheck
npm run build
```

*(Root `npm test` invokes `npx hardhat test`.)*

## Manual End-to-End Test Checklist

Verify against a local dev server (`npm run dev`) or deployed Vercel instance (`{{LIVE_URL}}`) connected to Fuji:

1. **Public Verify — Normal seeded product (`/`)**
   - Disconnect wallet or use an incognito window without MetaMask.
   - Open `/?id=DEMO-AMOX-500-001`.
   - **Expected:** Loads without wallet prompt; shows `Registered`, Risk `None`, Recall `None`, Custody `In Warehouse` (unless already mutated to `Flagged/Diverted` by an earlier demo run), decoded drug details (`Amoxicillin`, `500mg`), Manufacturer Explorer link, supply stage notice, and the Verification Scope Disclaimer.

2. **Public Verify — Flagged, Recalled, Revoked, Unknown**
   - Look up `DEMO-AUGM-625-002` -> **Expected:** Overall `Flagged`, amber `CAUTION: PRODUCT FLAGGED FOR REVIEW` banner.
   - Look up `DEMO-PANADOL-500-003` -> **Expected:** Overall `Recalled`, red `WARNING: PRODUCT RECALLED` banner.
   - Look up `DEMO-CEFT-1G-004` -> **Expected:** Overall `Revoked`, red `WARNING: REGISTRATION REVOKED` banner.
   - Look up `DEMO-UNREGISTERED-999` -> **Expected:** Overall `Not found`, `N/A` on Risk/Recall/Custody rows.

3. **Manufacturer Registration + Duplicate Error (`/manufacturer`)**
   - Connect approved Manufacturer wallet on Fuji.
   - Register a unique ID (e.g. `QA-TEST-001`) with drug name, strength, batch, expiry -> **Expected:** Signing -> mining (Explorer link) -> confirmed banner + PNG QR code generated (`Download QR as PNG` & `Copy URL` work).
   - Submit the exact same `QA-TEST-001` again -> **Expected:** Readable error banner: `"Duplicate Product ID: this ID is already registered on-chain..."`.

4. **Three-Wallet Custody Journey (`/manufacturer` -> `/distributor` -> `/pharmacy`)**
   - On `/manufacturer`, look up `QA-TEST-001` and click **Mark In Warehouse** -> **Expected:** Confirms and Custody badge updates to `In Warehouse`.
   - Switch MetaMask to Distributor wallet -> open `/distributor` -> look up `QA-TEST-001` -> click **Mark In Transit**, confirm, then click **Mark At Pharmacy** -> **Expected:** Transitions confirm and Explorer links appear.
   - Switch MetaMask to Pharmacy wallet -> open `/pharmacy` -> look up `QA-TEST-001` -> click **Mark Dispensed** -> **Expected:** Transitions to `Dispensed`; subsequently buttons disappear with `"This product has already been marked Dispensed."`

5. **Permission Blocks per Role**
   - Connect a wallet with `"No role"` -> check `/dashboard` (**No role** card), `/distributor` (**Not authorized** card), `/pharmacy` (**Not authorized** card), `/manufacturer` (**Not authorized** banner with disabled fieldset), and `/admin` (**Admin only** banner with disabled fieldsets).
   - On `/distributor`, look up a `Manufactured` product -> **Expected:** Shows `"Only the manufacturer can move a product out of Manufactured."`
   - On `/pharmacy`, look up `DEMO-PANADOL-500-003` (`Recalled`) and `DEMO-AUGM-625-002` (`Flagged`) -> **Expected:** Shows red `DO NOT DISPENSE` / amber `CAUTION` alert banner.

6. **Wrong Network Handling**
   - Switch MetaMask to Ethereum Mainnet (`1`) or another chain.
   - **Expected:** `WalletGuardBanner` displays `"Wrong network detected ... Switch to Fuji"`; clicking **Switch to Fuji** triggers MetaMask prompt back to Chain ID `43113`.

7. **Requests Lifecycle, Linked Execution, and Cancellation**
   - Connect any wallet -> open `/requests/new` -> verify dropdown shows only `Diversion Report`, `General Complaint`, and `Manufacturer Approval` for a `"No role"` wallet (whereas staff roles show `Status Change` / `Custody Update`, and Manufacturer/Admin also show `Emergency Recall`).
   - Submit a `DiversionReport` on `QA-TEST-001` -> open `/requests` -> verify it appears -> click **Cancel Request** (test cancellation on a complaint request so you keep the diversion request open!) -> **Expected:** Status becomes `Cancelled`.
   - Submit another `DiversionReport` on `QA-TEST-001` -> connect Admin on `/admin` -> click **Mark Under Review** -> enter a decision note -> click **Approve** -> click **Apply change ↓** -> verify banner says `relatedRequestId = <id>` -> click **Flag as Diverted** -> click **Mark request as Executed** -> **Expected:** Request ends in `Executed`; Verify page for `QA-TEST-001` displays `WARNING: FLAGGED / DIVERTED SUPPLY STAGE`.

8. **Role Approval & Removal (`/admin`)**
   - Connect Admin on `/admin` -> paste a test address in Role Management -> click **Check Roles** -> click **Approve** under `Distributor` -> verify **Checked Roles** shows `Distributor` pill and **Recent Role Changes** updates -> click **Remove** and confirm revert of role flag.

9. **Mobile Viewport Check**
   - Resize browser dev tools to `375px` width across `/`, `/manufacturer`, `/distributor`, `/pharmacy`, `/requests/new`, and `/admin`.
   - **Expected:** Header links wrap cleanly, buttons stack vertically without horizontal page overflow, long hex addresses wrap inside cards (`break-all`).

10. **XSS Safety Check (Plain-Text Rendering)**
    - Submit a test request on `/requests/new` with `<script>alert("xss")</script>` or `<img src=x onerror=alert(1)>` in Title and Description, plus `javascript:alert(1)` in an Evidence URL.
    - View the request on `/requests`, `/requests/[id]`, and `/admin` Inbox.
    - **Expected:** No script executes; tags display verbatim as harmless text, and `javascript:alert(1)` renders as non-clickable `(invalid URL)` plain text rather than an `<a href>` link.
