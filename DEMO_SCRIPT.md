# ProofTag Medicine — Demo Script

**Duration:** ~4 minutes  
**Wallets needed:** Admin, Manufacturer, Distributor, Pharmacy (4 MetaMask accounts on Fuji)  
**Pre-requisites:** Demo products seeded (`npx hardhat run scripts/seed-demo.js --network fuji`), frontend running (`cd frontend && npm run dev`)

---

## 0. Setup (before you start the demo)

- Open the app at `http://localhost:3000` (or the Vercel live URL)
- Have MetaMask installed with 4 accounts: Admin, Manufacturer, Distributor, Pharmacy — all on Avalanche Fuji
- Keep the Admin account selected initially
- Have a second browser tab ready for quick wallet switching

---

## 1. The Public Verify Page — Normal Product (0:00–0:40)

**Wallet:** None needed (disconnect or ignore MetaMask)

**Say:**
> "Let's start with what a pharmacist or patient sees. This is the public verification page — no wallet, no login, no app to install."

**Do:**
1. On the landing page `/`, type `DEMO-AMOX-500-001` in the search box, or click **Scan QR** and scan the QR code for this product
2. Wait for the result to load

**Say:**
> "This is Amoxicillin 500mg. You can see four status dimensions: Registry shows Registered — this product ID was submitted by an approved manufacturer. Risk is None, Recall is None, and Custody shows In Warehouse — the manufacturer declared it moved into their warehouse."

**Point out:**
- The green "Registered" badge
- The custody stage "In Warehouse"
- The disclaimer at the bottom: *"Registered means a wallet approved as a manufacturer submitted this product ID. It does not prove the physical medicine is genuine."*

**Say:**
> "Notice the disclaimer. We're honest about what blockchain can and can't do. This is a shared registry, not a magic authenticity guarantee."

---

## 2. Flagged and Recalled Products (0:40–1:15)

**Wallet:** Still none needed

**Do:**
1. Clear the search, type `DEMO-AUGM-625-002`, hit Verify
2. Point out the orange **Flagged** badge on the Risk row

**Say:**
> "This Co-Amoxiclav has been flagged for review. See the warning — if you're a pharmacist and you see this, you should not dispense it until the flag is resolved."

**Do:**
3. Clear the search, type `DEMO-PANADOL-500-003`, hit Verify
4. Point out the red **Recalled** badge

**Say:**
> "This Paracetamol has been recalled. The red badge and warning are impossible to miss. This is the power of a shared, real-time registry — the recall status is on-chain, available to anyone with a phone."

---

## 3. Manufacturer Registers a New Product (1:15–1:50)

**Wallet:** Switch MetaMask to the **Manufacturer** account

**Do:**
1. Navigate to `/manufacturer` (or click "Manufacturer" in the header nav)
2. In the Register Product section, enter:
   - Product ID: `DEMO-LIVE-001`
   - Drug Name: `Ibuprofen`
   - Strength: `400mg`
   - Batch: `LIVE-BATCH-2026`
   - Expiry: `2028-12-31`
3. Click **Register Product**
4. Confirm the MetaMask transaction
5. Wait for the green "Confirmed" banner with the Explorer link

**Say:**
> "The manufacturer registers this Ibuprofen pack. The transaction is on Avalanche Fuji — you can click the Explorer link to see it on-chain. The product starts at custody stage Manufactured."

---

## 4. Custody Flow: Manufacturer → Distributor → Pharmacy (1:50–2:40)

### 4a. Manufacturer moves to In Warehouse

**Wallet:** Still **Manufacturer**

**Do:**
1. On `/manufacturer`, look up `DEMO-LIVE-001`
2. In the Custody section, click **In Warehouse**
3. Confirm the transaction, wait for confirmation

**Say:**
> "The manufacturer declares: this product has moved into our warehouse. The custody stage updates to In Warehouse."

### 4b. Distributor moves to In Transit, then At Pharmacy

**Wallet:** Switch to **Distributor**

**Do:**
1. Navigate to `/distributor`
2. Enter `DEMO-LIVE-001`, look it up
3. See the current custody: In Warehouse. Click **In Transit**
4. Confirm, wait for confirmation
5. After confirmation, click **At Pharmacy**
6. Confirm, wait for confirmation

**Say:**
> "Now the distributor takes over. They move the product to In Transit — it's on a truck. Then they deliver it and mark it At Pharmacy. Each step is a separate on-chain transaction with the distributor's wallet."

### 4c. Pharmacy marks as Dispensed

**Wallet:** Switch to **Pharmacy**

**Do:**
1. Navigate to `/pharmacy`
2. Enter `DEMO-LIVE-001`, look it up
3. See custody: At Pharmacy. Click **Dispensed**
4. Confirm, wait for confirmation

**Say:**
> "Finally, the pharmacy dispenses the medicine and records it. The full supply chain is now on-chain: Manufactured → In Warehouse → In Transit → At Pharmacy → Dispensed."

---

## 5. Diversion Report — Pharmacy Files a Report (2:40–3:15)

**Wallet:** Still **Pharmacy** (or switch to any wallet)

**Do:**
1. Navigate to `/requests/new`
2. Select type: **Diversion Report**
3. Enter product ID: `DEMO-AMOX-500-001`
4. Title: "Suspicious stock found in unauthorized shop"
5. Description: "This product was spotted for sale at an unlicensed vendor in Saddar, Karachi."
6. Location: "Saddar, Karachi"
7. Click **Submit Request**
8. Confirm the transaction
9. Note the request ID after confirmation

**Say:**
> "Anyone can file a diversion report — you don't even need an approved role. The pharmacy spotted this Amoxicillin at an unauthorized shop and filed a report. The request is now on-chain, timestamped, and linked to the product."

---

## 6. Admin Flags the Product with Request Linked (3:15–3:50)

**Wallet:** Switch to **Admin**

**Do:**
1. Navigate to `/admin`
2. Scroll to the Requests Inbox — the new diversion report should appear with an "Open" badge
3. Click on it to open the detail panel
4. Click **Mark Under Review**, confirm the transaction
5. Click **Approve**, confirm the transaction
6. In the "Apply Change" section, see the product ID prefilled as `DEMO-AMOX-500-001`
7. Use the custody controls to set the custody to **Flagged/Diverted** — the request ID is passed as `relatedRequestId`
8. Confirm the transaction
9. Click **Mark Executed**, confirm
10. The request now shows "Executed"

**Say:**
> "The admin reviews the report, approves it, and flags the product as diverted. The key detail: the diversion flag transaction carries the request ID, so there's a full audit trail from the report to the action."

---

## 7. Verify Shows the Warning (3:50–4:00)

**Wallet:** Disconnect or switch to any account

**Do:**
1. Go back to `/` (the public Verify page)
2. Enter `DEMO-AMOX-500-001`
3. Show the result — Custody now shows **Flagged/Diverted** with a red warning banner

**Say:**
> "Now when anyone scans this product, they see the red diversion warning. The registry is live, public, and wallet-free. A pharmacist in Lahore or a patient in Peshawar gets the same real-time information."

---

## Closing: "What stops someone from copying a QR code?"

**Say:**
> "Great question, and we want to be upfront about this. The QR code is a lookup — it points to the blockchain record. If someone copies the QR, they copy the lookup, not the medicine. The blockchain tells you what was declared by whom. It doesn't tell you whether the pill in your hand matches that declaration.
>
> Physical anti-tamper packaging, holographic seals, and regulatory inspection are what make the link between the code and the actual medicine hard to forge. What ProofTag adds is a shared, tamper-evident digital record that everyone can check — manufacturer, distributor, pharmacy, patient, and regulator — all looking at the same source of truth.
>
> We're solving a transparency problem, not claiming we've solved counterfeiting. That honesty is the foundation of the project."

---

## Quick Reference

| Step | Wallet | Page | Action |
|---|---|---|---|
| 1 | None | `/` | Verify DEMO-AMOX-500-001 |
| 2 | None | `/` | Verify DEMO-AUGM-625-002 (flagged), DEMO-PANADOL-500-003 (recalled) |
| 3 | Manufacturer | `/manufacturer` | Register DEMO-LIVE-001 |
| 4a | Manufacturer | `/manufacturer` | Custody → In Warehouse |
| 4b | Distributor | `/distributor` | Custody → In Transit → At Pharmacy |
| 4c | Pharmacy | `/pharmacy` | Custody → Dispensed |
| 5 | Pharmacy | `/requests/new` | File diversion report on DEMO-AMOX-500-001 |
| 6 | Admin | `/admin` | Review → Approve → Flag as Diverted (linked) → Mark Executed |
| 7 | None | `/` | Verify DEMO-AMOX-500-001 — see diversion warning |
