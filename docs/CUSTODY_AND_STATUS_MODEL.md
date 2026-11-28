# Custody Stages and Status Model

> **Purpose:** Explain the four independent status dimensions in `ProductRegistry.sol`, their plain-language meanings, how the Verify page computes summary badges and safety warnings, and the diversion-risk messaging shown to the public.

## Table of Contents

- [Four Independent Status Dimensions](#four-independent-status-dimensions)
- [How Dimensions Combine on the Verify Page](#how-dimensions-combine-on-the-verify-page)
- [Alert Banners and Public Diversion Messaging](#alert-banners-and-public-diversion-messaging)
- [Pharmacy Portal Safety Blocks](#pharmacy-portal-safety-blocks)

---

## Four Independent Status Dimensions

ProofTag Medicine intentionally keeps **Registry**, **Risk**, **Recall**, and **Custody** separate rather than collapsing records into a single "Genuine / Fake" label:

### 1. Registry Status (`RegistryStatus`)
| Value | Enum ID | Plain-Language Meaning |
|---|---|---|
| *(Not registered)* | — (`exists = false`) | No registration exists for this Product ID in `ProductRegistry`. |
| `Registered` | `0` | An approved Manufacturer wallet registered this Product ID on-chain, and the record has not been revoked. Does **not** verify physical pack authenticity. |
| `Revoked` | `1` | Admin revoked the digital registration (for example, compromised batch key or invalid filing). |

### 2. Risk / Review Status (`RiskStatus`)
| Value | Enum ID | Plain-Language Meaning |
|---|---|---|
| `None` | `0` | No active risk alert has been set. |
| `Flagged` | `1` | Admin flagged this record for review due to suspicious reports or anomalies. Pharmacists should hold before dispensing. |
| `Cleared` | `2` | A prior risk flag was reviewed and cleared by Admin. |

### 3. Recall / Safety Status (`RecallStatus`)
| Value | Enum ID | Plain-Language Meaning |
|---|---|---|
| `None` | `0` | No recall or investigation notice is active. |
| `Recalled` | `1` | Admin marked the batch/pack `Recalled`. Do not dispense or consume. |
| `UnderInvestigation` | `2` | Safety review is currently active (`"Under Investigation"` in UI badges). |

### 4. Custody Stage (`CustodyStatus`)
| Value | Enum ID | UI Label | Plain-Language Meaning |
|---|---|---|---|
| `Manufactured` | `0` | `Manufactured` | Initial state when registered; pack declared as produced. Only the registering Manufacturer (or Admin) can transition out. |
| `InWarehouse` | `1` | `In Warehouse` | Declared in manufacturer/distributor warehouse custody. Retail sale here signals potential diversion. |
| `InTransit` | `2` | `In Transit` | Declared in transit between authorized handlers. Retail sale here signals potential diversion. |
| `AtPharmacy` | `3` | `At Pharmacy` | Declared delivered to an authorized pharmacy. |
| `Dispensed` | `4` | `Dispensed` | Declared dispensed by an approved Pharmacy (`AtPharmacy` -> `Dispensed`). Re-appearance in retail channels may indicate label reuse or diversion. |
| `FlaggedDiverted` | `5` | `Flagged/Diverted` | Admin marked the product diverted outside authorized supply channels (Admin only to set or clear). |

## How Dimensions Combine on the Verify Page

On [`VerifyClient.tsx`](../frontend/components/VerifyClient.tsx), all four dimensions are displayed in a four-row status table so users see the complete state simultaneously.

For the top-right summary pill (`getOverallStatusBadge()` in [`frontend/lib/registry.ts`](../frontend/lib/registry.ts)), precedence evaluates in strict severity order:

1. `Not found` (grey) — when `!exists`
2. `Recalled` (red) — when `recallStatus === Recalled`
3. `Revoked` (red) — when `registryStatus === Revoked`
4. `Flagged/Diverted` (red) — when `custodyStatus === FlaggedDiverted`
5. `Under Investigation` (amber) — when `recallStatus === UnderInvestigation`
6. `Flagged` (amber) — when `riskStatus === Flagged`
7. `Registered` (green) — when active and free of risk/recall/diversion alerts (note: `Cleared` falls through to `Registered` for the summary pill while the Risk row itself shows `Cleared`)

## Alert Banners and Public Diversion Messaging

When a product is found on `/`:

- **Severe red banner (`isSevereWarning`):** Shown when `recallStatus === Recalled` (`"WARNING: PRODUCT RECALLED"`) or `registryStatus === Revoked` (`"WARNING: REGISTRATION REVOKED"`).
- **Diversion red banner:** Shown independently whenever `custodyStatus === FlaggedDiverted` (`"WARNING: FLAGGED / DIVERTED SUPPLY STAGE"`), ensuring diversion remains visible even if another severe warning is present.
- **Caution amber banner (`isCautionWarning`):** Shown when not severe and either `riskStatus === Flagged` (`"CAUTION: PRODUCT FLAGGED FOR REVIEW"`) or `recallStatus === UnderInvestigation` (`"CAUTION: UNDER INVESTIGATION"`).
- **Declared supply stage notice (always displayed under the status table):**

> Current declared supply stage: **`<stage>`**. This is the stage last declared by an authorized party. If this product is being offered for sale while still marked In Warehouse or In Transit, treat it as a potential diversion risk.

*(Styled amber when `<stage>` is `In Warehouse` or `In Transit`, red when `Flagged/Diverted`, and neutral slate otherwise.)*

- **Always-visible Verification Scope Disclaimer:**

> Registered means a valid on-chain record exists. It does not by itself prove the physical medicine is authentic or safe.

## Pharmacy Portal Safety Blocks

Inside `CustodyWorkspace.tsx` (`mode="pharmacy"`), looking up a product at `AtPharmacy` disables **Mark Dispensed** and displays an alert if:

- `Recalled`, `FlaggedDiverted`, or `Revoked` -> Red alert: **`DO NOT DISPENSE — Product marked ...`**
- Risk `Flagged` -> Amber alert: **`CAUTION — Product is Flagged for Review`**

*(Note: At the smart-contract level, `ProductRegistry.sol` does not prevent custody calls on `Flagged`/`Recalled`/`Revoked` products; this guard is enforced in the Pharmacy portal UI.)*
