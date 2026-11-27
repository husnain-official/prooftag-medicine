// scripts/approve-manufacturer.js — approve a manufacturer wallet on deployed ProductRegistry
const { ethers } = require("hardhat");
const fs = require("fs");
const path = require("path");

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

  const rawManufacturer =
    process.env.MANUFACTURER_ADDRESS ||
    process.argv.slice(2).find((arg) => ethers.isAddress(arg));
  if (!rawManufacturer) {
    throw new Error(
      "Missing MANUFACTURER_ADDRESS. Set MANUFACTURER_ADDRESS in .env or environment before running."
    );
  }
  if (!ethers.isAddress(rawManufacturer)) {
    throw new Error(`Invalid MANUFACTURER_ADDRESS: ${rawManufacturer}`);
  }
  const manufacturerAddress = ethers.getAddress(rawManufacturer);

  const signers = await ethers.getSigners();
  if (signers.length === 0) {
    throw new Error(
      "No deployer/admin signer available (signers.length === 0). Check PRIVATE_KEY in .env."
    );
  }
  const admin = signers[0];

  console.log("ProductRegistry:", deployment.address);
  console.log("Admin signer   :", admin.address);
  console.log("Manufacturer   :", manufacturerAddress);

  const registry = new ethers.Contract(deployment.address, deployment.abi, admin);

  const contractAdmin = await registry.admin();
  if (contractAdmin.toLowerCase() !== admin.address.toLowerCase()) {
    throw new Error(
      `Signer ${admin.address} is not contract admin (${contractAdmin}).`
    );
  }

  // ProductRegistry exposes isApprovedManufacturer(address) for the private _approvedManufacturers mapping
  if (await registry.isApprovedManufacturer(manufacturerAddress)) {
    console.log(`\n✅ Manufacturer ${manufacturerAddress} is already approved. Skipping transaction.`);
    return;
  }

  const tx = await registry.approveManufacturer(manufacturerAddress);
  console.log("Transaction sent:", tx.hash);

  const receipt = await tx.wait();
  console.log("Confirmed in block:", receipt.blockNumber);

  // ProductRegistry exposes isApprovedManufacturer(address) for the private _approvedManufacturers mapping
  const isApproved = await registry.isApprovedManufacturer(manufacturerAddress);
  console.log("isApprovedManufacturer:", isApproved);

  if (!isApproved) {
    throw new Error(`Verification failed: ${manufacturerAddress} is not approved.`);
  }

  console.log(`\n✅ Manufacturer ${manufacturerAddress} approved and verified.`);
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
