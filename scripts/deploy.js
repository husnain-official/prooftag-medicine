// scripts/deploy.js — deploy ProductRegistry to Fuji (or local hardhat node)
const { ethers } = require("hardhat");
const fs = require("fs");
const path = require("path");

async function main() {
  const [deployer] = await ethers.getSigners();
  console.log("Deploying with account:", deployer.address);
  console.log("Account balance:", ethers.formatEther(await ethers.provider.getBalance(deployer.address)), "AVAX");

  const Registry = await ethers.getContractFactory("ProductRegistry");
  const registry = await Registry.deploy();
  await registry.waitForDeployment();

  const address = await registry.getAddress();
  console.log("\n✅ ProductRegistry deployed to:", address);
  console.log("Network:", (await ethers.provider.getNetwork()).name);

  // ── Write deployment artifact for the frontend ──────────────────────────
  const artifactPath = path.join(__dirname, "..", "artifacts", "contracts", "ProductRegistry.sol", "ProductRegistry.json");
  const abi = JSON.parse(fs.readFileSync(artifactPath, "utf8")).abi;

  const deploymentOutput = {
    address,
    network: "fuji",
    chainId: 43113,
    deployedAt: new Date().toISOString(),
    abi,
  };

  const outDir = path.join(__dirname, "..", "deployments");
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(
    path.join(outDir, "fuji.json"),
    JSON.stringify(deploymentOutput, null, 2)
  );
  console.log("Deployment artifact written to deployments/fuji.json");
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
