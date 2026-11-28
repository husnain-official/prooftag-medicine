// scripts/seed-demo.js — idempotently seed 4 demo medicines (+ custody update) and 1 unknown ID on Fuji
const { ethers } = require("hardhat");
const fs = require("fs");
const path = require("path");

const RegistryStatus = { Registered: 0, Revoked: 1 };
const RiskStatus = { None: 0, Flagged: 1, Cleared: 2 };
const RecallStatus = { None: 0, Recalled: 1, UnderInvestigation: 2 };
const CustodyStatus = {
  Manufactured: 0,
  InWarehouse: 1,
  InTransit: 2,
  AtPharmacy: 3,
  Dispensed: 4,
  FlaggedDiverted: 5,
};

const CUSTODY_LABELS = [
  "Manufactured",
  "InWarehouse",
  "InTransit",
  "AtPharmacy",
  "Dispensed",
  "FlaggedDiverted",
];

const DEMO_PRODUCTS = [
  {
    productId: "DEMO-AMOX-500-001",
    drugName: "Amoxicillin",
    strength: "500mg",
    batch: "BATCH-PK-2026-A1",
    expiry: "2028-06-30",
    expectedStatus: "Registered",
    statusAction: null,
    // Demonstrate Manufacturer moving Manufactured -> InWarehouse (relatedRequestId = 0)
    custodyAction: {
      targetStage: CustodyStatus.InWarehouse,
      label: "InWarehouse (by Manufacturer)",
      needsUpdate: (p) => Number(p.custodyStatus) === CustodyStatus.Manufactured,
      send: (asMfg, _asAdmin, id) =>
        asMfg.updateCustodyStatus(id, CustodyStatus.InWarehouse, 0),
    },
  },
  {
    productId: "DEMO-AUGM-625-002",
    drugName: "Co-Amoxiclav",
    strength: "625mg",
    batch: "BATCH-PK-2026-B2",
    expiry: "2027-11-15",
    expectedStatus: "Flagged",
    statusAction: {
      label: "Flagged (RiskStatus.Flagged)",
      needsUpdate: (p) => Number(p.riskStatus) !== RiskStatus.Flagged,
      send: (c, id) => c.updateRiskStatus(id, RiskStatus.Flagged, 0),
    },
    custodyAction: null,
  },
  {
    productId: "DEMO-PANADOL-500-003",
    drugName: "Paracetamol",
    strength: "500mg",
    batch: "BATCH-PK-2026-C3",
    expiry: "2027-08-20",
    expectedStatus: "Recalled",
    statusAction: {
      label: "Recalled (RecallStatus.Recalled)",
      needsUpdate: (p) => Number(p.recallStatus) !== RecallStatus.Recalled,
      send: (c, id) => c.updateRecallStatus(id, RecallStatus.Recalled, 0),
    },
    custodyAction: null,
  },
  {
    productId: "DEMO-CEFT-1G-004",
    drugName: "Ceftriaxone",
    strength: "1g",
    batch: "BATCH-PK-2026-D4",
    expiry: "2027-03-10",
    expectedStatus: "Revoked",
    statusAction: {
      label: "Revoked (RegistryStatus.Revoked)",
      needsUpdate: (p) => Number(p.registryStatus) !== RegistryStatus.Revoked,
      send: (c, id) => c.updateRegistryStatus(id, RegistryStatus.Revoked, 0),
    },
    custodyAction: null,
  },
];

const UNREGISTERED_DEMO_ID = "DEMO-UNREGISTERED-999";

function buildMetadataURI(item) {
  const payload = {
    version: "1",
    productId: item.productId,
    drugName: item.drugName,
    strength: item.strength,
    batch: item.batch,
    expiry: item.expiry,
  };
  return `data:application/json;utf8,${encodeURIComponent(JSON.stringify(payload))}`;
}

async function main() {
  const deploymentPath = path.join(__dirname, "..", "deployments", "fuji.json");
  if (!fs.existsSync(deploymentPath)) {
    throw new Error(
      "deployments/fuji.json not found. Run `npx hardhat run scripts/deploy.js --network fuji` first."
    );
  }

  const deployment = JSON.parse(fs.readFileSync(deploymentPath, "utf8"));
  if (!deployment.address || !ethers.isAddress(deployment.address)) {
    throw new Error("Invalid contract address in deployments/fuji.json");
  }

  const signers = await ethers.getSigners();
  if (signers.length === 0) {
    throw new Error(
      "Missing PRIVATE_KEY in .env (no admin signer available)."
    );
  }
  const admin = signers[0];

  const manufacturerPrivateKey = process.env.MANUFACTURER_PRIVATE_KEY;
  if (!manufacturerPrivateKey || !manufacturerPrivateKey.trim()) {
    throw new Error(
      "Missing MANUFACTURER_PRIVATE_KEY in .env. Set MANUFACTURER_PRIVATE_KEY before running."
    );
  }
  const manufacturer = new ethers.Wallet(
    manufacturerPrivateKey.trim(),
    ethers.provider
  );

  const registryAsAdmin = new ethers.Contract(
    deployment.address,
    deployment.abi,
    admin
  );
  const registryAsManufacturer = registryAsAdmin.connect(manufacturer);

  console.log("ProductRegistry :", deployment.address);
  console.log("Admin signer    :", admin.address);
  console.log("Manufacturer    :", manufacturer.address);

  const contractAdmin = await registryAsAdmin.admin();
  if (contractAdmin.toLowerCase() !== admin.address.toLowerCase()) {
    throw new Error(
      `Signer ${admin.address} is not contract admin (${contractAdmin}).`
    );
  }

  const mfgRoles = await registryAsAdmin.getRoles(manufacturer.address);
  if (!mfgRoles.isManufacturer) {
    throw new Error(
      `Manufacturer ${manufacturer.address} is not approved on-chain. Run scripts/approve-roles.js first.`
    );
  }

  console.log("\nSeeding demo products...\n");

  const summaryRows = [];

  for (const item of DEMO_PRODUCTS) {
    const [exists, existing] = await registryAsAdmin.getProduct(item.productId);
    let currentProduct = existing;

    if (!exists) {
      const metadataURI = buildMetadataURI(item);
      const regTx = await registryAsManufacturer.registerProduct(
        item.productId,
        metadataURI
      );
      console.log(`  [+] Registering ${item.productId} (tx: ${regTx.hash})`);
      await regTx.wait();
      const [, newlyRegistered] = await registryAsAdmin.getProduct(item.productId);
      currentProduct = newlyRegistered;
    } else {
      console.log(`  [=] ${item.productId} already registered — skipping registration`);
    }

    if (item.statusAction) {
      if (item.statusAction.needsUpdate(currentProduct)) {
        const statusTx = await item.statusAction.send(
          registryAsAdmin,
          item.productId
        );
        console.log(
          `  [~] Setting ${item.productId} -> ${item.statusAction.label} (tx: ${statusTx.hash})`
        );
        await statusTx.wait();
      } else {
        console.log(
          `  [=] ${item.productId} already at ${item.statusAction.label} — skipping status update`
        );
      }
    }

    if (item.custodyAction) {
      if (item.custodyAction.needsUpdate(currentProduct)) {
        const custodyTx = await item.custodyAction.send(
          registryAsManufacturer,
          registryAsAdmin,
          item.productId
        );
        console.log(
          `  [~] Moving ${item.productId} custody -> ${item.custodyAction.label} (tx: ${custodyTx.hash})`
        );
        await custodyTx.wait();
      } else {
        console.log(
          `  [=] ${item.productId} custody already past Manufactured — skipping custody update`
        );
      }
    }

    const [, finalProduct] = await registryAsAdmin.getProduct(item.productId);
    summaryRows.push({
      "Product ID": item.productId,
      "Expected Status": item.expectedStatus,
      "Custody Stage":
        CUSTODY_LABELS[Number(finalProduct.custodyStatus)] || "Unknown",
    });
  }

  const baseUrl = (
    process.env.NEXT_PUBLIC_BASE_URL || "http://localhost:3000"
  ).replace(/\/+$/, "");

  const printableSummary = [
    ...summaryRows.map((row) => ({
      ...row,
      "Verify URL": `${baseUrl}/?id=${encodeURIComponent(row["Product ID"])}`,
    })),
    {
      "Product ID": UNREGISTERED_DEMO_ID,
      "Expected Status": "Not found",
      "Custody Stage": "N/A",
      "Verify URL": `${baseUrl}/?id=${encodeURIComponent(UNREGISTERED_DEMO_ID)}`,
    },
  ];

  console.log("\n✅ Demo seed complete. Summary:\n");
  console.table(printableSummary);
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
