# ProofTag Medicine — Demo Script

> **Purpose:** Timed 4-minute spoken walkthrough and exact click path covering wallet-free verification, safety warnings, product registration, multi-role custody progression, diversion reporting, and request-linked admin execution. See [`DEMO_GUIDE.md`](DEMO_GUIDE.md) for wallet setup, reset steps, and troubleshooting.

**Duration:** ~4 minutes  
**Wallets needed:** Admin, Manufacturer, Distributor, Pharmacy (4 MetaMask accounts on Avalanche Fuji)  
**Prerequisites:** Demo products seeded (`npx hardhat run scripts/seed-demo.js --network fuji`), frontend running (`http://localhost:3000` or `{{LIVE_URL}}`)

---

## Table of Contents

- [0. Setup (Before Recording)](#0-setup-before-recording)
- [1. Public Verify Page — Normal Product (0:00–0:40)](#1-public-verify-page--normal-product-000040)
- [2. Flagged and Recalled Products (0:40–1:15)](#2-flagged-and-recalled-products-040115)
- [3. Manufacturer Registers a New Product (1:15–1:50)](#3-manufacturer-registers-a-new-product-115150)
- [4. Custody Flow: Manufacturer -> Distributor -> Pharmacy (1:50–2:40)](#4-custody-flow-manufacturer---distributor---pharmacy-150240)
- [5. Diversion Report — Pharmacy Files a Report (2:40–3:15)](#5-diversion-report--pharmacy-files-a-report-240315)
- [6. Admin Flags the Product with Request Linked (3:15–3:50)](#6-admin-flags-the-product-with-request-linked-315350)
- [7. Verify Shows the Warning (3:50–4:00)](#7-verify-shows-the-warning-350400)
- [Closing: "What stops someone from copying a QR code?"](#closing-what-stops-someone-from-copying-a-qr-code)
- [Quick Reference](#quick-reference)

---

## 0. Setup (Before Recording)

- Open the app at `{{LIVE_URL}}` (or `http://localhost:3000`).
- Have MetaMask open with 4 Fuji-funded accounts: **Admin**, **Manufacturer**, **Distributor**, and **Pharmacy** on Avalanche Fuji C-Chain (`43113`).
- Before starting, confirm `DEMO-AMOX-500-001` is at custody stage `In Warehouse` (Steps 5–7 below mutate it to `Flagged/Diverted`; see [`DEMO_GUIDE.md`](DEMO_GUIDE.md) to reset it between takes).
- Choose an unused Product ID suffix for Step 3 (`DEMO-LIVE-001` on your first run, incrementing if that ID was already registered).

---

## 1. Public Verify Page — Normal Product (0:00–0:40)

**Wallet:** None needed (stay disconnected or ignore MetaMask)

**Say:**
> "Let's start with what a pharmacist or patient sees. This is the public verification page — no wallet, no login, no extension needed."

**Do:**
1. On `/`, enter `DEMO-AMOX-500-001` and click **Verify** (or click **Scan QR** and scan the QR code for `DEMO-AMOX-500-001`).
2. Wait for the status card to load from the public Fuji RPC.

**Point out:**
- The green **Registered** badge on Registry
- **Risk / Review:** `None`, **Recall / Safety:** `None`, and **Custody:** `In Warehouse`
- The supply stage notice: *"Current declared supply stage: In Warehouse. This is the stage last declared by an authorized party..."*
- The Verification Scope Disclaimer at the bottom: *"Registered means a valid on-chain record exists. It does not by itself prove the physical medicine is authentic or safe."*

**Say:**
> "This is Amoxicillin 500mg. Four separate status dimensions show Registry is Registered, Risk is None, Recall is None, and Custody is In Warehouse — the stage last declared by the manufacturer. Notice our disclaimer at the bottom: we are explicit about what the blockchain record can and cannot prove."

---

## 2. Flagged and Recalled Products (0:40–1:15)

**Wallet:** Still none needed

**Do:**
1. Enter `DEMO-AUGM-625-002` and click **Verify**.
2. Point out the amber **Flagged** badge and caution banner (`CAUTION: PRODUCT FLAGGED FOR REVIEW`).

**Say:**
> "This Co-Amoxiclav batch has been flagged for review. The amber banner warns a pharmacist to pause before dispensing until the flag is cleared."

**Do:**
3. Enter `DEMO-PANADOL-500-003` and click **Verify**.
4. Point out the red **Recalled** badge and severe warning banner (`WARNING: PRODUCT RECALLED`).

**Say:**
> "And this Paracetamol batch has been recalled. Anyone scanning with a phone sees the exact same on-chain recall alert immediately."

---

## 3. Manufacturer Registers a New Product (1:15–1:50)

**Wallet:** Switch MetaMask to **Manufacturer**

**Do:**
1. Click **Connect Wallet** if not yet connected, then open **Manufacturer** (`/manufacturer`) from the top navigation.
2. Under **Register Medicine Pack / Batch**, enter:
   - **Unique Product ID:** `DEMO-LIVE-001` *(or a fresh suffix)*
   - **Drug Name:** `Ibuprofen`
   - **Strength:** `400mg`
   - **Batch Number:** `LIVE-BATCH-2026`
   - **Expiry Date:** `2028-12-31`
3. Click **Register Product On-Chain**.
4. Confirm in MetaMask and wait for **Product registered on Avalanche Fuji** plus the **Product QR Tag** PNG panel on the right.

**Say:**
> "The approved manufacturer registers this Ibuprofen pack on Avalanche Fuji and gets a downloadable QR code pointing directly back to the Verify page. The pack initializes at custody stage Manufactured."

---

## 4. Custody Flow: Manufacturer -> Distributor -> Pharmacy (1:50–2:40)

### 4a. Manufacturer Moves to In Warehouse

**Wallet:** Still **Manufacturer**

**Do:**
1. Scroll down to **Update Supply-Chain Custody Stage** on `/manufacturer`.
2. Enter `DEMO-LIVE-001` and click **Look up**.
3. Click **Mark In Warehouse** and confirm in MetaMask.

**Say:**
> "The manufacturer declares the pack moved from production into warehouse storage. Custody updates to In Warehouse."

### 4b. Distributor Moves to In Transit, Then At Pharmacy

**Wallet:** Switch MetaMask to **Distributor**

**Do:**
1. Open **Distributor** (`/distributor`) from the header.
2. Enter `DEMO-LIVE-001` (or scan its QR code via **Scan QR**) and click **Look up**.
3. Click **Mark In Transit**, confirm in MetaMask, wait for confirmation.
4. Once `Available Custody Actions` refreshes, click **Mark At Pharmacy** and confirm in MetaMask.

**Say:**
> "Now the distributor wallet takes over — moving custody to In Transit during delivery, then marking At Pharmacy on arrival. Notice each step enforces both role ownership and valid stage transitions in the smart contract."

### 4c. Pharmacy Marks as Dispensed

**Wallet:** Switch MetaMask to **Pharmacy**

**Do:**
1. Open **Pharmacy** (`/pharmacy`) from the header.
2. Look up `DEMO-LIVE-001` and confirm no safety warning banner is present.
3. Click **Mark Dispensed** and confirm in MetaMask.

**Say:**
> "Finally, the pharmacy verifies there are no risk or recall alerts and records the pack as Dispensed. Every handoff from Manufactured through Dispensed is now attributable on-chain."

---

## 5. Diversion Report — Pharmacy Files a Report (2:40–3:15)

**Wallet:** Still **Pharmacy** *(any Fuji wallet with gas can file a `Diversion Report`)*

**Do:**
1. Navigate to `/requests/new` (or click **Report a problem with this product →** from a Verify lookup on `DEMO-AMOX-500-001`).
2. Confirm **Request Type** is **Diversion Report**.
3. Fill in:
   - **Product ID:** `DEMO-AMOX-500-001`
   - **Title:** `Suspicious stock found in unauthorized shop`
   - **Description:** `This batch was observed for sale at an unlicensed vendor outside the authorized pharmacy channel.`
   - **Location Hint:** `Saddar, Karachi`
4. Click **Submit Request On-Chain** and confirm in MetaMask.
5. Note the new Request ID shown in the confirmation card.

**Say:**
> "What if a pharmacist spots a genuine batch ID being sold outside authorized channels? Any wallet can submit a Diversion Report. Crucially, requests are proposals only — submitting a report never modifies product status automatically."

---

## 6. Admin Flags the Product with Request Linked (3:15–3:50)

**Wallet:** Switch MetaMask to **Admin**

**Do:**
1. Open **Admin** (`/admin`) from the header (notice the blue Open request badge count).
2. In **Requests Inbox**, click the new Diversion Report (`Open`).
3. Click **Mark Under Review** and confirm.
4. Click **Approve** and confirm.
5. In the green **Apply change** panel, click **Apply change ↓** (the page scrolls down to **Product Status Management**, auto-loads `DEMO-AMOX-500-001`, and sets `relatedRequestId` to the approved Request ID).
6. Under **Update Custody Stage**, click **Flag as Diverted** and confirm in MetaMask.
7. Click **Mark request as Executed** in the purple confirmation banner and confirm.

**Say:**
> "The admin reviews and approves the report, then flags the product as Flagged/Diverted. Notice the transaction passes the Request ID as relatedRequestId, creating an auditable link from the public report to the admin's decision."

---

## 7. Verify Shows the Warning (3:50–4:00)

**Wallet:** None needed

**Do:**
1. Return to `/` and verify `DEMO-AMOX-500-001`.
2. Show the **Custody** badge (`Flagged/Diverted`) and the red `WARNING: FLAGGED / DIVERTED SUPPLY STAGE` alert banner.

**Say:**
> "Now anyone scanning this pack on the public Verify page immediately sees the red diversion warning without needing a wallet. Note for live testing: after running this demo, an Admin should reset DEMO-AMOX-500-001 custody back to In Warehouse if restoring the default seeded state."

---

## Closing: "What stops someone from copying a QR code?"

**Say:**
> "To be completely transparent: nothing in a plain QR code stops someone from photocopying the code onto a fake box. A QR code is a lookup pointing to the digital record, not an anti-counterfeit seal. The blockchain proves *which approved wallet declared what and when* — it does not by itself prove the physical medicine inside a pack matches that record.
>
> Physical anti-tamper packaging, regulatory inspection, and serialized cryptographic seals remain essential for the physical layer. ProofTag Medicine adds the shared, tamper-evident transparency and accountability layer across manufacturers, distributors, pharmacies, patients, and regulators."

---

## Quick Reference

| Step | Wallet | Route | Action |
|---|---|---|---|
| 1 | None | `/` | Verify `DEMO-AMOX-500-001` (`Registered`, `In Warehouse`) |
| 2 | None | `/` | Verify `DEMO-AUGM-625-002` (`Flagged`), `DEMO-PANADOL-500-003` (`Recalled`) |
| 3 | Manufacturer | `/manufacturer` | Register `DEMO-LIVE-001` + generate QR |
| 4a | Manufacturer | `/manufacturer` | Look up `DEMO-LIVE-001` -> **Mark In Warehouse** |
| 4b | Distributor | `/distributor` | Look up `DEMO-LIVE-001` -> **Mark In Transit** -> **Mark At Pharmacy** |
| 4c | Pharmacy | `/pharmacy` | Look up `DEMO-LIVE-001` -> **Mark Dispensed** |
| 5 | Pharmacy | `/requests/new` | Submit `Diversion Report` for `DEMO-AMOX-500-001` |
| 6 | Admin | `/admin` | Review -> **Approve** -> **Apply change ↓** -> **Flag as Diverted** (`relatedRequestId`) -> **Mark request as Executed** |
| 7 | None | `/` | Verify `DEMO-AMOX-500-001` -> red `WARNING: FLAGGED / DIVERTED SUPPLY STAGE` |
