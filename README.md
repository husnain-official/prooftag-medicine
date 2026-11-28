# ProofTag Medicine

Pharmaceutical product identity, custody tracking, and verification registry on Avalanche C-Chain (Fuji testnet). An authorized manufacturer registers individual medicine packs on-chain, supply-chain actors record custody transitions, and anyone — pharmacist, doctor, or patient — scans a QR code to look up the product's registration, custody stage, and any recall or flag information through a simple, wallet-free public page.

---

> [!IMPORTANT]
> **Honest positioning (what this system is and is not)**
>
> ProofTag Medicine is a **transparency and accountability layer**, not a trustless authentication system. "Registered" on the blockchain means a wallet that was approved as a manufacturer submitted that product ID — it does **not** prove that the physical medicine in your hand is genuine or safe. A QR code can be photocopied. Blockchain makes the digital record shared and tamper-evident; physical anti-tamper features, regulatory inspection, and supply-chain trust are still required to link the on-chain record to the actual medicine pack.
>
> The system logs **who declared what and when**, creating a shared audit trail. It does not replace DRAP or any regulatory authority.

---

## Roles & Permission Matrix

| Role | Assign / Remove | Register Products | Update Status (Registry, Risk, Recall) | Custody Transitions | Requests |
|---|---|---|---|---|---|
| **Admin** | ✅ All roles | ❌ | ✅ All dimensions | ✅ Any stage, including FlaggedDiverted | ✅ Review, approve, reject, execute |
| **Manufacturer** | ❌ | ✅ Own products | ❌ | Manufactured → InWarehouse, InTransit (own products only) | ✅ Create (all types incl. EmergencyRecall) |
| **Distributor** | ❌ | ❌ | ❌ | InWarehouse ↔ InTransit, → AtPharmacy | ✅ Create (StatusChange, CustodyUpdate, DiversionReport, GeneralComplaint, ManufacturerApproval) |
| **Pharmacy** | ❌ | ❌ | ❌ | AtPharmacy → Dispensed | ✅ Create (same as Distributor) |
| **Public** | ❌ | ❌ | ❌ | ❌ | ✅ Create (DiversionReport, GeneralComplaint, ManufacturerApproval only) |

---

## Status Model (4 Dimensions)

| Dimension | Values | Who Controls |
|---|---|---|
| **Registry** | Registered · Revoked | Admin only |
| **Risk** | None · Flagged · Cleared | Admin only |
| **Recall** | None · Recalled · Under Investigation | Admin only |
| **Custody** | Manufactured · InWarehouse · InTransit · AtPharmacy · Dispensed · FlaggedDiverted | Role-based (see below) |

### Custody Stages & Transition Rules

```
Manufactured ──┬──→ InWarehouse ──┬──→ InTransit ──┬──→ AtPharmacy ──→ Dispensed
               │                  │                │
               └──→ InTransit ────┘                └──→ InWarehouse
                                                        (return)

Admin can set any stage, including FlaggedDiverted (diversion flag).
FlaggedDiverted is admin-only — no supply-chain role can set or leave it.
```

| From | To | Allowed Role |
|---|---|---|
| Manufactured | InWarehouse, InTransit | Manufacturer (own products only) |
| InWarehouse | InTransit, AtPharmacy | Distributor |
| InTransit | AtPharmacy, InWarehouse | Distributor |
| AtPharmacy | Dispensed | Pharmacy |
| Dispensed | _(no non-admin transitions)_ | — |
| Any stage | Any stage (incl. FlaggedDiverted) | Admin |

---

## Requests System

Structured on-chain requests allow anyone to report diversion, request status changes, or file complaints.

### Request Types

| Type | Who Can Create |
|---|---|
| `StatusChange` | Manufacturer, Distributor, Pharmacy, Admin |
| `CustodyUpdate` | Manufacturer, Distributor, Pharmacy, Admin |
| `DiversionReport` | Anyone |
| `GeneralComplaint` | Anyone |
| `ManufacturerApproval` | Anyone |
| `EmergencyRecall` | Manufacturer, Admin |

### Request Lifecycle

```
Open → Under Review → Approved → Executed
                   ↘ Rejected
Open → Cancelled (by creator only)
```

- Requests **never** modify product state directly — the admin reviews, then manually applies changes with the request ID linked for audit.
- Request metadata (title, description, evidence URLs) is stored as a base64-encoded JSON data URI in `metadataURI`.

---

## Architecture

```
┌────────────────────────┐
│   Next.js 15 Frontend  │   (Vercel / static)
│   App Router + Tailwind│
│   ethers.js v6         │
└──────────┬─────────────┘
           │  Public Fuji RPC (read)
           │  MetaMask / Core wallet (write)
           ▼
┌────────────────────────┐
│  ProductRegistry.sol   │   Solidity ^0.8.24
│  Avalanche Fuji C-Chain│   Chain ID 43113
│  (single contract)     │
└────────────────────────┘
```

- **Smart contract:** Solidity 0.8.24 — compiled and tested with Hardhat 2 + `@nomicfoundation/hardhat-toolbox` (ethers v6)
- **Frontend:** Next.js 15 (App Router), Tailwind CSS, ethers.js v6, `qrcode.react` (generate), `html5-qrcode` (scan)
- **Wallet:** MetaMask or Avalanche Core — required only for write operations; the public Verify page is fully wallet-free
- **No backend server** — the frontend reads directly from the public Fuji RPC and writes through the user's wallet

### Frontend Pages

| Route | Purpose | Wallet Required? |
|---|---|---|
| `/` | Public product verification (QR scan / ID lookup) | No |
| `/dashboard` | Role-based redirect after wallet connect | Yes |
| `/admin` | Role management, status controls, requests inbox | Yes (Admin) |
| `/manufacturer` | Product registration, custody updates | Yes (Manufacturer) |
| `/distributor` | Custody transitions (warehouse/transit/pharmacy) | Yes (Distributor) |
| `/pharmacy` | Mark dispensed, diversion warnings | Yes (Pharmacy) |
| `/requests` | Browse all requests | Yes |
| `/requests/new` | File a new request | Yes |
| `/requests/[id]` | Request detail + admin actions | Yes |

---

## Deployed Contract

| Field | Value |
|---|---|
| **Address** | [`0x717D47d6975D2c6c016810A13eb672a4BEb346af`](https://subnets-test.avax.network/c-chain/address/0x717D47d6975D2c6c016810A13eb672a4BEb346af) |
| **Network** | Avalanche Fuji C-Chain (43113) |
| **Deployment Block** | 61740958 |
| **Explorer** | [View on Fuji Explorer](https://subnets-test.avax.network/c-chain/address/0x717D47d6975D2c6c016810A13eb672a4BEb346af) |

---

## Getting Started

### Prerequisites

- Node.js ≥ 18
- An Avalanche Fuji wallet with test AVAX ([Fuji Faucet](https://faucet.avax.network/))

### Environment Variables

Create a `.env` file in the project root (never commit this):

```
FUJI_PRIVATE_KEY=         # Admin wallet private key (Hardhat deploy/scripts)
MANUFACTURER_ADDRESS=     # Address to approve as Manufacturer
MANUFACTURER_PRIVATE_KEY= # Manufacturer private key (seed script)
DISTRIBUTOR_ADDRESS=      # Address to approve as Distributor
PHARMACY_ADDRESS=         # Address to approve as Pharmacy
```

Create `frontend/.env.local`:

```
NEXT_PUBLIC_FUJI_RPC_URL=  # Avalanche Fuji RPC endpoint
```

### Install & Compile

```bash
npm install
npx hardhat compile
```

### Run Tests

```bash
npx hardhat test
```

### Deploy to Fuji

```bash
npx hardhat run scripts/deploy.js --network fuji
```

### Approve Roles

```bash
npx hardhat run scripts/approve-roles.js --network fuji
```

### Seed Demo Products

```bash
npx hardhat run scripts/seed-demo.js --network fuji
```

### Run the Frontend

```bash
cd frontend
npm install
npm run dev
```

The app runs at `http://localhost:3000`. For production, deploy to Vercel or any static host.

### Build & Typecheck

```bash
cd frontend
npm run typecheck
npm run build
```

---

## Demo Products (after seeding)

| Product ID | Drug | Status | Custody |
|---|---|---|---|
| `DEMO-AMOX-500-001` | Amoxicillin 500mg | Registered | InWarehouse |
| `DEMO-AUGM-625-002` | Co-Amoxiclav 625mg | Flagged | Manufactured |
| `DEMO-PANADOL-500-003` | Paracetamol 500mg | Recalled | Manufactured |
| `DEMO-CEFT-1G-004` | Ceftriaxone 1g | Revoked | Manufactured |
| `DEMO-UNREGISTERED-999` | _(not found)_ | Not registered | — |

---

## Known Limitations & Next Steps

1. **Full on-chain history timeline UI and The Graph indexing** — Currently there is no event-sourced timeline showing every status and custody change. Indexing with The Graph would enable efficient historical queries and a full product history view.

2. **IPFS for evidence storage** — Request evidence URLs and product metadata URIs currently use data URIs. Migrating to IPFS (via Pinata, web3.storage, etc.) would provide content-addressed, decentralized storage.

3. **Multi-sig or timelock for admin** — The admin is a single wallet. A multi-sig (Safe) or timelock contract would add governance safety for high-impact operations like recalls and role changes.

4. **CustodyUpdate and EmergencyRecall request execution screens** — The admin requests inbox supports executing StatusChange and DiversionReport requests. Dedicated execution flows for CustodyUpdate and EmergencyRecall request types are not yet built.

5. **Requests are publicly readable on-chain** — All request metadata (title, description, evidence) is stored on-chain and readable by anyone. Users should **not** include personal data, private health information, or sensitive business details in requests.

6. **QR code is a lookup, not a seal** — The QR code links to a blockchain record. Copying the QR copies the lookup, not the medicine. Physical anti-tamper measures are out of scope for this system.

---

## License

MIT

---

*Built for the Avalanche Team1 Pakistan Basecamp Hackathon. Fully AI-assisted / vibe-coded workflow.*
