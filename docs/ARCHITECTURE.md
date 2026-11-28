# Architecture

> **Purpose:** Describe the system components, read and write data flows across the Next.js frontend and Avalanche Fuji, wallet/role mechanics, metadata encoding, and core design trade-offs.

## Table of Contents

- [System Context](#system-context)
- [Read Path (Wallet-Free Public Verification)](#read-path-wallet-free-public-verification)
- [Write Path (Role-Authorized Transaction)](#write-path-role-authorized-transaction)
- [Core Mechanisms](#core-mechanisms)
- [Design Decisions and Trade-Offs](#design-decisions-and-trade-offs)

---

## System Context

ProofTag Medicine uses a two-tier architecture with **no backend database or API server**: all authoritative state resides in [`contracts/ProductRegistry.sol`](../contracts/ProductRegistry.sol) on Avalanche Fuji C-Chain (`43113`), and the Next.js 15 App Router frontend communicates directly with the chain.

```mermaid
flowchart LR
  User["Visitor / Supply-Chain Actor"] --> UI["Next.js 15 App Router Frontend"]
  UI -->|"Read-only JSON-RPC (no wallet)"| RPC["Public Avalanche Fuji RPC"]
  UI -->|"EIP-1193 Sign & Send Tx"| Wallet["MetaMask / Core Wallet"]
  RPC --> Contract["ProductRegistry.sol (Fuji 43113)"]
  Wallet -->|"Switch / Add Chain 43113"| Wallet
  Wallet --> Contract
```

## Read Path (Wallet-Free Public Verification)

Visitors verifying a product on `/`, checking a request by ID on `/requests/[id]`, or loading contract admin metadata do **not** need a browser wallet installed or connected.

```mermaid
sequenceDiagram
  actor Visitor
  participant VerifyUI as "VerifyClient (/)"
  participant RegistryLib as "lib/registry.ts"
  participant RPC as "Fuji JSON-RPC (43113)"
  participant Contract as "ProductRegistry.sol"

  Visitor->>VerifyUI: Enter Product ID or Scan QR (?id=...)
  VerifyUI->>VerifyUI: extractProductId() & validateProductId()
  VerifyUI->>RegistryLib: fetchProduct(productId)
  RegistryLib->>RPC: getProduct(productId) via JsonRpcProvider (12s timeout)
  RPC->>Contract: eth_call getProduct(productId)
  Contract-->>RPC: (exists_, Product struct)
  RPC-->>RegistryLib: Decoded struct (4 status dimensions + metadataURI)
  RegistryLib-->>VerifyUI: ProductRecord + DecodedProductMetadata
  VerifyUI-->>Visitor: Status badges, warning banners, supply stage notice, disclaimer
```

## Write Path (Role-Authorized Transaction)

Every mutation (registering a product, advancing custody, assigning roles, updating statuses, creating/reviewing/cancelling requests) follows a standardized signing and network-enforcement sequence:

```mermaid
sequenceDiagram
  actor Actor as "Manufacturer / Distributor / Pharmacy / Admin / Public"
  participant UI as "Portal Page or CustodyWorkspace"
  participant RoleHook as "useRole / useFujiWallet"
  participant WalletLib as "lib/wallet.ts (MetaMask / Core)"
  participant Contract as "ProductRegistry.sol (Fuji)"

  Actor->>UI: Click action button (e.g. Mark In Transit)
  UI->>WalletLib: getWriteContract() -> connectWallet()
  WalletLib->>WalletLib: eth_requestAccounts + ensureFujiNetwork(43113)
  alt Wrong chain in wallet
    WalletLib->>WalletLib: wallet_switchEthereumChain / wallet_addEthereumChain (0xa86a)
  end
  UI-->>Actor: State = "signing" (Waiting for wallet signature)
  UI->>Contract: Send signed tx (e.g. updateCustodyStatus)
  UI-->>Actor: State = "mining" + Fuji Explorer tx link
  Contract-->>UI: Receipt confirmed in block #N
  UI->>RoleHook: Refresh product / roles / inbox state
  UI-->>Actor: State = "confirmed" + Explorer link
```

## Core Mechanisms

### 1. Wallet-Free Reads via Public RPC (`frontend/lib/registry.ts`)
- `getReadOnlyProvider()` creates a singleton `JsonRpcProvider` using `FetchRequest(FUJI_RPC_URL)` with `READ_ONLY_RPC_TIMEOUT_MS = 12_000` and `{ staticNetwork: true }` against `FUJI_CHAIN_ID` (`43113`).
- Because reads never invoke `window.ethereum`, mobile users, patients, and regulators can scan QR tags on `/` or open `/requests/[id]` on any browser without a wallet extension.

### 2. Automatic Network Enforcement (`frontend/lib/wallet.ts`)
- `ensureFujiNetwork()` queries `eth_chainId` before returning a signer.
- If the wallet is not on `43113` (`0xa86a`), it sends `wallet_switchEthereumChain`. If error code `4902` (`Unrecognized chain`) is returned, it falls back to `wallet_addEthereumChain` with `FUJI_NETWORK_PARAMS`, using `FUJI_RPC_URL` and `FUJI_EXPLORER_URL` (`https://explorer-test.avax.network/c-chain`).
- Live listeners on `accountsChanged` and `chainChanged` update UI state immediately via `useRole()` and `useFujiWallet()`.

### 3. Role Detection and Routing (`frontend/lib/useRole.ts`)
- When an account is connected, `useRole()` calls `fetchWalletRoles(address)` -> `contract.getRoles(address)` returning `(isAdmin, isManufacturer, isDistributor, isPharmacy)`.
- For single-badge UI display and `/dashboard` redirect priority, `resolvePrimaryRole()` applies strict precedence: `Admin` > `Manufacturer` > `Distributor` > `Pharmacy` > `Public`.
- Individual nav items in `Header.tsx` and access checks in `RoleGate.tsx` inspect each boolean independently, allowing a multi-role wallet to access all granted portals.

### 4. Metadata Encoding (Inline JSON Data URIs)
- Rather than requiring an off-chain database or IPFS pinning backend, product and request metadata is serialized in the browser and checked against `MAX_METADATA_URI_LENGTH` (`4096` bytes):
  - **Product registration (`/manufacturer`)** and **`scripts/seed-demo.js`**: Encode `data:application/json;utf8,<encodeURIComponent(JSON)>` containing `version`, `productId`, `drugName`, `strength`, `batch`, `expiry`, and optional `image`.
  - **Requests (`/requests/new`)** and **Admin decision notes (`AdminRequestsInbox.tsx`)**: Encode `data:application/json;base64,<base64-utf8-JSON>` via `encodeRequestMetadataURI` / `encodeDecisionNoteURI` for UTF-8 safety.
  - **Decoding (`registry.ts`, `requests.ts`)**: Safely handles `data:application/json;base64,...`, UTF-8 data URIs, raw JSON strings, or fallback plain URLs/strings, returning `"details unavailable"` on invalid request payloads without rendering raw HTML.

### 5. QR Code Format & `NEXT_PUBLIC_BASE_URL`
- After `registerProduct` confirms on `/manufacturer`, `buildVerifyUrl(id)` constructs `${envBase || window.location.origin}/?id=${encodeURIComponent(id)}` using `process.env.NEXT_PUBLIC_BASE_URL`.
- That URL is encoded in a PNG `<QRCodeCanvas>` (`qrcode.react`).
- On `/` and inside `CustodyWorkspace.tsx`, `QrScannerBox` (`html5-qrcode`) decodes either a full verification URL (extracting `?id=...` via `extractProductId()`) or a raw Product ID string.
- If `NEXT_PUBLIC_BASE_URL` is omitted during local testing or production build, QR codes inherit the browser's `window.location.origin` (which would encode `http://localhost:3000` if generated locally).

## Design Decisions and Trade-Offs

| Decision | Reason | Trade-Off |
|---|---|---|
| **Single smart contract (`ProductRegistry.sol`)** | Simplifies deployment, testing, ABI management (`deploy.js` updates `fuji.json` + `frontend/lib/contract.ts`), and Explorer verification. | Contract is not modular or upgradeable; changes require deploying a new address. |
| **Events + RPC chunk queries instead of large on-chain history arrays** | Storing every status change array inside `Product` would increase write gas and complicate structs. Rich `*StatusUpdated` events record old/new values, actor, and `relatedRequestId`. | Frontend currently lacks a subgraph indexer, so full product history timelines are deferred to [docs/ROADMAP.md](ROADMAP.md) (only the last 10,000 blocks of `RoleUpdated` are queried in `/admin`). |
| **Requests as non-mutating proposals** | Keeps status/custody authority verifiable and prevents public spam from flagging or recalling batches directly. | Requires Admin manual execution in `/admin` (passing `relatedRequestId`) followed by a second transaction to mark the request `Executed`. |
| **No backend server** | Eliminates centralized hosting state, database lock-in, and API key management for public verification. | Anyone filing a request in `/requests/new` must connect an EVM wallet and spend test AVAX, and `AdminRequestsInbox` must poll `1..getRequestCount()` from public RPC. |
| **Avalanche Fuji C-Chain** | EVM-compatible (Solidity `0.8.24`, Hardhat, `ethers` v6), fast finality, and low-friction test AVAX faucet for hackathon verification. | Testnet state only; relies on public Fuji RPC reliability unless `NEXT_PUBLIC_FUJI_RPC_URL` is customized. |
