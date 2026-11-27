**ProofTag Medicine**

Pharmaceutical Product Identity & Verification Registry

*Avalanche Team1 Pakistan Basecamp Hackathon • 7–9 Hour Sprint*

**PROJECT HANDOVER + VIBE-CODING PLAYBOOK**

**1. Executive Summary**

ProofTag Medicine is a focused pharmaceutical product-identity and
verification platform built on Avalanche C-Chain (Fuji testnet). An
authorized manufacturer or importer registers individual medicine packs
/ batches in a smart contract and attaches a unique QR code. A
pharmacist, doctor, or patient scans the code to look up the on-chain
registration, manufacturer, registration status, and any recall / flag
information.

The system does not claim that a scan proves a physical medicine is
genuine. A QR code can be copied. Blockchain only verifies the digital
record. ProofTag Medicine therefore provides a tamper-evident shared
registry + clear status signals, and explicitly communicates what has
and has not been verified.

**One-line pitch:**

“ProofTag Medicine is a shared on-chain identity layer for medicines
that helps fight counterfeits and gives pharmacists and patients a
simple way to check a product’s registration and reported status on
Avalanche.”

**2. The Problem We Are Solving (Pakistan Context)**

> • Counterfeit and substandard medicines remain a serious public-health
> risk in Pakistan and the region.
>
> • Patients and even pharmacists often have no quick, independent way
> to check whether a pack was registered by a legitimate manufacturer or
> importer.
>
> • Recall and diversion information is fragmented across paper notices,
> WhatsApp groups, and individual company systems.
>
> • A simple QR that points to a manufacturer website can be easily
> cloned or replaced.
>
> • A common, independently auditable registry used by multiple
> manufacturers creates more trust than isolated private databases.

**3. Agreed Scope for 7–9 Hour Sprint**

**Core Concept**

Each medicine pack (or batch + serial) receives a unique product ID. An
authorized manufacturer/importer records that ID and core details on
Avalanche Fuji. The QR code opens the ProofTag verification page, which
reads the smart contract and shows the current status.

**Must-Have Features (Ship These)**

|              |                            |                                                                          |
|--------------|----------------------------|--------------------------------------------------------------------------|
| **Priority** | **Feature**                | **What it does**                                                         |
| Must         | Manufacturer authorization | Only an approved wallet can register products                            |
| Must         | Product registration       | Register unique product ID, manufacturer, metadata URI, timestamp        |
| Must         | QR generation              | Generate QR containing the verification URL / ID                         |
| Must         | Public verification        | Scan or enter ID → read contract → show status + honest disclaimer       |
| Must         | Duplicate rejection        | Contract reverts on second registration of same ID                       |
| Should       | Status management          | Admin can flag, mark recalled, or revoke                                 |
| Stretch      | Simple consumer report     | Anyone can submit a ‘suspicious pack’ report (stored as event / pending) |

Explicitly deferred: full ownership transfer, complex scan analytics,
NFC/hardware, payments, marketplace.

**4. Main User Journeys**

**A. Manufacturer / Importer registers a medicine**

> 1\. Admin approves the manufacturer wallet.
>
> 2\. Manufacturer enters product ID (or batch+serial), drug name,
> strength, batch, expiry, optional image/metadata URI.
>
> 3\. Frontend sends transaction to ProductRegistry on Fuji.
>
> 4\. Contract checks authorization + uniqueness → emits event.
>
> 5\. QR code is generated pointing to the public verification page.

**B. Pharmacist / Patient verifies a pack**

> 6\. Scan QR or paste product ID.
>
> 7\. Page calls the read-only contract function.
>
> 8\. Shows: Registered / Not found / Flagged / Recalled +
> manufacturer + timestamp.
>
> 9\. Clear disclaimer: “Registered means a valid on-chain record
> exists. It does not by itself prove the physical medicine is authentic
> or safe.”

**C. Admin status update (demo)**

> 10\. Admin connects wallet and changes status of a product to Flagged
> or Recalled.
>
> 11\. Subsequent scans show the warning prominently.

**5. Product Status Model**

Keep concepts separate. Do not collapse everything into one ‘Genuine /
Fake’ label.

|                 |                                       |                                                |
|-----------------|---------------------------------------|------------------------------------------------|
| **Dimension**   | **Suggested values**                  | **Meaning**                                    |
| Registry        | Not found / Registered / Revoked      | Does a valid record exist and is it active?    |
| Risk / Review   | None / Flagged / Cleared              | Has suspicious activity or report been raised? |
| Recall / Safety | None / Recalled / Under investigation | Official or admin safety status                |

**6. Technical Architecture (Keep It Simple)**

|                |                                  |                                             |
|----------------|----------------------------------|---------------------------------------------|
| **Layer**      | **Technology**                   | **Responsibility**                          |
| Blockchain     | Avalanche Fuji C-Chain           | Public registry + events                    |
| Smart Contract | Solidity 0.8.x + Hardhat         | Roles, registration, status, events         |
| Frontend       | Next.js + Tailwind + ethers.js   | Manufacturer dashboard + public verify page |
| Wallet         | MetaMask / Core                  | Sign transactions                           |
| QR             | qrcode.react + html5-qrcode      | Generate + scan                             |
| Metadata       | Simple JSON (public URL or IPFS) | Optional drug image & details               |
| Hosting        | Vercel                           | Frontend deployment                         |

**Network details:**

> • Network: Avalanche Fuji C-Chain
>
> • Chain ID: 43113
>
> • RPC: https://api.avax-test.network/ext/bc/C/rpc
>
> • Faucet: https://faucet.avax.network/
>
> • Explorer: https://explorer-test.avax.network/c-chain

**7. Smart Contract Design Notes (Minimal)**

ProductRegistry should support:

> • Admin-controlled manufacturer approval / removal
>
> • registerProduct(productId, metadataURI) – only approved
> manufacturer, unique ID
>
> • getProduct(productId) – public view
>
> • updateStatus(productId, newStatus) – only admin or authorized role
>
> • Events for everything important

Suggested on-chain fields: productId (bytes32 or string), manufacturer,
metadataURI, registeredAt, status (enum). Keep reports and ownership out
of the critical path for the sprint.

**8. On-chain vs Off-chain**

|                                 |                                        |
|---------------------------------|----------------------------------------|
| **On-chain (minimal)**          | **Off-chain / metadata**               |
| Product ID / hash               | Drug images, long descriptions         |
| Manufacturer wallet             | Business onboarding documents          |
| Registration timestamp + status | Evidence files, support tickets        |
| Events / history                | Personal patient data (never on-chain) |

**9. Fully Vibe-Coded / AI-Assisted Workflow**

No code will be written by hand. The entire project will be produced
through AI coding agents (Grok Build Mode / agentic workflow + Google
Antigravity credits where available). Follow this disciplined process so
the agents stay on track and produce a working demo.

**9.1 Tools We Will Use**

> • Grok Build Mode / agentic coding (primary) – free plan is sufficient
> for most of the work.
>
> • Google Antigravity credits (if available at the venue) for heavier
> generation or parallel tasks.
>
> • Hardhat + Next.js starter templates generated by the agent.
>
> • Avalanche Fuji faucet + Explorer for verification.

**9.2 Recommended Agent Workflow (Do This in Order)**

> 1\. Create a single GitHub / local repo folder named
> prooftag-medicine.
>
> 2\. Feed the agent this entire handover document as the system /
> project context.
>
> 3\. Ask the agent to generate the Hardhat project + minimal
> ProductRegistry.sol first. Demand: roles, unique registration, status
> enum, events, basic tests.
>
> 4\. Have the agent deploy the contract to Fuji and output the
> address + ABI. Save these in a constants file.
>
> 5\. Next, ask for the Next.js frontend scaffold (App Router +
> Tailwind + ethers v6).
>
> 6\. Generate the Manufacturer Dashboard page (connect wallet, register
> product, generate QR).
>
> 7\. Generate the Public Verification page (scan / paste ID, read
> contract, clear status UI + disclaimer).
>
> 8\. Generate a simple Admin status-update component.
>
> 9\. Seed 4–5 demo products (normal, flagged, recalled, unknown).
>
> 10\. Ask the agent to produce a short README + demo script.
>
> 11\. Only after the core flow works end-to-end, consider the stretch
> consumer-report event.

**9.3 Prompting Rules for the Agents**

> • Always paste the relevant section of this document into the prompt.
>
> • Demand ‘working code only – no placeholders, no TODOs that block the
> demo’.
>
> • After every major generation, ask the agent to ‘list every file
> changed and the exact next command I should run’.
>
> • If something breaks, paste the full error + the relevant file
> content back to the agent. Do not try to fix it manually.
>
> • Keep the smart contract under ~150–200 lines. Complexity kills the
> sprint.
>
> • Prefer public view functions and events over complex on-chain logic.
>
> • For UI: clean, mobile-friendly, high-contrast status badges (green =
> Registered, amber = Flagged, red = Recalled / Revoked).

**9.4 Suggested Folder Structure the Agent Should Produce**

prooftag-medicine/

├── contracts/ (Hardhat)

│ ├── ProductRegistry.sol

│ └── ...

├── frontend/ (Next.js)

│ ├── app/

│ │ ├── page.tsx (landing / verify)

│ │ ├── manufacturer/page.tsx

│ │ └── admin/page.tsx

│ ├── components/

│ ├── lib/contract.ts (ABI + address)

│ └── ...

├── scripts/

└── README.md

**10. Realistic 7–9 Hour Timeline**

|                |                                                                                  |
|----------------|----------------------------------------------------------------------------------|
| **Time Block** | **Focus**                                                                        |
| 0:00 – 1:00    | Repo + Hardhat setup + contract generation + Fuji deployment. Get address & ABI. |
| 1:00 – 3:00    | Next.js scaffold + Manufacturer registration + QR generation page.               |
| 3:00 – 5:00    | Public verification page (scan + manual ID) + status display + disclaimer.       |
| 5:00 – 6:30    | Admin status update + seed demo data + polish UI + error states.                 |
| 6:30 – 7:30    | End-to-end testing of all demo paths. Fix any agent-generated bugs via agent.    |
| 7:30 – 8:30    | README, demo script, pitch one-pager, Explorer links, final polish.              |
| Last 30–60 min | Rehearse the exact demo sequence. Freeze features. Sleep or rest.                |

**11. Suggested Demo Sequence (Keep It Tight)**

> 1\. Connect approved manufacturer wallet.
>
> 2\. Register a sample medicine (e.g., Amoxicillin 500mg, Batch XYZ,
> expiry date).
>
> 3\. Show the Fuji transaction on Explorer.
>
> 4\. Generate QR → scan it on the public page → show Registered
> status + disclaimer.
>
> 5\. Attempt to register the same ID again → show contract rejection.
>
> 6\. As admin, flag or mark the product Recalled.
>
> 7\. Scan again → show clear warning.
>
> 8\. Show an unknown ID → ‘Not found’.

Prepare four clear states: Registered (normal), Not found, Flagged,
Recalled.

**12. Explicit Non-Goals for This Sprint**

> • Do not build a marketplace, payments, or escrow.
>
> • Do not mint NFTs just to represent medicines.
>
> • Do not claim a QR scan proves the physical medicine is genuine or
> safe.
>
> • Do not store any patient personal data on-chain.
>
> • Do not implement complex geolocation or scan-analytics backends.
>
> • Do not over-engineer the contract. Simple roles + unique ID + status
> is enough.

**13. Final Product Positioning (Pitch Language)**

ProofTag Medicine is a pharmaceutical product identity and
status-verification layer on Avalanche. Its strongest story is: a
manufacturer registers a medicine pack, a pharmacist or patient scans
the QR, and an administrator can update the status with a transparent
on-chain transaction.

Central technical truth to repeat: Blockchain makes the digital
registration shared and tamper-evident. The QR links to that record.
Physical anti-tamper features or regulatory inspection are still
required to make the link to the actual medicine pack hard to forge.

We are solving a real public-health transparency problem in the Pakistan
context while staying strictly honest about what blockchain can and
cannot do.

**14. Useful Links**

> • Avalanche Builder Docs: https://build.avax.network/docs
>
> • Fuji Faucet: https://faucet.avax.network/
>
> • Fuji Explorer: https://explorer-test.avax.network/c-chain
>
> • Hackathon page:
> https://hub.team1.network/events/team1-pakistan-basecamp-hackathon-y6tx

*— End of Handover Document —*

Feed this entire document to your coding agent as the single source of
truth.

---

**Source document header (repeated):** ProofTag Medicine  |  Avalanche Team1 Pakistan Basecamp Hackathon

**Source document footer (repeated):** Page [page number]  |  Fully AI-assisted / Vibe-coded workflow
