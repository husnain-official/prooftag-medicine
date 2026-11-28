# ProofTag Medicine — Next Phase Specification

**Document Type:** Feature Expansion & Architecture Plan  
**Target:** Post-MVP / Continued Development  
**Philosophy:** Maximize transparency, auditability, and role-based accountability while remaining practical for pharmaceutical supply-chain use.

---

## 1. Vision for the Next Phase

The current MVP successfully delivers:

- Manufacturer registration of medicine packs
- Public verification with clear status dimensions
- Admin-controlled status updates
- Honest messaging about limitations

The next phase upgrades ProofTag from a **static registry** into a **living, multi-stakeholder supply-chain transparency system** with:

1. Multiple roles with different permissions
2. Custody / Supply Stage tracking
3. Structured Requests system (escalation & communication)
4. Full public Product History / Audit Trail
5. Role-aware frontend experience

---

## 2. New Roles & Permission Model

### 2.1 Role Definitions

| Role | Description | How Assigned |
|------|-------------|--------------|
| **Admin** | Contract owner / system administrator | Deployer (or transferred later via multi-sig) |
| **Manufacturer** | Approved company that can register products | Approved by Admin |
| **Distributor** | Authorized logistics / wholesale entity | Approved by Admin |
| **Pharmacy** | Authorized retail / dispensing point | Approved by Admin |
| **General Public** | Anyone (no wallet required for reading) | Default |

### 2.2 Permission Matrix

| Action | Admin | Manufacturer | Distributor | Pharmacy | Public |
|--------|-------|--------------|-------------|----------|--------|
| Register new Product | ✅ | ✅ | ❌ | ❌ | ❌ |
| Update own product metadata (limited) | ✅ | ✅ | ❌ | ❌ | ❌ |
| Update Custody Stage | ✅ (any) | Limited | Limited | Limited | ❌ |
| Update Risk / Recall / Registry Status | ✅ | ❌ | ❌ | ❌ | ❌ |
| Create Request | ✅ | ✅ | ✅ | ✅ | ✅ (limited types) |
| Approve / Reject / Execute Request | ✅ | ❌ | ❌ | ❌ | ❌ |
| Approve / Remove any role | ✅ | ❌ | ❌ | ❌ | ❌ |
| View Product + Full History | ✅ | ✅ | ✅ | ✅ | ✅ |
| View Open Requests | ✅ | Own only | Own only | Own only | Own only |

### 2.3 Custody Stage Transition Rules (Recommended)

| From Stage | Allowed Next Stages | Who Can Move |
|------------|---------------------|--------------|
| Manufactured | InWarehouse, InTransit | Manufacturer, Admin |
| InWarehouse | InTransit, AtPharmacy | Distributor, Admin |
| InTransit | AtPharmacy, InWarehouse | Distributor, Admin |
| AtPharmacy | Dispensed | Pharmacy, Admin |
| Any | FlaggedDiverted | Admin |
| FlaggedDiverted | Any (recovery) | Admin only |

---

## 3. Custody / Supply Stage Dimension

### 3.1 New Enum

```solidity
enum CustodyStatus {
    Manufactured,      // 0
    InWarehouse,       // 1
    InTransit,         // 2
    AtPharmacy,        // 3
    Dispensed,         // 4
    FlaggedDiverted    // 5
}
```

### 3.2 Contract Changes Required

- Add `CustodyStatus custodyStatus` to the `Product` struct
- Add `updateCustodyStatus(string productId, CustodyStatus newStatus)` with proper access control
- Emit `CustodyStatusUpdated` event
- Optionally set initial stage to `Manufactured` on registration

### 3.3 Public Messaging

On the Verify page, show:

> **Current Declared Supply Stage:** In Warehouse  
> This is the stage last declared by an authorized party. If this product is being offered for sale while still marked as “In Warehouse” or “In Transit”, treat it as a potential diversion risk.

---

## 4. Requests / Communication System

### 4.1 Purpose

Provide a structured, auditable way for lower roles and the public to escalate issues to the Admin instead of relying on informal channels.

### 4.2 Request Types

| Type | Who Can Create | Description |
|----------------------|-----------|
| `StatusChange` | Manufacturer, Distributor, Pharmacy | Request to change Risk / Recall / Registry status |
| `CustodyUpdate` | Manufacturer, Distributor, Pharmacy | Request to advance or correct supply stage |
| `DiversionReport` | Any role + Public | Report product appearing in wrong channel |
| `GeneralComplaint` | Any role + Public | Quality, safety, or other issues |
| `ManufacturerApproval` | Public / existing Manufacturer | Request to become an approved manufacturer |
| `EmergencyRecall` | Manufacturer, Admin | High-priority safety request |

### 4.3 Request Lifecycle

```
Open → UnderReview → Approved → Executed
                 ↘ Rejected
                 ↘ Cancelled (by creator)
```

### 4.4 On-Chain Data (Minimal)

```solidity
struct Request {
    uint256 id;
    address creator;
    RequestType requestType;
    string productId;               // empty if not applicable
    string metadataURI;             // IPFS or HTTPS JSON with details + evidence
    RequestStatus status;
    address reviewer;
    uint256 createdAt;
    uint256 updatedAt;
    string decisionNoteURI;         // optional
}
```

**Important principle:**  
A Request is only a *proposal*. Only Admin (or future multi-sig) can actually change product status or custody stage.

### 4.5 Off-Chain Metadata (JSON example)

```json
{
  "version": "1",
  "title": "Suspected diversion - Batch appearing in open market",
  "description": "Multiple packs from this batch are being sold in unauthorized shops in Lahore.",
  "evidence": ["ipfs://...", "https://..."],
  "locationHint": "Lahore, Pakistan",
  "contact": "optional"
}
```

---

## 5. Full Product History / Audit Trail

### 5.1 Decision: Use The Graph (Subgraph)

Since high implementation effort is acceptable, we will use a **subgraph** for robust, queryable history.

**Benefits:**
- Fast and flexible querying
- Easy to show clean timelines
- Can index all events (ProductRegistered, status changes, custody changes, requests, role changes)
- Scales well

### 5.2 What the History View Must Show

For any Product ID the public can see a chronological timeline containing:

- Registration event
- Every Registry / Risk / Recall / Custody status change
- Who performed the change (address + role if known)
- Transaction hash + link to Explorer
- Related Request IDs (if the change was triggered via a request)

Example entry:

```
28 Nov 2026 – 11:42 UTC
Risk Status changed: None → Flagged
Performed by: Admin (0x1234...abcd)
Transaction: 0xabc...def
Related Request: #1042 (DiversionReport)
```

### 5.3 Frontend Treatment

- On the public Verify page, add a “Full History” / “Audit Trail” section
- Default state: collapsed or behind a button
- Show newest events first
- Make it mobile-friendly

---

## 6. Role-Aware Frontend Architecture

### 6.1 Core Principle

One application, different experiences based on the connected wallet’s role.

### 6.2 Recommended Structure

```
/                     → Public Verify page (no wallet needed)
/history/[id]         → Dedicated full history view (optional)
/dashboard            → Role-aware home (redirects according to role)
/manufacturer         → Manufacturer tools
/distributor          → Distributor tools
/pharmacy             → Pharmacy tools
/admin                → Admin panel (requests + status + role management)
/requests             → Create / view own requests (all logged-in roles)
/requests/[id]        → Request detail
```

### 6.3 Role Detection Flow

1. User connects wallet
2. Frontend queries:
   - Is this the Admin?
   - Is this an approved Manufacturer?
   - Is this an approved Distributor?
   - Is this an approved Pharmacy?
3. Dashboard and navigation adapt accordingly
4. Unauthorized users see a clear message and limited actions

### 6.4 Login / Entry Experience

- Public users can always verify products without connecting
- “Connect Wallet” button appears prominently when the user tries to perform a restricted action
- After connection, show a simple role badge in the header (“Manufacturer”, “Admin”, etc.)

---

## 7. Implementation Roadmap (Recommended Order)

### Phase 1 — Foundation
1. Add `CustodyStatus` to the contract + events
2. Update Admin page to manage Custody Status
3. Show Custody Status on public Verify page
4. Write comprehensive tests

### Phase 2 — Roles
1. Add Distributor and Pharmacy approval mappings
2. Create role management UI in Admin
3. Implement role detection in the frontend
4. Build basic role-specific dashboards (even if simple)

### Phase 3 — Requests System
1. Implement Request struct + create / update functions
2. Build “Submit Request” flow
3. Build Admin Requests inbox (list + detail + action)
4. Link executed requests to the actual status/custody changes

### Phase 4 — Subgraph & Full History
1. Define subgraph schema (Product, StatusChange, CustodyChange, Request, RoleChange entities)
2. Deploy subgraph (hosted service or decentralized network)
3. Build public “Full History” timeline component
4. Integrate into Verify page

### Phase 5 — Polish & Hardening
1. Better permissions and edge-case handling
2. Multi-sig or timelock for critical Admin actions (optional)
3. Improved metadata standards
4. Documentation & demo scripts

---

## 8. Technical Recommendations

### Smart Contract
- Keep using role-based modifiers
- Prefer events over on-chain arrays for history
- Emit rich events (include old and new values when possible)
- Consider a `ProductUpdated` summary event for easier indexing

### Frontend
- Continue with Next.js App Router
- Use TypeScript strictly
- Create a shared `useRole()` hook
- Keep the public Verify page completely wallet-free

### Indexing
- Official recommendation: **The Graph**
- Alternative (if needed): custom indexer with Ponder, Subsquid, or a simple Node.js worker + PostgreSQL

### Metadata
- Standardize on a versioned JSON schema
- Prefer IPFS for longer-term evidence storage
- For speed during development, HTTPS JSON is acceptable

---

## 9. Honest Product Positioning (Updated)

ProofTag Medicine is **not** a fully trustless system. It is a **transparency and accountability layer** for the pharmaceutical supply chain.

- Final authority still rests with the Admin (or future multi-sig / DAO)
- All actions (registrations, status changes, custody updates, request decisions) are permanent and publicly auditable
- The combination of role separation, custody tracking, structured requests, and full history makes manipulation visible and attributable

This is a realistic and defensible position for a regulated domain like medicines.

---

## 10. Success Metrics for This Phase

- A product can be tracked through multiple custody stages
- A Pharmacy or Distributor can raise a DiversionReport
- Admin can process requests and the action appears in the public history
- Any member of the public can see the complete timeline of a product
- Role-based UI prevents unauthorized actions cleanly

---

## 11. Next Immediate Actions

1. Decide final custody stage names and transition rules
2. Decide exact request types for the first version of the Requests system
3. Begin with **Phase 1** (Custody Status) as it delivers visible value quickly
4. Set up The Graph project early (schema design can start in parallel)

---

**Document Status:** Ready for implementation planning  
**Last Updated:** Next Phase Specification

This document should be treated as the single source of truth for the next development cycle.
