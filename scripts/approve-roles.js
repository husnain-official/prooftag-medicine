// scripts/approve-roles.js — idempotently approve Manufacturer, Distributor, and Pharmacy roles on ProductRegistry
const { ethers } = require("hardhat");
const fs = require("fs");
const path = require("path");

const ROLE_CONFIGS = [
  {
    envVar: "MANUFACTURER_ADDRESS",
    label: "Manufacturer",
    roleFlag: "isManufacturer",
    approveFn: "approveManufacturer",
  },
  {
    envVar: "DISTRIBUTOR_ADDRESS",
    label: "Distributor",
    roleFlag: "isDistributor",
    approveFn: "approveDistributor",
  },
  {
    envVar: "PHARMACY_ADDRESS",
    label: "Pharmacy",
    roleFlag: "isPharmacy",
    approveFn: "approvePharmacy",
  },
];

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

  const targets = [];
  for (const cfg of ROLE_CONFIGS) {
    const raw = process.env[cfg.envVar]?.trim();
    if (!raw) continue;
    if (!ethers.isAddress(raw)) {
      throw new Error(`Invalid address in ${cfg.envVar}: ${raw}`);
    }
    targets.push({ ...cfg, address: ethers.getAddress(raw) });
  }

  if (targets.length === 0) {
    throw new Error(
      "No role addresses configured. Set at least one of MANUFACTURER_ADDRESS, DISTRIBUTOR_ADDRESS, or PHARMACY_ADDRESS."
    );
  }

  const signers = await ethers.getSigners();
  if (signers.length === 0) {
    throw new Error(
      "No deployer/admin signer available (signers.length === 0). Check PRIVATE_KEY in .env."
    );
  }
  const admin = signers[0];

  const registry = new ethers.Contract(deployment.address, deployment.abi, admin);

  const contractAdmin = await registry.admin();
  if (contractAdmin.toLowerCase() !== admin.address.toLowerCase()) {
    throw new Error(
      `Signer ${admin.address} is not contract admin (${contractAdmin}).`
    );
  }

  console.log("ProductRegistry:", deployment.address);
  console.log("Admin signer   :", admin.address);
  console.log("");

  for (const target of targets) {
    const rolesBefore = await registry.getRoles(target.address);
    const alreadyApproved = Boolean(rolesBefore[target.roleFlag]);

    if (alreadyApproved) {
      console.log(
        `  [=] ${target.label} (${target.address}) is already approved — skipping`
      );
      continue;
    }

    const tx = await registry[target.approveFn](target.address);
    console.log(
      `  [+] Approving ${target.label} (${target.address}) — tx: ${tx.hash}`
    );
    const receipt = await tx.wait();
    console.log(`      Confirmed in block ${receipt.blockNumber}`);

    const rolesAfter = await registry.getRoles(target.address);
    if (!rolesAfter[target.roleFlag]) {
      throw new Error(
        `Verification failed: ${target.address} was not marked as ${target.label} after confirmation.`
      );
    }
  }

  console.log("\n✅ Role approvals complete and verified.");
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
