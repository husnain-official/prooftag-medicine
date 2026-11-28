# Security and Limitations

> **Purpose:** Define exactly what ProofTag Medicine proves, document the threat model and trust assumptions, record factual access-control and contract observations, and state what is missing before production deployment.

## Table of Contents

- [Scope and Status](#scope-and-status)
- [What the System Proves vs. Does Not Prove](#what-the-system-proves-vs-does-not-prove)
- [Threat Model](#threat-model)
- [Trust Assumptions](#trust-assumptions)
- [Data Visibility and Privacy](#data-visibility-and-privacy)
- [Access-Control Summary and Observed Gaps](#access-control-summary-and-observed-gaps)
- [Requirements for Production](#requirements-for-production)

---

## Scope and Status

ProofTag Medicine is an **unaudited hackathon prototype** deployed only on **Avalanche Fuji C-Chain** (`chainId` `43113`). It provides a shared transparency and accountability layer for medicine product records; it is **not** a certified medical compliance platform and **does not** replace national medicine regulators such as DRAP.

## What the System Proves vs. Does Not Prove

| Aspect | What ProofTag Medicine Proves | What ProofTag Medicine Does Not Prove |
|---|---|---|
| **Product registration** | A wallet address that held `_approvedManufacturers[msg.sender] == true` at the time of registration submitted that `productId`, `metadataURI`, and block timestamp. | That the physical medicine pack in a buyer's hand was produced by that company, contains genuine active ingredients, or matches the metadata. |
| **QR code scan** | The QR string encodes a `productId` or verification URL whose record exists (or does not exist) on `ProductRegistry`. | That the printed QR label is original and was not photocopied onto counterfeit packaging. |
| **Custody updates** | Which authorized wallet (`Manufacturer`, `Distributor`, `Pharmacy`, or `Admin`) declared a supply-chain stage transition, at which block, and optional `relatedRequestId`. | Physical possession, cold-chain temperature compliance, or whether an actor scanned the pack honestly. |
| **Risk and recall alerts** | The `Admin` address recorded a `RiskStatus`, `RecallStatus`, or `RegistryStatus` change (optionally linked to a Request ID). | Exhaustive market coverage; an `None` / `Registered` status only means no admin has flagged or revoked that ID yet. |
| **Requests and reports** | A given EVM address submitted a public proposal or diversion report at a timestamp. | That the allegation is verified fact until reviewed or investigated off-chain. |

## Threat Model

| Threat | How the Current Design Responds | Residual Risk |
|---|---|---|
| **QR copying / cloning** | The public Verify page displays an explicit disclaimer (`Verification Scope Disclaimer`) and supply-stage notice (`If this product is being offered for sale while still marked In Warehouse or In Transit, treat it as a potential diversion risk`). `registerProduct` rejects duplicate on-chain `productId` values. | High. Anyone can print copies of a legitimate QR code onto fake packs; without cryptographic serialized codes or physical tamper-evident seals, scans return the original product's `Registered` record. |
| **Malicious or compromised Manufacturer wallet** | Admin can call `removeManufacturer(address)` immediately to block future registrations and custody transitions from `Manufactured`, and can revoke affected IDs via `updateRegistryStatus`. | Medium-High. Previously registered products from that wallet remain in `_products` (`Revoked` must be updated per `productId`; there is no batch revoke function). |
| **Compromised Admin key** | All admin mutations emit attributable on-chain events (`RoleUpdated`, `*StatusUpdated`, `RequestStatusChanged`). | Critical. One externally owned account (`admin`) controls role assignments, all status dimensions, all custody overrides, and request decisions, and there is no role transfer or multi-sig. |
| **False custody declarations** | `updateCustodyStatus` enforces role checks and transition ordering (`Manufactured` -> warehouse/transit by original manufacturer -> `AtPharmacy` by distributor -> `Dispensed` by pharmacy) and emits `CustodyStatusUpdated` with `msg.sender`. | Medium. Approved supply-chain actors can declare premature or inaccurate handoffs. `ProductRegistry` records accountability rather than physical telemetry. |
| **Spam or abusive requests** | `StatusChange`, `CustodyUpdate`, and `EmergencyRecall` are gated by role (`UnauthorizedRequestType`). Public `createRequest` requires paying Avalanche Fuji gas and enforces length bounds (`MAX_PRODUCT_ID_LENGTH = 256`, `MAX_METADATA_URI_LENGTH = 4096`). | Medium. Any address with test AVAX can spam `DiversionReport`, `GeneralComplaint`, or `ManufacturerApproval`. The Admin Inbox loads all `1.._requestCount` requests in batches of 10, so heavy spam degrades Admin load time. |
| **Sensitive or personal data in public requests** | `/requests/new` displays a warning under Contact Info (`Public on-chain metadata — never enter patient personal data`). Both metadata and decision notes are rendered as plain text in React (no `dangerouslySetInnerHTML`). | High for user error. Data written via `createRequest` or `setRequestStatus` cannot be deleted from blockchain state or transaction logs once mined. |
| **Transaction ordering / front-running** | `registerProduct` rejects duplicate `productId` strings first-come-first-served; only approved manufacturers can register, limiting public front-running. | Low-Medium. If two approved manufacturers raced to register an identical unprefixed `productId`, the second reverts. Admin or creator actions could overlap (`cancelRequest` while Admin tries `setRequestStatus` in the same block), causing one tx to revert cleanly with `InvalidRequestTransition`. |
| **Fuji RPC outage or rate limiting** | `getReadOnlyProvider()` enforces a `12_000` ms timeout; `VerifyClient` surfaces a retry UI; `fetchRecentRoleChanges` queries in 2,000-block chunks; `fetchAllRequests` chunks `getRequest` calls in batches of 10. | Medium. The default endpoint (`https://api.avax-test.network/ext/bc/C/rpc`) is a single configured URL per build (`NEXT_PUBLIC_FUJI_RPC_URL`) with no automatic multi-RPC fallback list. |
| **Phishing or spoofed frontends** | Verify page links directly to the deployed contract on Fuji Explorer (`0x717D47d6975D2c6c016810A13eb672a4BEb346af`). QR verification URLs use `NEXT_PUBLIC_BASE_URL` when configured. | Medium. Users scanning a lookalike QR domain could land on a spoofed UI unless they verify the site domain and MetaMask signing prompt. |
| **Lost keys** | None on-chain. Role keys (`Manufacturer`, `Distributor`, `Pharmacy`) can be replaced by the Admin approving a new address and removing the old one. | Critical for `admin`. If the single deployer `admin` private key is lost, the contract has no `transferAdmin` or recovery path; a new contract would need to be deployed. |

## Trust Assumptions

1. **Trusted single Admin (`admin`):** The deployer wallet is assumed honest and available. Every status dimension (`Registry`, `Risk`, `Recall`), diversion override (`FlaggedDiverted`), role grant/removal, and request approval depends on this single EOA.
2. **Trusted onboarding (`onlyAdmin`):** Approval of legitimate pharmaceutical entities occurs off-chain before calling `approveManufacturer`, `approveDistributor`, or `approvePharmacy`.
3. **Testnet environment:** Avalanche Fuji C-Chain test AVAX has no economic spam deterrent and testnet history is not guaranteed as permanent regulatory infrastructure.
4. **Unaudited codebase:** Neither `contracts/ProductRegistry.sol` nor the frontend has been independently audited.

## Data Visibility and Privacy

- **Everything submitted on-chain is public and immutable:** Every call to `registerProduct`, `createRequest`, `setRequestStatus`, `update*Status`, and `approve*/remove*` writes permanent blockchain state and emits indexed/non-indexed event logs.
- **No off-chain database or deletion mechanism:** Cancelled (`cancelRequest`) or rejected (`Rejected`) requests stay permanently readable in `_requests` storage and `RequestCreated` logs.
- **Do not enter personal data:** Patients, pharmacists, or whistleblowers must **never** place names, CNICs, phone numbers, medical records, or patient details into Product IDs, request titles, descriptions, location hints, or the optional `contact` field.

## Access-Control Summary and Observed Gaps

Direct observations from inspecting [`contracts/ProductRegistry.sol`](../contracts/ProductRegistry.sol) and frontend consumers (documented factually; source code has not been altered):

### Access-Control Matrix Summary

- **`onlyAdmin` (`msg.sender == admin`)**: `approveManufacturer`, `removeManufacturer`, `approveDistributor`, `removeDistributor`, `approvePharmacy`, `removePharmacy`, `updateRegistryStatus`, `updateRiskStatus`, `updateRecallStatus`, `setRequestStatus`, and unrestricted transitions (including `FlaggedDiverted`) in `updateCustodyStatus`.
- **`onlyManufacturer` (`_approvedManufacturers[msg.sender]`)**: `registerProduct`.
- **`updateCustodyStatus` non-admin checks**: Requires an active role (`Manufacturer`, `Distributor`, or `Pharmacy`), blocks setting or leaving `FlaggedDiverted`, and restricts transitions by current stage (`Manufactured` requires `msg.sender == product.manufacturer` AND still `_approvedManufacturers[msg.sender]`; `InWarehouse` / `InTransit` require `_approvedDistributors[msg.sender]`; `AtPharmacy` requires `_approvedPharmacies[msg.sender]`).
- **`createRequest`**: `StatusChange` and `CustodyUpdate` require Admin or any of the three supply-chain roles; `EmergencyRecall` requires Admin or Manufacturer; `DiversionReport`, `GeneralComplaint`, and `ManufacturerApproval` are open to any caller.
- **`cancelRequest`**: Requires `msg.sender == req.creator` and `req.status == RequestStatus.Open`.

### Factual Observations and Known Contract / Integration Gaps

1. **No admin transfer or multi-sig:** `admin` is set once in `constructor()` and has no transfer or two-step ownership handover function.
2. **Admin is not a Manufacturer by default:** `onlyManufacturer` checks `_approvedManufacturers[msg.sender]` rather than `msg.sender == admin`. By default after deploy, Admin cannot call `registerProduct`, though Admin can call `approveManufacturer(admin)` on itself.
3. **Revoked or Recalled products are not blocked at the contract level for custody updates:**
   - `updateCustodyStatus` only checks `productExists(productId)` and custody stage rules — it does **not** check `registryStatus == Registered` or `recallStatus == None`.
   - On `/admin`, the UI disables Risk/Recall/Revoke buttons when `isRevoked`, but custody buttons remain enabled.
   - In `CustodyWorkspace.tsx`, only Pharmacy mode disables its action (`Dispensed`) when a product is `Flagged`, `Recalled`, `Revoked`, or `FlaggedDiverted`; Manufacturer and Distributor custody buttons remain clickable on flagged/recalled/revoked packs.
4. **`createRequest` does not check `_exists[productId]`:** Any arbitrary `productId` string (up to 256 bytes, or empty `""`) is accepted in `createRequest`. This intentionally allows reporting suspicious packs with unregistered IDs, but also means typos in `productId` are accepted without warning.
5. **Unbounded per-creator array (`_requestsByCreator`):** Every `createRequest` appends to `_requestsByCreator[msg.sender]`, and `getRequestsByCreator` copies the entire array of `Request` structs in memory. If one address creates a very large number of requests, `getRequestsByCreator` could exceed RPC view gas limits.
6. **Zero-address check is skipped on role removal:** `_setRole` checks `account != address(0)` only when `enabled == true`; calling `remove*` with `address(0)` is harmless (a no-op write emitting `RoleUpdated`) rather than reverting.
7. **Sequential RPC fan-out in Inbox:** `fetchAllRequests` calls `getRequestCount()` then fetches every ID from `N` down to `1` via individual `getRequest(id)` RPC calls in parallel batches of 10. This does not scale to thousands of requests without an indexer.
8. **Duplicate request count polling vs. navigation in `Header.tsx`:** Non-Admin role portals (`/distributor`, `/pharmacy`) gate access via `<RoleGate>` (`useRole`), whereas `/manufacturer` and `/admin` implement separate wallet/auth checks using `useFujiWallet`; in practice both check the same on-chain flags, though `/manufacturer` checks `isApprovedManufacturer` and `/admin` checks `admin()` directly.
9. **XSS safety vs. clickable evidence links:** Decoded request fields and product metadata are rendered strictly as React text nodes (preventing HTML/script injection), and `AdminRequestsInbox` / `[id]/page.tsx` restrict anchor rendering via `isHttpUrl` (`http:` / `https:` only). Note: on the Verify page (`VerifyClient.tsx` line 518), `lookup.metadata.image` is rendered as an `href` without checking `http:`/`https:`, while `<img>` rendering checks `http:`/`https:`.

## Requirements for Production

Before any real-world deployment on Avalanche C-Chain mainnet, ProofTag Medicine would require:

1. **Smart contract audit:** Independent security review of `ProductRegistry.sol` and any upgradeable or modular successors.
2. **Governance upgrade:** Move Admin authority from a single EOA to a multi-sig (such as Safe) paired with a timelock and explicit two-step role/ownership transfer.
3. **Key management and onboarding KYC:** Verified off-chain onboarding workflow before granting `Manufacturer`, `Distributor`, or `Pharmacy` keys, plus key rotation procedures.
4. **Regulator and supply-chain integration:** Integration with national drug regulatory identifiers (e.g., DRAP registration numbers) and enterprise ERP/serialization systems.
5. **Physical anti-tamper & copy-resistant tags:** Serialized cryptographic codes (challenge-response, NFC, or scratch-off PINs) and tamper-evident physical packaging so copying a visible label cannot mimic an unscratched pack.
6. **Dedicated indexing and storage:** Subgraph indexing (The Graph) for history/pagination and decentralized/redundant storage (IPFS) instead of inline data URIs.
