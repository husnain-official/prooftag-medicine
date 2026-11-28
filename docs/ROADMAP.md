# Roadmap

> **Purpose:** Honest, prioritized list of capabilities that are **not** built yet, derived from gaps observed in the current codebase and planned items in [`ProofTag_Medicine_Next_Phase.md`](../ProofTag_Medicine_Next_Phase.md).

## Table of Contents

- [Implemented vs. Planned](#implemented-vs-planned)
- [Prioritized Planned Work](#prioritized-planned-work)

---

## Implemented vs. Planned

Custody stages, role management (`Manufacturer`, `Distributor`, `Pharmacy`), role detection (`useRole`), and the structured Requests System (`createRequest`, `/requests*`, `AdminRequestsInbox`) are **implemented** in the current contract and frontend. Every item below is **`Planned`** and not currently present in the application.

## Prioritized Planned Work

| Priority | Item | Current Code State | Why It Matters | Rough Scope | Status |
|---|---|---|---|---|---|
| **P1** | **Full product history timeline UI + The Graph Subgraph indexing** | All lifecycle events (`ProductRegistered`, `*StatusUpdated`, `RoleUpdated`, `RequestCreated`, `RequestStatusChanged`) emit on-chain and appear in Fuji Explorer. Only `/admin` shows the last 10,000 blocks of `RoleUpdated`. No `/history/[id]` route or Subgraph exists. | Lets patients, pharmacists, and auditors inspect chronological handoffs, actors, tx hashes, and linked `relatedRequestId`s directly on `/`. | Define Subgraph schema & deploy on The Graph (or custom indexer); add collapsible timeline UI on `/` and optional `/history/[id]` page. | `Planned` |
| **P1** | **Multi-sig or Timelock for Admin** | Single EOA `admin` set in `constructor()` with no transfer function. | Removes single-key risk over role grants, recalls, revocations, and diversion overrides. | Add two-step Admin transfer or deploy behind Safe multi-sig + TimelockController (requires contract redeployment). | `Planned` |
| **P2** | **IPFS storage for metadata and evidence** | Metadata & requests use inline UTF-8 JSON data URIs capped at `4,096` bytes (`MAX_METADATA_URI_LENGTH`); evidence URLs are pasted manually. | Enables durable, content-addressed photo/document attachments without calldata size limits. | Integrate client/server IPFS pinning (Pinata / web3.storage) for `metadataURI` and request evidence uploads. | `Planned` |
| **P2** | **Dedicated structured inputs for `CustodyUpdate` and `EmergencyRecall`** | All 6 request types can already be submitted on `/requests/new` and executed via **Apply change ↓** in `/admin`, but only `StatusChange` has a type-specific input (`Requested Status Change`). | Reduces ambiguity when filing custody correction requests or urgent batch recalls. | Add target `CustodyStatus` picker for `CustodyUpdate` and batch/urgency metadata fields in `NewRequestClient.tsx` + one-click presets in `/admin`. | `Planned` |
| **P2** | **Wallet-free public reporting relayer** | `/requests/new` requires connecting MetaMask/Core and holding Fuji AVAX to file `DiversionReport` or `GeneralComplaint`. | Enables everyday patients and clinic staff without crypto wallets to submit reports. | Add minimal authenticated/rate-limited relay API or account-abstraction paymaster (preserving anti-spam protections). | `Planned` |
| **P3** | **Paginated & role-scoped request inbox** | `fetchAllRequests()` iterates `N..1` over public RPC (`batchSize = 10`). All on-chain request data is globally readable. | Improves performance as request volume grows and clarifies workflow views per role. | Subgraph-backed cursor pagination on `/admin` and optional filtered views; keep public on-chain privacy limitations explicit. | `Planned` |
| **P3** | **Limited metadata updates by Manufacturer** | Registration writes immutable `metadataURI` (`registerProduct` rejects duplicates; no update function exists). Listed in Next Phase §2.2. | Allows correcting non-identifying metadata typos (or attaching recall bulletins) without changing core registration status. | Add `updateMetadataURI` (`onlyManufacturer` matching `product.manufacturer`) + event in next contract version. | `Planned` |
| **P3** | **Copy-resistant physical verification codes** | QR encodes plain `/?id=<productId>` URL only. | Prevents trivial label photocopying from returning identical "Registered" scans. | Pair registry records with scratch-off one-time PINs, cryptographic challenge-response labels, or tamper-evident NFC seals. | `Planned` |
| **P3** | **Formal smart-contract & frontend security audit** | Unaudited hackathon prototype on testnet. | Required before any production healthcare or mainnet deployment. | External third-party audit, expanded fuzz/invariant tests, and CI verification. | `Planned` |
