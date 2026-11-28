# Frequently Asked Questions (FAQ)

> **Purpose:** Concise, direct answers to common technical, product-scope, and security questions for hackathon judges and developers.

## Table of Contents

- [Why blockchain instead of a traditional database?](#why-blockchain-instead-of-a-traditional-database)
- [What stops someone from copying a QR code?](#what-stops-someone-from-copying-a-qr-code)
- [Why Avalanche?](#why-avalanche)
- [Who controls the Admin role?](#who-controls-the-admin-role)
- [Why do public reporters need a wallet to file a request?](#why-do-public-reporters-need-a-wallet-to-file-a-request)
- [Is ProofTag Medicine production ready?](#is-prooftag-medicine-production-ready)
- [What happens if the Admin key is lost?](#what-happens-if-the-admin-key-is-lost)
- [What data is public?](#what-data-is-public)
- [How do I add a new role?](#how-do-i-add-a-new-role)
- [Can historical status and custody changes be viewed?](#can-historical-status-and-custody-changes-be-viewed)
- [How is this different from a manufacturer barcode database?](#how-is-this-different-from-a-manufacturer-barcode-database)

---

### Why blockchain instead of a traditional database?
In a multi-party supply chain (manufacturers, independent distributors, competing pharmacies, regulators, and the public), no single private company database is jointly trusted to host recalls, role authorizations, and custody declarations without silent edits. `ProductRegistry.sol` puts registrations, safety alerts, and actor signatures on one shared, public, append-only ledger while keeping public reads free via RPC.

### What stops someone from copying a QR code?
**Nothing in a standard printed QR code prevents photocopying.** A QR code is only a lookup pointing to `{{LIVE_URL}}/?id=<productId>`. If a counterfeiter copies a valid QR label onto a fake box, scanning it shows the real product's `Registered` record. Blockchain makes the digital registration shared and tamper-evident; physical anti-tamper seals, serialized scratch codes, and regulatory inspections are still required to bind the digital record to physical packaging. That limitation is stated directly on the Verify page disclaimer.

### Why Avalanche?
Avalanche Fuji C-Chain provides full EVM compatibility (Solidity `0.8.24`, Hardhat, `ethers` v6), quick block finality during interactive supply-chain handoffs, low test-gas cost via the public faucet, and straightforward future migration paths (such as institutional Avalanche L1s) while keeping verification accessible on standard C-Chain tooling.

### Who controls the Admin role?
In this prototype, a single deployer wallet (`admin`, set in `ProductRegistry.constructor()`) controls role approvals/removals, Registry/Risk/Recall updates, unrestricted custody overrides (`FlaggedDiverted`), and request approvals. Production governance would replace this single EOA with a multi-sig (e.g., Safe) and timelock. See [SECURITY_AND_LIMITATIONS.md](SECURITY_AND_LIMITATIONS.md).

### Why do public reporters need a wallet to file a request?
ProofTag Medicine has no backend server or API database (`ARCHITECTURE.md`), so calling `createRequest()` on Avalanche Fuji requires an EVM wallet (MetaMask or Core) and small test AVAX gas fees — which also acts as basic rate-limiting against anonymous request spam. Supporting wallet-free public reporting via a relayer is listed under [`ROADMAP.md`](ROADMAP.md). Public **reading** on `/` and `/requests/[id]` requires no wallet.

### Is ProofTag Medicine production ready?
**No.** It is an **unaudited hackathon prototype** running exclusively on Avalanche Fuji testnet (`chainId` `43113`) with a single Admin key and inline JSON data URIs. It is not a substitute for DRAP or any national regulator.

### What happens if the Admin key is lost?
Because `ProductRegistry.sol` sets `admin = msg.sender` in the constructor and has no admin-transfer or recovery function, losing the Admin private key permanently freezes role management, status updates, and request approvals on that contract address — requiring a fresh contract deployment. Loss of a Manufacturer, Distributor, or Pharmacy key is recoverable by having Admin approve a replacement address and remove the compromised one.

### What data is public?
**All data written to `ProductRegistry` is permanently public on-chain:** `productId`, `metadataURI` (drug name, strength, batch, expiry, optional image URL), manufacturer address, timestamps, custody/status updates, and every `Request` field (creator address, title, description, evidence links, location hint, optional contact, and admin decision note). Never enter personal or patient medical information.

### How do I add a new role?
Because `ProductRegistry.sol` is non-upgradeable, adding a new on-chain role requires updating the `Role` enum, approval mapping, and `getRoles()` in [`contracts/ProductRegistry.sol`](../contracts/ProductRegistry.sol), updating Hardhat tests, redeploying with `npm run deploy:fuji` (updating `frontend/lib/contract.ts`), updating `frontend/lib/useRole.ts` + `Header.tsx`, and adding the new App Router portal wrapped in `<RoleGate>`. See [FRONTEND_GUIDE.md](FRONTEND_GUIDE.md).

### Can historical status and custody changes be viewed?
Every change emits a rich on-chain event (`ProductRegistered`, `RegistryStatusUpdated`, `RiskStatusUpdated`, `RecallStatusUpdated`, `CustodyStatusUpdated`, `RoleUpdated`, `RequestCreated`, `RequestStatusChanged`) visible on the [Fuji Explorer](https://explorer-test.avax.network/c-chain/address/0x717D47d6975D2c6c016810A13eb672a4BEb346af). In the frontend UI today, `/admin` renders up to 10 recent `RoleUpdated` events (latest 10,000 blocks). A dedicated public per-product history timeline UI (`/history/[id]`) backed by The Graph is **`Planned`** in [`ROADMAP.md`](ROADMAP.md).

### How is this different from a manufacturer barcode database?
- **Multi-party attribution:** Manufacturers, distributors, pharmacies, and reviewers sign actions with distinct wallets against shared rules rather than one company writing to a private table.
- **Public request escalation & linking:** Diversion reports and recall requests stay publicly visible even before action, and Admin status updates can permanently reference `relatedRequestId`.
- **Independent verification:** Any pharmacist or developer can read `getProduct()` directly from Fuji RPC or Explorer without asking the manufacturer for API credentials.
