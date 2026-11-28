# Roles and Permissions

> **Purpose:** Document the complete permission matrix across smart-contract roles, explain how roles are granted and revoked, detail `useRole()` precedence and `RoleGate` behavior, and describe each role's portal.

## Table of Contents

- [Complete Permission Matrix](#complete-permission-matrix)
- [Role Definitions and Portals](#role-definitions-and-portals)
- [Granting and Revoking Roles](#granting-and-revoking-roles)
- [Frontend Role Detection (`useRole`) and `RoleGate`](#frontend-role-detection-userole-and-rolegate)

---

## Complete Permission Matrix

Every cell reflects [`contracts/ProductRegistry.sol`](../contracts/ProductRegistry.sol) directly. Role flags (`Admin`, `Manufacturer`, `Distributor`, `Pharmacy`) are evaluated independently in the contract; one wallet can hold multiple flags if approved by Admin.

| Contract Action / Function | Admin | Manufacturer | Distributor | Pharmacy | Public (Any Address) |
|---|---|---|---|---|---|
| `approveManufacturer` / `removeManufacturer` | ✅ | ❌ | ❌ | ❌ | ❌ |
| `approveDistributor` / `removeDistributor` | ✅ | ❌ | ❌ | ❌ | ❌ |
| `approvePharmacy` / `removePharmacy` | ✅ | ❌ | ❌ | ❌ | ❌ |
| `registerProduct(productId, metadataURI)` | ❌ *(only if Admin approves self via `approveManufacturer`)* | ✅ | ❌ | ❌ | ❌ |
| `updateRegistryStatus(productId, newStatus, reqId)` | ✅ | ❌ | ❌ | ❌ | ❌ |
| `updateRiskStatus(productId, newStatus, reqId)` | ✅ | ❌ | ❌ | ❌ | ❌ |
| `updateRecallStatus(productId, newStatus, reqId)` | ✅ | ❌ | ❌ | ❌ | ❌ |
| `updateCustodyStatus`: `Manufactured` -> `InWarehouse` / `InTransit` | ✅ (any) | ✅ *(only if `msg.sender == product.manufacturer`)* | ❌ | ❌ | ❌ |
| `updateCustodyStatus`: `InWarehouse` <-> `InTransit`, -> `AtPharmacy` | ✅ (any) | ❌ | ✅ | ❌ | ❌ |
| `updateCustodyStatus`: `AtPharmacy` -> `Dispensed` | ✅ (any) | ❌ | ❌ | ✅ | ❌ |
| `updateCustodyStatus`: set or leave `FlaggedDiverted`, or move out of `Dispensed` | ✅ | ❌ | ❌ | ❌ | ❌ |
| `createRequest`: `DiversionReport`, `GeneralComplaint`, `ManufacturerApproval` | ✅ | ✅ | ✅ | ✅ | ✅ |
| `createRequest`: `StatusChange`, `CustodyUpdate` | ✅ | ✅ | ✅ | ✅ | ❌ |
| `createRequest`: `EmergencyRecall` | ✅ | ✅ | ❌ | ❌ | ❌ |
| `setRequestStatus(requestId, newStatus, decisionNoteURI)` | ✅ | ❌ | ❌ | ❌ | ❌ |
| `cancelRequest(requestId)` *(while `Open`)* | ✅ *(if creator)* | ✅ *(if creator)* | ✅ *(if creator)* | ✅ *(if creator)* | ✅ *(if creator)* |
| `getProduct`, `getRoles`, `isApproved*`, `getRequest`, `getRequestCount`, `getRequestsByCreator` | ✅ | ✅ | ✅ | ✅ | ✅ *(no wallet needed via RPC)* |

## Role Definitions and Portals

### Admin
- **How assigned:** Set permanently to `msg.sender` in `ProductRegistry.constructor()`. There is no transfer function in the current contract.
- **What they can do:** Approve/remove Manufacturers, Distributors, and Pharmacies; update Registry, Risk, and Recall statuses; move custody between any two stages (including `FlaggedDiverted`); review, approve, reject, and execute requests.
- **What they cannot do:** Register products by default (`onlyManufacturer` requires `_approvedManufacturers[msg.sender]`), cancel another creator's request, or change a request once `Rejected`, `Executed`, or `Cancelled`.
- **Frontend portal:** [`/admin`](../frontend/app/admin/page.tsx) (plus Header Open-request counter badge). Note that `/admin` renders read-only views (Requests Inbox, recent `RoleUpdated` events) and displays an **"Admin only — connected wallet is not authorized"** alert while disabling all control fieldsets when an unauthorized wallet or no wallet is connected.

### Manufacturer
- **How assigned:** Admin calls `approveManufacturer(address)` via `/admin` or `scripts/approve-roles.js` / `scripts/approve-manufacturer.js`.
- **What they can do:** Register new unique `productId` records, advance custody of their own registered products from `Manufactured` to `InWarehouse` or `InTransit`, and create any request type (including `EmergencyRecall`).
- **What they cannot do:** Modify product metadata after registration, register duplicate IDs, advance another manufacturer's `Manufactured` pack (`NotProductManufacturer`), move products past `InWarehouse`/`InTransit`, update Risk/Recall/Registry statuses, or act as Distributor/Pharmacy unless separately granted those roles.
- **Frontend portal:** [`/manufacturer`](../frontend/app/manufacturer/page.tsx). Checks `isApprovedManufacturer(address)` directly; if unapproved, disables the registration and custody fieldsets and renders a **"Not authorized — wallet is not an approved manufacturer"** banner.

### Distributor
- **How assigned:** Admin calls `approveDistributor(address)` via `/admin` or `scripts/approve-roles.js`.
- **What they can do:** Move `InWarehouse` -> `InTransit` or `AtPharmacy`, move `InTransit` -> `AtPharmacy` or `InWarehouse`, and create `StatusChange`, `CustodyUpdate`, `DiversionReport`, `GeneralComplaint`, or `ManufacturerApproval` requests.
- **What they cannot do:** Register products, move products out of `Manufactured`, mark `Dispensed`, set `FlaggedDiverted`, or create `EmergencyRecall` requests.
- **Frontend portal:** [`/distributor`](../frontend/app/distributor/page.tsx), protected by `<RoleGate requiredRole="Distributor">`.

### Pharmacy
- **How assigned:** Admin calls `approvePharmacy(address)` via `/admin` or `scripts/approve-roles.js`.
- **What they can do:** Move `AtPharmacy` -> `Dispensed`, and create `StatusChange`, `CustodyUpdate`, `DiversionReport`, `GeneralComplaint`, or `ManufacturerApproval` requests.
- **What they cannot do:** Register products, move `Manufactured`/`InWarehouse`/`InTransit` packs, set `FlaggedDiverted`, or create `EmergencyRecall` requests. Also in the `/pharmacy` UI (`CustodyWorkspace`), the **Mark Dispensed** button is disabled whenever the product is Risk `Flagged`, `Recalled`, `Revoked`, or `FlaggedDiverted`.
- **Frontend portal:** [`/pharmacy`](../frontend/app/pharmacy/page.tsx), protected by `<RoleGate requiredRole="Pharmacy">`.

### Public
- **How assigned:** Default state for all non-approved addresses (`Public` in `useRole()`, labeled `"No role"` in UI badges).
- **What they can do:** Read any product (`/`), view any request detail (`/requests/[id]`), connect a wallet to list their own submitted requests (`/requests`), cancel their own `Open` requests, and submit `DiversionReport`, `GeneralComplaint`, or `ManufacturerApproval` requests (`/requests/new`).
- **What they cannot do:** Call `registerProduct`, update any product status or custody stage, submit `StatusChange` / `CustodyUpdate` / `EmergencyRecall`, or change request review statuses.
- **Frontend portal:** [`/`](../frontend/app/page.tsx) (no wallet required), [`/requests`](../frontend/app/requests/page.tsx), [`/requests/new`](../frontend/app/requests/new/page.tsx), [`/requests/[id]`](../frontend/app/requests/%5Bid%5D/page.tsx), and [`/dashboard`](../frontend/app/dashboard/page.tsx) (which displays a `"No role"` card with a direct link to `/`).

## Granting and Revoking Roles

1. **Via Admin UI (`/admin` -> Role Management):**
   - Paste an EVM address (`0x...`) and click **Check Roles** to inspect `(isAdmin, isManufacturer, isDistributor, isPharmacy)` via `getRoles`.
   - Click **Approve** or **Remove** under `Manufacturer`, `Distributor`, or `Pharmacy`. Each action sends the corresponding contract transaction, shows signing/mining/confirmed feedback with a Fuji Explorer link, refreshes `checkedRoles`, and updates **Recent Role Changes** (`RoleUpdated` events).
2. **Via `ManufacturerApproval` Request Execution (`/admin` Inbox):**
   - When reviewing a `ManufacturerApproval` request, the Inbox checks the creator's roles and displays an **Approve as Manufacturer** button calling `approveManufacturer(req.creator)`.
3. **Via CLI Script (`scripts/approve-roles.js`):**
   - Reads `MANUFACTURER_ADDRESS`, `DISTRIBUTOR_ADDRESS`, and `PHARMACY_ADDRESS` from `.env`, checks `getRoles(address)`, skips already-approved addresses, submits the approval transactions using the Admin signer (`PRIVATE_KEY`), and verifies `getRoles` afterwards.

## Frontend Role Detection (`useRole`) and `RoleGate`

### `useRole` Hook (`frontend/lib/useRole.ts`)
- On mount, checks `window.ethereum`, reads `getAuthorizedAccount()` and `getCurrentChainId()`, and calls `fetchWalletRoles(address)` (`contract.getRoles(address)`).
- Subscribes to `accountsChanged` and `chainChanged` on `window.ethereum` so switching accounts or networks in MetaMask triggers a re-check automatically (using a `requestSeqRef` counter to discard stale async responses).
- Exposes `{ address, role, isAdmin, isManufacturer, isDistributor, isPharmacy, loading, walletInstalled, chainId, isWrongNetwork, connecting, switching, error, connect, switchToFuji, refresh }`.
- **Display precedence (`resolvePrimaryRole`)**: `Admin` > `Manufacturer` > `Distributor` > `Pharmacy` > `Public`.
- **Header navigation (`frontend/components/Header.tsx`)**: Always shows `Verify` (`/`) and `Dashboard` (`/dashboard`); shows `Requests` (`/requests`) whenever a wallet `address` is connected; shows `Manufacturer`, `Distributor`, `Pharmacy`, and `Admin` links whenever their respective `is*` flag is `true` (so a wallet with multiple roles sees all matching portals, plus a single primary role badge).

### What Users See on a Wrong-Role or Unconnected Page

| Page Pattern | Loading | No Wallet Connected | Wrong Network (`!= 43113`) | Connected Wallet Lacks Required Role |
|---|---|---|---|---|
| **`<RoleGate>` (`/distributor`, `/pharmacy`)** | Shows `"Checking wallet permissions on Avalanche Fuji..."` | Shows `"<Role> Access Required"` card + **Connect Wallet** + link to `/` | Shows `"Switch Network to Continue"` + `WalletGuardBanner` (**Switch to Fuji**) | Renders red alert card: `"Not authorized — Required role: <Role>. Connected wallet (...) currently has <role \| No role>."` with links to `/dashboard` and `/` |
| **`/dashboard`** | Shows `"Detecting connected wallet..."` | Shows **Connect Wallet** prompt + link to `/` | Shows `WalletGuardBanner` (**Switch to Fuji**) | For `Public`: shows `"No role"` card stating no wallet is needed to verify and linking to `/`. For any approved role: automatically `router.replace()` redirects to `/admin`, `/manufacturer`, `/distributor`, or `/pharmacy` |
| **`/manufacturer`** | Shows `"Checking approval..."` pill | Header banner asks to connect; registration & custody fieldsets disabled | `WalletGuardBanner` displayed; fieldsets disabled | Shows red `"Not authorized — wallet is not an approved manufacturer"` alert linking to `/admin`; registration & custody fieldsets disabled |
| **`/admin`** | Shows `"Loading from Fuji..."` for `Contract Admin` | Shows red `"Admin only — connected wallet is not authorized"` alert; Inbox still renders read-only while all action fieldsets are disabled | `WalletGuardBanner` displayed; action fieldsets disabled | Shows red `"Admin only — connected wallet is not authorized"` alert showing connected vs. contract Admin address; Inbox and Lookup remain visible/disabled for writes |
