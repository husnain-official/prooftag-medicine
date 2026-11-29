  # ProofTag Medicine

A shared on-chain product-identity, custody-tracking, and request-escalation registry for pharmaceutical packs on Avalanche Fuji C-Chain.

![Network](https://img.shields.io/badge/Network-Avalanche_Fuji_(43113)-E84142)
![Solidity](https://img.shields.io/badge/Solidity-0.8.24-363636)
![Next.js](https://img.shields.io/badge/Next.js-15.5.29-000000)
![Tests](https://img.shields.io/badge/Hardhat_Tests-42_passing-2ea44f)
![License](https://img.shields.io/badge/License-MIT-blue)

[Live Demo](https://prooftag-medicine.vercel.app/) | [Demo Video](https://drive.google.com/drive/folders/12nLu_g2qLP4QVmadIG54uYi3kGM0qQp0?usp=drive_link) | [Contract on Explorer](https://explorer-test.avax.network/c-chain/address/0x717D47d6975D2c6c016810A13eb672a4BEb346af) | [Documentation](#documentation-index)

---

## Table of Contents

- [What is ProofTag Medicine](#what-is-prooftag-medicine)
- [The Problem](#the-problem)
- [Try It in 30 Seconds (No Wallet Needed)](#try-it-in-30-seconds-no-wallet-needed)
- [Honest Positioning](#honest-positioning)
- [Features](#features)
- [How It Works](#how-it-works)
- [Custody Stages](#custody-stages)
- [Roles at a Glance](#roles-at-a-glance)
- [Requests System at a Glance](#requests-system-at-a-glance)
- [Architecture](#architecture)
- [Tech Stack](#tech-stack)
- [Deployed Contract](#deployed-contract)
- [Getting Started](#getting-started)
- [Project Structure](#project-structure)
- [Testing](#testing)
- [Security and Transparency](#security-and-transparency)
- [Known Limitations and Roadmap](#known-limitations-and-roadmap)
- [Documentation Index](#documentation-index)
- [Hackathon and Credits](#hackathon-and-credits)

---

## What is ProofTag Medicine

ProofTag Medicine is a pharmaceutical verification and custody-tracking prototype built on Avalanche Fuji C-Chain (`chainId` `43113`). Approved manufacturers register individual medicine packs or batches in a single Solidity smart contract (`ProductRegistry.sol`), supply-chain participants record custody handoffs, and an administrator manages safety, risk, and diversion alerts.

The application serves pharmacists, patients, manufacturers, distributors, and regulatory reviewers through a role-aware Next.js frontend. Every state change emits a public on-chain event with the caller's address and timestamp so participants share one tamper-evident audit trail rather than fragmented company databases.

Any visitor can verify a pack immediately without installing a wallet or holding AVAX: opening the landing page, typing a Product ID or scanning a QR code queries the contract read-only over the public Avalanche Fuji RPC.

## The Problem

- Pharmacists and patients often lack a fast, shared source to verify whether a Product ID was registered by an authorized manufacturer or importer.
- Product recall notices, suspicious batch alerts, and diversion warnings are frequently scattered across paper notices, messaging groups, and isolated company portals.
- Manufacturer-hosted QR verification URLs can leave verification logic behind opaque private servers that external stakeholders cannot independently audit.
- Supply-chain parties need an attributable record showing who declared each handoff or safety change without inventing a private backend or token economy.

## Try It in 30 Seconds (No Wallet Needed)

Open [LIVE_URL](https://prooftag-medicine.vercel.app/) or click any seeded Product ID below to inspect the live Avalanche Fuji contract directly without connecting MetaMask:

| Product ID | Drug | Strength | Batch | Demonstrated State | Direct Link |
|---|---|---|---|---|---|
| `DEMO-AMOX-500-001` | Amoxicillin | `500mg` | `BATCH-PK-2026-A1` | Registry `Registered`, Custody `In Warehouse` (mutates to `Flagged/Diverted` if the full demo has been run) | [Verify](https://prooftag-medicine.vercel.app/?id=DEMO-AMOX-500-001) |
| `DEMO-AUGM-625-002` | Co-Amoxiclav | `625mg` | `BATCH-PK-2026-B2` | Risk `Flagged` (amber review warning) | [Verify](https://prooftag-medicine.vercel.app/?id=DEMO-AUGM-625-002) |
| `DEMO-PANADOL-500-003` | Paracetamol | `500mg` | `BATCH-PK-2026-C3` | Recall `Recalled` (red recall warning banner) | [Verify](https://prooftag-medicine.vercel.app/?id=DEMO-PANADOL-500-003) |
| `DEMO-CEFT-1G-004` | Ceftriaxone | `1g` | `BATCH-PK-2026-D4` | Registry `Revoked` (red revocation banner) | [Verify](https://prooftag-medicine.vercel.app/?id=DEMO-CEFT-1G-004) |
| `DEMO-UNREGISTERED-999` | — | — | — | `Not found` (unregistered ID) | [Verify](https://prooftag-medicine.vercel.app/?id=DEMO-UNREGISTERED-999) |

> [!NOTE]
> Write portals (`/manufacturer`, `/distributor`, `/pharmacy`, `/admin`) require a browser wallet (MetaMask or Avalanche Core) connected to Avalanche Fuji with an approved role. Submitting `/requests/new` requires any wallet with Fuji AVAX for gas. See [Demo Video](https://drive.google.com/drive/folders/12nLu_g2qLP4QVmadIG54uYi3kGM0qQp0?usp=drive_link) and [docs/DEMO_GUIDE.md](docs/DEMO_GUIDE.md) for full multi-wallet walkthroughs.

## Honest Positioning

> [!IMPORTANT]
> **What ProofTag Medicine does and does not prove**
>
> - **Transparency and accountability layer:** ProofTag Medicine records *who declared what and when* in a public, tamper-evident ledger on Avalanche Fuji.
> - **"Registered" does not prove physical authenticity:** A `Registered` status proves only that an approved manufacturer wallet registered that Product ID. A printed QR code is a database lookup, not a physical anti-counterfeit seal, and can be photocopied onto fake packaging. Physical anti-tamper seals, holographic labels, and regulatory inspections are still required.
> - **Single trusted Admin prototype:** In this contract, one deployer address holds Admin authority with no multi-sig, timelock, or transfer mechanism implemented yet.
> - **Unaudited hackathon testnet prototype:** Built for Avalanche Fuji (`chainId` `43113`) only, unaudited, and not a replacement for DRAP or any regulatory system. See [docs/SECURITY_AND_LIMITATIONS.md](docs/SECURITY_AND_LIMITATIONS.md).

## Features

### Public (No Wallet Required for Reading)
- **Wallet-free verification (`/`)**: Search by Product ID or scan a QR code using the device camera (`html5-qrcode`) to query the public Fuji RPC.
- **Four-dimension status display**: Displays Registry, Risk/Review, Recall/Safety, and Custody badges independently, plus decoded JSON metadata and supply-stage diversion guidance.
- **Read-only request inspection (`/requests/[id]`)**: View any request's status, decoded plain-text details, evidence URLs, and Admin decision note without connecting a wallet.

### Manufacturer (`/manufacturer`)
- **Product registration**: Register unique `productId` strings (up to 256 bytes) with structured metadata packed into an inline JSON data URI (up to 4,096 bytes) via `registerProduct`.
- **QR tag generation**: Generate a downloadable PNG QR code (`qrcode.react`) pointing to `<baseUrl>/?id=<productId>` and copy the verification URL after confirmation.
- **Initial custody handoff**: Advance custody for the wallet's own registered products from `Manufactured` to `InWarehouse` or `InTransit`.

### Distributor (`/distributor`)
- **Supply-chain custody progression**: Scan QR codes or enter Product IDs to advance products along `InWarehouse` <-> `InTransit` or deliver them to `AtPharmacy`.
- **Role guardrails**: Displays explicit explanations when a product stage belongs to another role (for example, `Manufactured`, `AtPharmacy`, `Dispensed`, or `FlaggedDiverted`).

### Pharmacy (`/pharmacy`)
- **Dispense recording**: Scan or look up products in `AtPharmacy` and transition them to `Dispensed`.
- **Pre-dispense safety blocks**: Displays red (`DO NOT DISPENSE`) or amber (`CAUTION`) banners and disables the dispense button in the UI when a product is `Recalled`, `Revoked`, `FlaggedDiverted`, or Risk `Flagged`.

### Requests & Escalation (`/requests`, `/requests/new`, `/requests/[id]`)
- **Role-scoped request submission (`/requests/new`)**: Any Fuji wallet can file `DiversionReport`, `GeneralComplaint`, or `ManufacturerApproval`; approved supply-chain roles and Admin can also file `StatusChange` and `CustodyUpdate`; Admin and Manufacturers can file `EmergencyRecall`.
- **Submitter tracking (`/requests`)**: Lists requests created by the connected wallet (`getRequestsByCreator`) and lets the creator cancel `Open` requests (`cancelRequest`).

### Admin (`/admin`)
- **Requests Inbox**: Fetches all on-chain requests newest-first (`getRequestCount` + batched `getRequest`), filters by status tab or request type, and updates lifecycle status (`UnderReview`, `Approved`, `Rejected`, `Executed`) with optional decision notes (`setRequestStatus`).
- **Linked change execution**: Loads a Product ID from an `Approved` request so status or custody updates pass that request's ID as `relatedRequestId` instead of `0`, and approves `ManufacturerApproval` creators in-place.
- **Role management**: Checks current roles (`getRoles`), approves or revokes `Manufacturer`, `Distributor`, and `Pharmacy` addresses, and displays up to 10 recent `RoleUpdated` events across the latest 10,000 blocks.
- **Direct status & custody controls**: Updates Registry, Risk, Recall, and Custody (including setting or recovering from `FlaggedDiverted`).

## How It Works

```mermaid
flowchart LR
  M["Approved Manufacturer"] -->|"registerProduct()"| C["ProductRegistry.sol (Fuji)"]
  C -->|"Custody: Manufactured"| M2["Manufacturer / Distributor / Pharmacy"]
  M2 -->|"updateCustodyStatus(..., 0)"| C
  P["Public / Pharmacist"] -->|"QR Scan or Product ID (/)"| C
  P -->|"createRequest()"| R["Requests Queue (Proposals Only)"]
  R -->|"Admin reviews in /admin"| A["Admin Wallet"]
  A -->|"setRequestStatus() + update*Status(..., requestId)"| C
```

### Four Status Dimensions

| Dimension | Enum Values (Numeric ID) | Controlled By | Purpose |
|---|---|---|---|
| **Registry status** | `Registered` (0), `Revoked` (1) | Admin only (`updateRegistryStatus`) | Indicates whether a registered record remains active |
| **Risk status** | `None` (0), `Flagged` (1), `Cleared` (2) | Admin only (`updateRiskStatus`) | Signals review alerts or clearance after investigation |
| **Recall status** | `None` (0), `Recalled` (1), `UnderInvestigation` (2) | Admin only (`updateRecallStatus`) | Indicates safety recalls or ongoing investigations |
| **Custody stage** | `Manufactured` (0), `InWarehouse` (1), `InTransit` (2), `AtPharmacy` (3), `Dispensed` (4), `FlaggedDiverted` (5) | Role-gated (`updateCustodyStatus`); Admin can set any | Tracks the last declared supply-chain stage |

## Custody Stages

```mermaid
stateDiagram-v2
  [*] --> Manufactured: registerProduct()
  Manufactured --> InWarehouse: Product Manufacturer
  Manufactured --> InTransit: Product Manufacturer
  InWarehouse --> InTransit: Distributor
  InWarehouse --> AtPharmacy: Distributor
  InTransit --> AtPharmacy: Distributor
  InTransit --> InWarehouse: Distributor
  AtPharmacy --> Dispensed: Pharmacy
  Manufactured --> FlaggedDiverted: Admin only
  InWarehouse --> FlaggedDiverted: Admin only
  InTransit --> FlaggedDiverted: Admin only
  AtPharmacy --> FlaggedDiverted: Admin only
  Dispensed --> FlaggedDiverted: Admin only
  FlaggedDiverted --> InWarehouse: Admin recovery (or any stage)
```

| Current Stage | Allowed Target Stages | Who May Transition |
|---|---|---|
| `Manufactured` | `InWarehouse`, `InTransit` | Approving `product.manufacturer` (must still hold Manufacturer role) or Admin |
| `InWarehouse` | `InTransit`, `AtPharmacy` | Approved Distributor or Admin |
| `InTransit` | `AtPharmacy`, `InWarehouse` | Approved Distributor or Admin |
| `AtPharmacy` | `Dispensed` | Approved Pharmacy or Admin |
| `Dispensed` | Admin overrides only | Admin only |
| `FlaggedDiverted` (entering or leaving) | Any stage | Admin only (`AdminRequiredForDiversion` otherwise) |

Details and frontend safety rules: [docs/CUSTODY_AND_STATUS_MODEL.md](docs/CUSTODY_AND_STATUS_MODEL.md).

## Roles at a Glance

In `ProductRegistry.sol`, role booleans (`_approvedManufacturers`, `_approvedDistributors`, `_approvedPharmacies`) are independent from `admin`. In particular, `registerProduct` uses `onlyManufacturer`, so **Admin cannot register products unless Admin grants the Manufacturer role to its own address via `approveManufacturer`**.

| Action | Admin | Manufacturer | Distributor | Pharmacy | Public |
|---|---|---|---|---|---|
| Assign / revoke Manufacturer, Distributor, Pharmacy roles | ✅ | ❌ | ❌ | ❌ | ❌ |
| Register product (`registerProduct`) | ❌ (unless self-approved as Manufacturer) | ✅ | ❌ | ❌ | ❌ |
| Update Registry / Risk / Recall status | ✅ | ❌ | ❌ | ❌ | ❌ |
| Advance custody (`Manufactured` -> `InWarehouse`/`InTransit`) | ✅ (any) | ✅ (own registered product only) | ❌ | ❌ | ❌ |
| Advance custody (`InWarehouse` <-> `InTransit`, -> `AtPharmacy`) | ✅ (any) | ❌ | ✅ | ❌ | ❌ |
| Advance custody (`AtPharmacy` -> `Dispensed`) | ✅ (any) | ❌ | ❌ | ✅ | ❌ |
| Set or recover `FlaggedDiverted` | ✅ | ❌ | ❌ | ❌ | ❌ |
| Create `DiversionReport`, `GeneralComplaint`, `ManufacturerApproval` | ✅ | ✅ | ✅ | ✅ | ✅ |
| Create `StatusChange`, `CustodyUpdate` requests | ✅ | ✅ | ✅ | ✅ | ❌ |
| Create `EmergencyRecall` request | ✅ | ✅ | ❌ | ❌ | ❌ |
| Review / approve / reject / execute requests (`setRequestStatus`) | ✅ | ❌ | ❌ | ❌ | ❌ |
| Cancel own `Open` request (`cancelRequest`) | ✅ (own) | ✅ (own) | ✅ (own) | ✅ (own) | ✅ (own) |
| Read products, roles, and requests (`getProduct`, `getRoles`, `getRequest`) | ✅ | ✅ | ✅ | ✅ | ✅ |

Full role and gate breakdown: [docs/ROLES_AND_PERMISSIONS.md](docs/ROLES_AND_PERMISSIONS.md).

## Requests System at a Glance

- **Core rule:** Requests are **proposals only**. Calling `createRequest` never modifies a product's status or custody stage; `AdminRequestsInbox` lets the Admin approve and then manually execute linked product changes with `relatedRequestId = request.id`.
- **Six request types:** `StatusChange` (0), `CustodyUpdate` (1), `DiversionReport` (2), `GeneralComplaint` (3), `ManufacturerApproval` (4), `EmergencyRecall` (5).
- **Lifecycle:** `Open` -> `UnderReview` -> `Approved` -> `Executed` (or `Rejected` from `Open`/`UnderReview`; or `Cancelled` by the creator while `Open`).
- **UI coverage:** All six request types can be submitted on `/requests/new`, inspected on `/requests/[id]`, filtered and managed in `/admin`, and tracked by creator on `/requests`. `StatusChange` additionally collects a `requestedChange` text field, and `ManufacturerApproval` surfaces an in-place **Approve as Manufacturer** button in `/admin`.

Full reference: [docs/REQUESTS_SYSTEM.md](docs/REQUESTS_SYSTEM.md).

## Architecture

```mermaid
flowchart TB
  Browser["Next.js 15 App (Browser)"] -->|"Read-only queries (no wallet)"| RPC["Public Avalanche Fuji RPC"]
  Browser -->|"Role actions (signed tx)"| Wallet["MetaMask / Core Wallet (Chain ID 43113)"]
  RPC --> Contract["ProductRegistry.sol on Avalanche Fuji"]
  Wallet --> Contract
```

- **No backend database or API server:** Reads go directly from the browser (`ethers.js` `JsonRpcProvider`) to the configured Fuji RPC URL; writes go directly from the user's EVM wallet (`BrowserProvider`) to `ProductRegistry`.
- **Automatic network enforcement:** Write helpers check `eth_chainId` and call `wallet_switchEthereumChain` / `wallet_addEthereumChain` for Fuji (`43113` / `0xa86a`).
- **Role detection:** The `useRole` hook reads `getRoles(address)` and re-evaluates on `accountsChanged` and `chainChanged` events.
- **Metadata storage:** Product and request JSON metadata is encoded in UTF-8 data URIs (`data:application/json;...`) within the 4,096-byte `MAX_METADATA_URI_LENGTH` limit, with optional external HTTP/IPFS link strings.
- **QR verification URLs:** `/manufacturer` embeds `${NEXT_PUBLIC_BASE_URL || window.location.origin}/?id=<productId>` inside generated QR codes.

Full details: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Tech Stack

| Layer | Technology | Installed / Configured Version |
|---|---|---|
| Blockchain | Avalanche Fuji C-Chain | Chain ID `43113` |
| Smart Contract | Solidity (`contracts/ProductRegistry.sol`) | `^0.8.24` (Hardhat compiler `0.8.24`) |
| Contract Tooling | Hardhat (`hardhat`, `@nomicfoundation/hardhat-toolbox`) | `2.30.0` (package spec `^2.22.0` / `^5.0.0`) |
| Frontend Framework | Next.js (App Router), React, TypeScript | Next.js `15.5.29`, React `19.3.1`, TS `^5.7.2` |
| Styling | Tailwind CSS | `^3.4.17` |
| Blockchain Client | `ethers` | `6.17.0` |
| QR Generation & Scan | `qrcode.react`, `html5-qrcode` | `^4.2.0`, `^2.3.8` |

## Deployed Contract

| Property | Value |
|---|---|
| **Contract Address** | `0x717D47d6975D2c6c016810A13eb672a4BEb346af` |
| **Network** | Avalanche Fuji C-Chain |
| **Chain ID** | `43113` (`0xa86a`) |
| **Deployment Block** | `61740958` |
| **Deploy Tx Hash** | `0x4942ded919dbc3032701d61872357dcafe08b7535e09a24bd4b2983f3cf6ede1` |
| **Explorer Link** | [View on Fuji Explorer](https://explorer-test.avax.network/c-chain/address/0x717D47d6975D2c6c016810A13eb672a4BEb346af) |

## Getting Started

### Prerequisites

- Node.js 18+ and npm
- MetaMask or Avalanche Core wallet extension for write portals
- Fuji test AVAX on Admin, Manufacturer, Distributor, Pharmacy, or reporter accounts ([Avalanche Fuji Faucet](https://faucet.avax.network/))

### 1. Clone and Install Dependencies

```bash
git clone https://github.com/husnain-official/prooftag-medicine.git
cd prooftag-medicine
npm install
cd frontend
npm install
cd ..
```

### 2. Configure Environment Variables

Copy the example templates (names only below — never commit `.env` or `.env.local`):

- Root [`.env.example`](.env.example) -> `.env`:
  - `FUJI_RPC_URL`: Avalanche Fuji RPC endpoint for Hardhat (optional; defaults to `https://api.avax-test.network/ext/bc/C/rpc`)
  - `PRIVATE_KEY`: Admin/deployer private key used by `hardhat.config.js` and Hardhat scripts
  - `MANUFACTURER_ADDRESS`: Address to approve as Manufacturer (`scripts/approve-manufacturer.js`, `scripts/approve-roles.js`)
  - `DISTRIBUTOR_ADDRESS`: Address to approve as Distributor (`scripts/approve-roles.js`)
  - `PHARMACY_ADDRESS`: Address to approve as Pharmacy (`scripts/approve-roles.js`)
  - `MANUFACTURER_PRIVATE_KEY`: Approved manufacturer private key used by `scripts/seed-demo.js`
  - `NEXT_PUBLIC_BASE_URL`: Base URL printed in `scripts/seed-demo.js` summary links (optional; defaults to `http://localhost:3000`)
- Frontend [`frontend/.env.example`](frontend/.env.example) -> `frontend/.env.local`:
  - `NEXT_PUBLIC_FUJI_RPC_URL`: Public Avalanche Fuji JSON-RPC endpoint for browser reads (optional; defaults to `https://api.avax-test.network/ext/bc/C/rpc`)
  - `NEXT_PUBLIC_BASE_URL`: Public app origin embedded into generated QR codes on `/manufacturer` (optional; falls back to `window.location.origin`)

### 3. Compile and Run Contract Tests

```bash
npm run compile
npm test
```

*(Equivalent to `npx hardhat compile` and `npx hardhat test`.)*

### 4. Deploy, Approve Roles, and Seed Demo Data (Optional — Required Only for a Fresh Contract)

```bash
npm run deploy:fuji
npx hardhat run scripts/approve-roles.js --network fuji
npx hardhat run scripts/seed-demo.js --network fuji
```

`scripts/deploy.js` writes the new address, `deploymentBlock`, `chainId`, `txHash`, and full ABI to both `deployments/fuji.json` (gitignored) and `frontend/lib/contract.ts`.

### 5. Run, Typecheck, and Build the Frontend

```bash
cd frontend
npm run dev
```

Open `http://localhost:3000`. To run typecheck and production build checks:

```bash
cd frontend
npm run typecheck
npm run build
```

### Troubleshooting

| Symptom | Cause | Fix |
|---|---|---|
| Wallet prompts wrong network or write buttons stay blocked | Wallet is not on Avalanche Fuji (`43113`) | Click **Switch to Fuji** in the header/banner or add Chain ID `43113` (`0xa86a`) manually |
| Transaction fails with insufficient funds | Account has `0` test AVAX | Fund the wallet at [https://faucet.avax.network/](https://faucet.avax.network/) |
| UI still shows old wallet or role after changing account | Pending extension state or unapproved wallet | Verify active account in MetaMask, click **Refresh** on `/manufacturer` or check `/dashboard`, and confirm role approval on `/admin` |
| Vercel deployment fails or cannot find `package.json` | Repository root selected instead of `frontend` | Set Vercel **Root Directory** to `frontend` and redeploy; see [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) |
| Generated QR codes point to `http://localhost:3000` | `NEXT_PUBLIC_BASE_URL` missing when the frontend was built | Set `NEXT_PUBLIC_BASE_URL` to your `https://...` domain in Vercel / `.env.local` and redeploy |
| Public RPC returns HTTP `429` or timeouts | Rate limits on shared `api.avax-test.network` endpoint | Set `NEXT_PUBLIC_FUJI_RPC_URL` / `FUJI_RPC_URL` to a dedicated Fuji RPC provider and retry |

## Project Structure

Top two levels of the repository (excluding `node_modules`, `artifacts`, `cache`, `.next`):

```text
prooftag-medicine/
├── contracts/
│   └── ProductRegistry.sol        # Smart contract: roles, products, custody, requests
├── deployments/                   # Gitignored Fuji deployment output generated by deploy.js
│   └── fuji.json                  # Active Fuji address, deploymentBlock, txHash, ABI
├── docs/                          # Detailed architecture, security, contract, and user guides
│   └── ...                        # See Documentation Index below
├── frontend/                      # Next.js 15 App Router web application
│   ├── app/                       # Routes: /, /dashboard, /admin, /manufacturer, /distributor, /pharmacy, /requests*
│   ├── components/                # Shared UI: Header, RoleGate, CustodyWorkspace, VerifyClient, AdminRequestsInbox, QrScannerBox
│   ├── lib/                       # ABI constants, wallet/RPC helpers, useRole, registry & request codecs
│   ├── next.config.mjs            # Next.js configuration
│   ├── package.json               # Frontend scripts & dependencies
│   ├── postcss.config.mjs         # PostCSS config
│   ├── tailwind.config.ts         # Tailwind CSS config
│   ├── tsconfig.json              # Strict TypeScript config
│   └── .env.example               # Frontend environment variable template
├── scripts/
│   ├── approve-manufacturer.js    # Legacy single-manufacturer approval script
│   ├── approve-roles.js           # Approves Manufacturer, Distributor, and Pharmacy addresses
│   ├── deploy.js                  # Deploys ProductRegistry and writes fuji.json + frontend/lib/contract.ts
│   └── seed-demo.js               # Idempotently seeds 4 demo products (+ custody step) on Fuji
├── test/
│   └── ProductRegistry.test.js    # Hardhat + Chai test suite (42 tests)
├── .env.example                   # Root Hardhat/script environment variable template
├── .gitignore                     # Git ignore rules for secrets and build outputs
├── hardhat.config.js              # Hardhat 2 + Solidity 0.8.24 + Fuji network setup
├── LICENSE                        # MIT License
├── package.json                   # Root scripts & Hardhat dependencies
├── ProofTag_Medicine_Next_Phase.md# Phase 2 planning spec (contains built + still-planned items)
└── prooftag_medicine.md           # Original MVP sprint handover document
```

## Testing

- **Automated contract suite:** **42 passing tests** in [`test/ProductRegistry.test.js`](test/ProductRegistry.test.js) covering deployment, role grants/revocations and `getRoles`, product registration and input/duplicate guards, Admin status updates with `relatedRequestId`, custody transitions and custom error reverts, and the Requests lifecycle.
- **Run automated tests:** `npm test` (`npx hardhat test`).
- **Run frontend verification:** `cd frontend && npm run typecheck && npm run build`.
- **Manual E2E checklist:** See [docs/TESTING.md](docs/TESTING.md).

## Security and Transparency

- ProofTag Medicine provides an attributable audit trail, not physical anti-counterfeit verification; copying a QR copies only the lookup URL.
- **Unaudited prototype:** The Solidity contract and Next.js frontend have not undergone a third-party security audit and run on Avalanche Fuji testnet only.
- **Single Admin authority:** One deployer wallet (`admin`) can grant/revoke roles, overwrite statuses, override custody stages (including on `Revoked` products), and control request outcomes; `admin` cannot currently be transferred or placed behind a multi-sig or timelock.
- **Public on-chain data:** All `productId`, `metadataURI`, `decisionNoteURI`, and request fields are permanently public on-chain; users must never enter patient personal data or private credentials.
- **RPC & browser assumptions:** Reads depend on external Fuji RPC availability; role-gated frontend writes execute in the user's wallet and assume an uncompromised browser extension and domain.

Read the full threat model and contract observations in [docs/SECURITY_AND_LIMITATIONS.md](docs/SECURITY_AND_LIMITATIONS.md).

## Known Limitations and Roadmap

- **No product history timeline UI (`Planned`):** Contract events (`ProductRegistered`, `*StatusUpdated`, `RoleUpdated`, `RequestCreated`, `RequestStatusChanged`) are emitted on-chain and visible in Fuji Explorer, and `/admin` displays recent `RoleUpdated` events (last 10,000 blocks), but a full product audit-trail timeline UI and `/history/[id]` route backed by a Subgraph (The Graph) are not built yet.
- **Inline data URIs instead of IPFS (`Planned`):** Product metadata and requests are encoded into inline JSON data URIs capped at 4,096 bytes rather than uploaded/pinned to IPFS automatically.
- **Single Admin EOA (`Planned`):** Transferring `admin` to a Safe multi-sig or timelock requires contract changes and redeployment.
- **Type-specific fields for `CustodyUpdate` and `EmergencyRecall` (`Planned`):** Both request types are submittable in `/requests/new` and actionable in `/admin`, but do not yet expose dedicated target-stage or batch-level execution controls.
- **Wallet-free reporting & privacy (`Planned`):** Filing requests requires a connected wallet with test AVAX, and all request content is globally readable on-chain.

See [docs/ROADMAP.md](docs/ROADMAP.md) for priorities and scope.

## Documentation Index

| Document | Description |
|---|---|
| [docs/SECURITY_AND_LIMITATIONS.md](docs/SECURITY_AND_LIMITATIONS.md) | Threat model, what the system does/does not prove, contract gaps, production requirements |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | System context, read/write sequences, wallet switching, metadata URIs, trade-offs |
| [docs/SMART_CONTRACT.md](docs/SMART_CONTRACT.md) | Complete reference for `ProductRegistry.sol` structs, enums, functions, events, errors |
| [docs/ROLES_AND_PERMISSIONS.md](docs/ROLES_AND_PERMISSIONS.md) | Detailed permission matrix, role assignment, `useRole` priority, `RoleGate` behavior |
| [docs/FRONTEND_GUIDE.md](docs/FRONTEND_GUIDE.md) | All 9 Next.js routes, hooks, helpers, error decoding, extension guide |
| [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) | Fuji deployment, non-upgradeable redeploys, Vercel config, QR regeneration, env table |
| [docs/TESTING.md](docs/TESTING.md) | Hardhat test breakdown plus manual end-to-end QA checklist |
| [docs/DEMO_GUIDE.md](docs/DEMO_GUIDE.md) | Demo wallet roles, seed data, reset workflow, transaction counts, recovery tips |
| [docs/DEMO_SCRIPT.md](docs/DEMO_SCRIPT.md) | Timed 4-minute spoken walkthrough and exact click path |
| [docs/REQUESTS_SYSTEM.md](docs/REQUESTS_SYSTEM.md) | Request types, JSON metadata schema, lifecycle, `relatedRequestId` linking |
| [docs/CUSTODY_AND_STATUS_MODEL.md](docs/CUSTODY_AND_STATUS_MODEL.md) | Four status dimensions, badge precedence, diversion risk messaging |
| [docs/ROADMAP.md](docs/ROADMAP.md) | Prioritized unbuilt features from the next-phase specification |
| [docs/FAQ.md](docs/FAQ.md) | Direct answers to judge and developer questions |
| [docs/screenshots/README.md](docs/screenshots/README.md) | Recommended screenshots for submission and documentation |

## Hackathon and Credits

Submitted to the **Avalanche Team1 Pakistan Basecamp Hackathon**. Built using an AI-assisted engineering workflow based on the specifications in [`prooftag_medicine.md`](prooftag_medicine.md) and [`ProofTag_Medicine_Next_Phase.md`](ProofTag_Medicine_Next_Phase.md).

Licensed under the [MIT License](LICENSE).
