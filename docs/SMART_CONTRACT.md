# Smart Contract Reference (`ProductRegistry.sol`)

> **Purpose:** Complete developer reference for [`contracts/ProductRegistry.sol`](../contracts/ProductRegistry.sol) — structs, enums, constants, storage, modifiers, custom errors, events, functions, and state transition rules verified against the source code.

## Table of Contents

- [Overview and Deployment](#overview-and-deployment)
- [Constants and State Variables](#constants-and-state-variables)
- [Data Model: Enums and Structs](#data-model-enums-and-structs)
- [Access-Control Modifiers](#access-control-modifiers)
- [Function Reference](#function-reference)
- [Custody Transition Rules](#custody-transition-rules)
- [Request Lifecycle Rules](#request-lifecycle-rules)
- [Events Reference](#events-reference)
- [Custom Errors Reference](#custom-errors-reference)
- [Storage and Gas Notes](#storage-and-gas-notes)

---

## Overview and Deployment

| Property | Value |
|---|---|
| **Contract** | `ProductRegistry` (`contracts/ProductRegistry.sol`, 618 lines) |
| **Solidity Pragma** | `^0.8.24` (compiled with `0.8.24`, optimizer enabled, `runs: 200`) |
| **Network** | Avalanche Fuji C-Chain (`chainId` `43113`) |
| **Deployed Address** | `0x717D47d6975D2c6c016810A13eb672a4BEb346af` |
| **Deployment Block** | `61740958` |
| **Explorer** | [View on Fuji Explorer](https://explorer-test.avax.network/c-chain/address/0x717D47d6975D2c6c016810A13eb672a4BEb346af) |

## Constants and State Variables

| Name | Type | Visibility | Details |
|---|---|---|---|
| `MAX_PRODUCT_ID_LENGTH` | `uint256` | `public constant` | `256` bytes maximum for `productId` |
| `MAX_METADATA_URI_LENGTH` | `uint256` | `public constant` | `4096` bytes maximum for `metadataURI` and `decisionNoteURI` |
| `admin` | `address` | `public` | Set to `msg.sender` in `constructor()` (no transfer function) |
| `_approvedManufacturers` | `mapping(address => bool)` | `private` | Approved manufacturer wallets |
| `_approvedDistributors` | `mapping(address => bool)` | `private` | Approved distributor wallets |
| `_approvedPharmacies` | `mapping(address => bool)` | `private` | Approved pharmacy wallets |
| `_products` | `mapping(string => Product)` | `private` | `productId` -> `Product` struct |
| `_exists` | `mapping(string => bool)` | `private` | Tracks whether `productId` has been registered |
| `_requestCount` | `uint256` | `private` | Increments on each `createRequest` (1-indexed IDs) |
| `_requests` | `mapping(uint256 => Request)` | `private` | `requestId` -> `Request` struct |
| `_requestsByCreator` | `mapping(address => uint256[])` | `private` | List of request IDs submitted per creator address |

## Data Model: Enums and Structs

### Enums

| Enum | Members & Integer Values |
|---|---|
| `RegistryStatus` | `Registered` (0), `Revoked` (1) |
| `RiskStatus` | `None` (0), `Flagged` (1), `Cleared` (2) |
| `RecallStatus` | `None` (0), `Recalled` (1), `UnderInvestigation` (2) |
| `CustodyStatus` | `Manufactured` (0), `InWarehouse` (1), `InTransit` (2), `AtPharmacy` (3), `Dispensed` (4), `FlaggedDiverted` (5) |
| `Role` | `Manufacturer` (0), `Distributor` (1), `Pharmacy` (2) |
| `RequestType` | `StatusChange` (0), `CustodyUpdate` (1), `DiversionReport` (2), `GeneralComplaint` (3), `ManufacturerApproval` (4), `EmergencyRecall` (5) |
| `RequestStatus` | `Open` (0), `UnderReview` (1), `Approved` (2), `Rejected` (3), `Executed` (4), `Cancelled` (5) |

### `Product` Struct

| Field | Type | Initial Value on `registerProduct` | Description |
|---|---|---|---|
| `productId` | `string` | Passed `productId` | Unique pack or batch+serial ID (1–256 bytes) |
| `manufacturer` | `address` | `msg.sender` | Manufacturer wallet that registered this ID |
| `metadataURI` | `string` | Passed `metadataURI` | Data URI, HTTPS URL, or IPFS URI (1–4,096 bytes) |
| `registeredAt` | `uint256` | `block.timestamp` | Block timestamp at registration |
| `registryStatus` | `RegistryStatus` | `RegistryStatus.Registered` (0) | Active or revoked status |
| `riskStatus` | `RiskStatus` | `RiskStatus.None` (0) | Risk/review dimension |
| `recallStatus` | `RecallStatus` | `RecallStatus.None` (0) | Safety/recall dimension |
| `custodyStatus` | `CustodyStatus` | `CustodyStatus.Manufactured` (0) | Current declared custody stage |

### `Request` Struct

| Field | Type | Initial Value on `createRequest` | Description |
|---|---|---|---|
| `id` | `uint256` | `++_requestCount` | Sequential 1-based request ID |
| `creator` | `address` | `msg.sender` | Address that created the request |
| `requestType` | `RequestType` | Passed `requestType` | Category determining creator permissions |
| `productId` | `string` | Passed `productId` | Related product ID (`""` if not product-specific; ≤ 256 bytes) |
| `metadataURI` | `string` | Passed `metadataURI` | Request details payload (1–4,096 bytes) |
| `status` | `RequestStatus` | `RequestStatus.Open` (0) | Lifecycle review status |
| `reviewer` | `address` | `address(0)` | Last admin reviewer who called `setRequestStatus` |
| `createdAt` | `uint256` | `block.timestamp` | Creation timestamp |
| `updatedAt` | `uint256` | `block.timestamp` | Last update or cancellation timestamp |
| `decisionNoteURI` | `string` | `""` | Admin decision note URI set via `setRequestStatus` |

## Access-Control Modifiers

| Modifier | Condition | Revert String |
|---|---|---|
| `onlyAdmin()` | `msg.sender == admin` | `"ProductRegistry: caller is not admin"` |
| `onlyManufacturer()` | `_approvedManufacturers[msg.sender]` | `"ProductRegistry: caller is not an approved manufacturer"` |
| `productExists(productId)` | `_exists[productId]` | `"ProductRegistry: product not found"` |

## Function Reference

### Role Management

| Signature | Caller | Behavior | Reverts On | Events Emitted |
|---|---|---|---|---|
| `approveManufacturer(address manufacturer)` | `onlyAdmin` | Sets `_approvedManufacturers[manufacturer] = true` | Non-admin; `manufacturer == address(0)` (`"ProductRegistry: zero address"`) | `RoleUpdated(..., Role.Manufacturer, true, msg.sender)`, `ManufacturerApproved(manufacturer)` |
| `removeManufacturer(address manufacturer)` | `onlyAdmin` | Sets `_approvedManufacturers[manufacturer] = false` | Non-admin | `RoleUpdated(..., Role.Manufacturer, false, msg.sender)`, `ManufacturerRemoved(manufacturer)` |
| `approveDistributor(address distributor)` | `onlyAdmin` | Sets `_approvedDistributors[distributor] = true` | Non-admin; zero address (`"ProductRegistry: zero address"`) | `RoleUpdated(..., Role.Distributor, true, msg.sender)` |
| `removeDistributor(address distributor)` | `onlyAdmin` | Sets `_approvedDistributors[distributor] = false` | Non-admin | `RoleUpdated(..., Role.Distributor, false, msg.sender)` |
| `approvePharmacy(address pharmacy)` | `onlyAdmin` | Sets `_approvedPharmacies[pharmacy] = true` | Non-admin; zero address (`"ProductRegistry: zero address"`) | `RoleUpdated(..., Role.Pharmacy, true, msg.sender)` |
| `removePharmacy(address pharmacy)` | `onlyAdmin` | Sets `_approvedPharmacies[pharmacy] = false` | Non-admin | `RoleUpdated(..., Role.Pharmacy, false, msg.sender)` |
| `isApprovedManufacturer(address manufacturer)` | Public (`view`) | Returns `_approvedManufacturers[manufacturer]` | — | — |
| `isApprovedDistributor(address distributor)` | Public (`view`) | Returns `_approvedDistributors[distributor]` | — | — |
| `isApprovedPharmacy(address pharmacy)` | Public (`view`) | Returns `_approvedPharmacies[pharmacy]` | — | — |
| `getRoles(address account)` | Public (`view`) | Returns `(isAdmin, isManufacturer, isDistributor, isPharmacy)` | — | — |

### Product Registration & Lookup

| Signature | Caller | Behavior | Reverts On | Events Emitted |
|---|---|---|---|---|
| `registerProduct(string calldata productId, string calldata metadataURI)` | `onlyManufacturer` | Stores new `Product` (`Registered`, `None`, `None`, `Manufactured`) and sets `_exists[productId] = true` | Non-manufacturer; empty/over-256B `productId`; empty/over-4096B `metadataURI`; duplicate ID (`"ProductRegistry: product ID already registered"`) | `ProductRegistered` |
| `getProduct(string calldata productId)` | Public (`view`) | Returns `(bool exists_, Product memory product)`; zeroed struct if `!exists_` | — | — |

> [!NOTE]
> `onlyManufacturer` checks `_approvedManufacturers[msg.sender]` rather than `msg.sender == admin`. Admin cannot call `registerProduct` unless Admin approves its own address via `approveManufacturer(admin)`.

### Product Status & Custody Updates

All four update functions take `uint256 relatedRequestId`. Pass `0` for standalone updates, or the ID of an approved `Request` for audit-trail attribution. None of these functions restrict updates when `registryStatus == RegistryStatus.Revoked` on-chain.

| Signature | Caller | Behavior | Reverts On | Events Emitted |
|---|---|---|---|---|
| `updateCustodyStatus(string calldata productId, CustodyStatus newStatus, uint256 relatedRequestId)` | Admin or role authorized for current/target stage | Sets `product.custodyStatus = newStatus` | Product not found; `UnauthorizedCustodyRole`; `AdminRequiredForDiversion`; `InvalidCustodyTransition`; `NotProductManufacturer` | `CustodyStatusUpdated` |
| `updateRegistryStatus(string calldata productId, RegistryStatus newStatus, uint256 relatedRequestId)` | `onlyAdmin` | Sets `product.registryStatus = newStatus` | Non-admin; product not found | `RegistryStatusUpdated` |
| `updateRiskStatus(string calldata productId, RiskStatus newStatus, uint256 relatedRequestId)` | `onlyAdmin` | Sets `product.riskStatus = newStatus` | Non-admin; product not found | `RiskStatusUpdated` |
| `updateRecallStatus(string calldata productId, RecallStatus newStatus, uint256 relatedRequestId)` | `onlyAdmin` | Sets `product.recallStatus = newStatus` | Non-admin; product not found | `RecallStatusUpdated` |

### Structured Requests

| Signature | Caller | Behavior | Reverts On | Events Emitted |
|---|---|---|---|---|
| `createRequest(RequestType requestType, string calldata productId, string calldata metadataURI)` | Varies by `requestType` | Mints sequential `requestId`, stores `Request` (`Open`), pushes ID to `_requestsByCreator[msg.sender]`, returns `requestId` | `UnauthorizedRequestType`; `productId` > 256B; empty/over-4096B `metadataURI` | `RequestCreated` |
| `setRequestStatus(uint256 requestId, RequestStatus newStatus, string calldata decisionNoteURI)` | `onlyAdmin` | Advances lifecycle status, sets `reviewer = msg.sender`, updates `updatedAt`, overwrites `decisionNoteURI` | Non-admin; `RequestNotFound`; `decisionNoteURI` > 4096B; `InvalidRequestTransition` | `RequestStatusChanged` |
| `cancelRequest(uint256 requestId)` | Request creator only | Sets status to `Cancelled` and updates `updatedAt` (leaves `decisionNoteURI` unchanged; emits `""` in event) | `RequestNotFound`; `NotRequestCreator`; `InvalidRequestTransition` (if status != `Open`) | `RequestStatusChanged` |
| `getRequest(uint256 requestId)` | Public (`view`) | Returns `Request memory` | `RequestNotFound(requestId)` if `requestId == 0 \|\| requestId > _requestCount` | — |
| `getRequestCount()` | Public (`view`) | Returns total number of created requests (`_requestCount`) | — | — |
| `getRequestsByCreator(address creator)` | Public (`view`) | Loops over `_requestsByCreator[creator]` and returns `Request[] memory` | — | — |

## Custody Transition Rules

Implemented in `updateCustodyStatus` (`contracts/ProductRegistry.sol` lines 339–410):

1. **Admin bypass (`msg.sender == admin`)**: Admin can set `custodyStatus` to **any** `CustodyStatus` value from **any** current stage (including setting `FlaggedDiverted` or recovering from `FlaggedDiverted`).
2. **Non-admin callers**:
   - First checks if caller has at least one approved role (`Manufacturer`, `Distributor`, or `Pharmacy`). Otherwise reverts with `UnauthorizedCustodyRole`.
   - Next checks if `current == FlaggedDiverted || newStatus == FlaggedDiverted`. If true, reverts with `AdminRequiredForDiversion`.
   - Then checks transition validity by `current` stage **before** checking the stage-specific role:

| Current Stage | Valid `newStatus` for Non-Admin | Role Required | Revert Errors |
|---|---|---|---|
| `Manufactured` | `InWarehouse`, `InTransit` | `_approvedManufacturers[msg.sender]` AND `msg.sender == product.manufacturer` | `InvalidCustodyTransition`, `UnauthorizedCustodyRole`, or `NotProductManufacturer` |
| `InWarehouse` | `InTransit`, `AtPharmacy` | `_approvedDistributors[msg.sender]` | `InvalidCustodyTransition` or `UnauthorizedCustodyRole` |
| `InTransit` | `AtPharmacy`, `InWarehouse` | `_approvedDistributors[msg.sender]` | `InvalidCustodyTransition` or `UnauthorizedCustodyRole` |
| `AtPharmacy` | `Dispensed` | `_approvedPharmacies[msg.sender]` | `InvalidCustodyTransition` or `UnauthorizedCustodyRole` |
| `Dispensed` | None (Admin only) | — | `InvalidCustodyTransition` |
| `FlaggedDiverted` | None (Admin only) | — | `AdminRequiredForDiversion` |

## Request Lifecycle Rules

| Current `status` | Allowed Next `status` | Function & Caller |
|---|---|---|
| `Open` (0) | `UnderReview` (1), `Approved` (2), `Rejected` (3) | `setRequestStatus` (`onlyAdmin`) |
| `Open` (0) | `Cancelled` (5) | `cancelRequest` (`req.creator` only) |
| `UnderReview` (1) | `Approved` (2), `Rejected` (3) | `setRequestStatus` (`onlyAdmin`) |
| `Approved` (2) | `Executed` (4) | `setRequestStatus` (`onlyAdmin`) |
| `Rejected` (3), `Executed` (4), `Cancelled` (5) | None (terminal) | Reverts with `InvalidRequestTransition` |

> [!NOTE]
> `createRequest` permits `StatusChange` and `CustodyUpdate` for Admin/Manufacturer/Distributor/Pharmacy, permits `EmergencyRecall` for Admin/Manufacturer, and permits `DiversionReport`, `GeneralComplaint`, and `ManufacturerApproval` for any address. Calling `createRequest` never modifies `_products`.

## Events Reference

| Event | Indexed Parameters | Other Parameters | Emitted When |
|---|---|---|---|
| `ManufacturerApproved` | `manufacturer` | — | `approveManufacturer` succeeds |
| `ManufacturerRemoved` | `manufacturer` | — | `removeManufacturer` succeeds |
| `RoleUpdated` | `account`, `role`, `actor` | `enabled` | Any `approve*` or `remove*` call succeeds |
| `ProductRegistered` | `productId`, `manufacturer` | `metadataURI`, `registeredAt` | `registerProduct` succeeds |
| `RegistryStatusUpdated` | `productId`, `actor` | `oldStatus`, `newStatus`, `relatedRequestId` | `updateRegistryStatus` succeeds |
| `RiskStatusUpdated` | `productId`, `actor` | `oldStatus`, `newStatus`, `relatedRequestId` | `updateRiskStatus` succeeds |
| `RecallStatusUpdated` | `productId`, `actor` | `oldStatus`, `newStatus`, `relatedRequestId` | `updateRecallStatus` succeeds |
| `CustodyStatusUpdated` | `productId`, `actor` | `oldStatus`, `newStatus`, `relatedRequestId` | `updateCustodyStatus` succeeds |
| `RequestCreated` | `requestId`, `actor`, `requestType` | `productId`, `metadataURI`, `status`, `timestamp` | `createRequest` succeeds |
| `RequestStatusChanged` | `requestId`, `actor` | `oldStatus`, `newStatus`, `decisionNoteURI`, `timestamp` | `setRequestStatus` or `cancelRequest` succeeds |

## Custom Errors Reference

| Error Signature | Trigger |
|---|---|
| `InvalidCustodyTransition(CustodyStatus currentStatus, CustodyStatus newStatus)` | Non-admin requests a target stage not permitted from `currentStatus` (including out of `Dispensed`) |
| `UnauthorizedCustodyRole(address actor, CustodyStatus currentStatus, CustodyStatus newStatus)` | Caller has no supply-chain role, or holds a role that does not own `currentStatus` (e.g., Distributor trying `Manufactured`) |
| `NotProductManufacturer(address actor, address registeredManufacturer)` | An approved Manufacturer who did not register `productId` tries to move it out of `Manufactured` |
| `AdminRequiredForDiversion(address actor, CustodyStatus currentStatus, CustodyStatus newStatus)` | Non-admin tries to set `FlaggedDiverted` or transition out of `FlaggedDiverted` |
| `UnauthorizedRequestType(address actor, RequestType requestType)` | Caller's wallet lacks permission for `StatusChange`, `CustodyUpdate`, or `EmergencyRecall` |
| `RequestNotFound(uint256 requestId)` | `requestId == 0` or `requestId > _requestCount` in `getRequest`, `setRequestStatus`, or `cancelRequest` |
| `NotRequestCreator(address actor, address creator)` | Wallet other than `req.creator` calls `cancelRequest` |
| `InvalidRequestTransition(RequestStatus currentStatus, RequestStatus newStatus)` | `setRequestStatus` tries an invalid state jump (such as `Open -> Executed` or `Open -> Cancelled`), or `cancelRequest` is called when `status != Open` |

## Storage and Gas Notes

- **Bounded string fields:** `MAX_PRODUCT_ID_LENGTH` (`256`) and `MAX_METADATA_URI_LENGTH` (`4096`) cap calldata and `Product` / `Request` storage slots per write.
- **No on-chain history arrays for status changes:** Status and custody updates overwrite the enum fields on `_products[productId]` and rely on rich `*StatusUpdated` event logs rather than appending storage arrays.
- **Per-creator request array growth:** `_requestsByCreator[creator]` stores `uint256[]` IDs and grows monotonically as a wallet submits requests; `getRequestsByCreator(creator)` allocates and returns a `Request[] memory` copy of length `ids.length` in a single `view` call.
