# Requests System

> **Purpose:** Document the structured on-chain Requests System — request types, role permissions, base64 JSON metadata schema, lifecycle transitions, Admin execution with `relatedRequestId`, and data visibility constraints.

## Table of Contents

- [Core Principle: Proposals Only](#core-principle-proposals-only)
- [Request Types and Permissions](#request-types-and-permissions)
- [UI Coverage Summary](#ui-coverage-summary)
- [Metadata JSON Schema](#metadata-json-schema)
- [Request Lifecycle](#request-lifecycle)
- [Admin Execution and `relatedRequestId` Linking](#admin-execution-and-relatedrequestid-linking)
- [Privacy Warning](#privacy-warning)

---

## Core Principle: Proposals Only

`createRequest()` **never modifies a product's status or custody stage**. Requests serve as a structured, public escalation log from supply-chain participants or members of the public to the contract Admin. Only after an Admin reviews, approves, and manually executes the corresponding status or custody transaction does product state change.

## Request Types and Permissions

Contract enum `RequestType` (`contracts/ProductRegistry.sol` lines 37–44):

| Type | Enum ID | Who May Create (`createRequest`) | `productId` Required in `/requests/new` UI | Extra UI Fields |
|---|---|---|---|---|
| `StatusChange` | `0` | Admin, Manufacturer, Distributor, Pharmacy | Yes | `Requested Status Change` (`requestedChange` text input) |
| `CustodyUpdate` | `1` | Admin, Manufacturer, Distributor, Pharmacy | Yes | Uses standard fields (`Title`, `Description`, etc.) |
| `DiversionReport` | `2` | **Anyone** (Public + all roles) | Yes | Uses standard fields |
| `GeneralComplaint` | `3` | **Anyone** (Public + all roles) | Optional | Uses standard fields |
| `ManufacturerApproval` | `4` | **Anyone** (Public + all roles) | Optional | Uses standard fields |
| `EmergencyRecall` | `5` | Admin, Manufacturer only | Yes | Uses standard fields |

> [!NOTE]
> At the contract level, `createRequest` permits any `productId` string up to `256` bytes (including `""` or an unregistered ID) so users can report suspicious packs with unknown labels. The `/requests/new` frontend enforces non-empty `productId` for `DiversionReport`, `StatusChange`, `CustodyUpdate`, and `EmergencyRecall`.

## UI Coverage Summary

| Screen | Supported Types | Capability |
|---|---|---|
| `/requests/new` | All 6 (`allowedTypes` filtered dynamically by `useRole()`) | Submit request (`createRequest`); supports `?id=<productId>` and `?type=diversionreport` URL params |
| `/requests` | All 6 (owned by connected wallet) | Lists creator's requests via `getRequestsByCreator`; allows `Cancel` on `Open` items |
| `/requests/[id]` | All 6 | Public read-only inspection without a wallet (`getRequest`); shows **Cancel Request** only to creator when `Open` |
| `/admin` (`AdminRequestsInbox`) | All 6 | Filter by status tab or type; review/approve/reject/execute (`setRequestStatus`); **Apply change ↓** (`relatedRequestId`) for `StatusChange`, `CustodyUpdate`, `DiversionReport`, and `EmergencyRecall`; **Approve as Manufacturer** button for `ManufacturerApproval` |

*Future improvement (`Planned`): adding a dedicated target-custody dropdown to `CustodyUpdate` and batch recall helpers to `EmergencyRecall` is tracked in [`ROADMAP.md`](ROADMAP.md).*

## Metadata JSON Schema

`encodeRequestMetadataURI()` in [`frontend/lib/requests.ts`](../frontend/lib/requests.ts) serializes request details into a UTF-8 safe `data:application/json;base64,...` URI (capped at `MAX_METADATA_URI_LENGTH` = `4096` bytes):

| Field | Type | Required | Description |
|---|---|---|---|
| `version` | `string` | Yes (`"1"`) | Schema version identifier |
| `title` | `string` | Yes | Short summary of the report or request |
| `description` | `string` | Yes | Detailed observation, batch note, or justification |
| `evidence` | `string[]` | Yes (may be `[]`) | List of supporting HTTPS/HTTP/IPFS reference links |
| `locationHint` | `string` | Optional | Coarse city/region note (e.g., `"Saddar, Karachi"`) |
| `contact` | `string` | Optional | Work contact reference (never personal patient info) |
| `requestedChange` | `string` | Optional | Populated for `StatusChange` requests (e.g., `"Mark as Recalled"`) |

### Sample JSON Payload

```json
{
  "version": "1",
  "title": "Suspicious stock found in unauthorized shop",
  "description": "Batch packs observed for retail sale outside authorized pharmacy distribution.",
  "evidence": [
    "https://example.org/evidence-photo-ref"
  ],
  "locationHint": "Saddar, Karachi",
  "contact": "compliance@pharmacy-example.org"
}
```

When decoding with `decodeRequestMetadataURI()`, malformed or non-JSON URIs safely return `"details unavailable"`, and all decoded fields render strictly as React plain text (never raw HTML).

## Request Lifecycle

Contract enum `RequestStatus`: `Open` (0), `UnderReview` (1), `Approved` (2), `Rejected` (3), `Executed` (4), `Cancelled` (5).

```mermaid
stateDiagram-v2
  [*] --> Open: "createRequest() by creator"
  Open --> UnderReview: "Admin (setRequestStatus)"
  Open --> Approved: "Admin (setRequestStatus)"
  Open --> Rejected: "Admin (setRequestStatus)"
  Open --> Cancelled: "Creator only (cancelRequest)"
  UnderReview --> Approved: "Admin (setRequestStatus)"
  UnderReview --> Rejected: "Admin (setRequestStatus)"
  Approved --> Executed: "Admin (setRequestStatus)"
  Rejected --> [*]
  Executed --> [*]
  Cancelled --> [*]
```

- Only the **original creator** (`msg.sender == req.creator`) can call `cancelRequest`, and only while `status == Open`.
- Only the **Admin** can call `setRequestStatus`, and Admin cannot move a request to `Cancelled` (or reverse out of `Rejected`, `Executed`, or `Cancelled`).

## Admin Execution and `relatedRequestId` Linking

When a request reaches `Approved` in `/admin`:

1. **For product-related requests (`StatusChange`, `CustodyUpdate`, `DiversionReport`, `EmergencyRecall` with non-empty `productId`):**
   - Admin clicks **Apply change ↓** inside the `AdminRequestsInbox` detail panel.
   - `/admin` scrolls to **Product Status Management**, auto-loads `req.productId`, and sets `relatedRequestId = req.id` for status/custody calls instead of `0`.
   - Admin clicks the appropriate status action (e.g., **Flag**, **Mark Recalled**, **Revoke**) or custody button (e.g., **Flag as Diverted**). The emitted `*StatusUpdated` event permanently logs `relatedRequestId`.
   - After confirmation, the purple banner offers **Mark request as Executed**, moving the request to `Executed`.

2. **For `ManufacturerApproval` requests:**
   - Admin inspects the creator's live `getRoles(req.creator)` status shown in the detail panel.
   - Admin clicks **Approve as Manufacturer** (`approveManufacturer(req.creator)`).
   - Once `Approved` and `isManufacturer == true`, Admin clicks **Mark request as Executed**.

> [!NOTE]
> `setRequestStatus` overwrites `req.decisionNoteURI` on every call. `AdminRequestsInbox.tsx` automatically preserves an existing approval note if Admin leaves the note field blank when clicking **Mark request as Executed**.

## Privacy Warning

All request payloads (`productId`, `metadataURI`, `decisionNoteURI`, `creator`, timestamps) are stored permanently on the public Avalanche Fuji blockchain and emitted in `RequestCreated` / `RequestStatusChanged` logs. **Never submit patient names, national IDs, phone numbers, medical histories, or personal contact details.**
