const { expect } = require("chai");
const { ethers } = require("hardhat");

// ─── Enum mirrors (must match ProductRegistry.sol) ────────────────────────────
const RegistryStatus = { Registered: 0n, Revoked: 1n };
const RiskStatus     = { None: 0n, Flagged: 1n, Cleared: 2n };
const RecallStatus   = { None: 0n, Recalled: 1n, UnderInvestigation: 2n };

describe("ProductRegistry", function () {
  let registry;
  let admin, manufacturer, other;

  const PRODUCT_ID   = "AMOX-500MG-BATCH-XYZ-001";
  const METADATA_URI = "ipfs://QmExampleCid";

  beforeEach(async function () {
    [admin, manufacturer, other] = await ethers.getSigners();

    const Registry = await ethers.getContractFactory("ProductRegistry");
    registry = await Registry.deploy();
    await registry.waitForDeployment();
  });

  // ──────────────────────────────────────────────────────────────────────────
  // Deployment
  // ──────────────────────────────────────────────────────────────────────────
  describe("Deployment", function () {
    it("sets the deployer as admin", async function () {
      expect(await registry.admin()).to.equal(admin.address);
    });
  });

  // ──────────────────────────────────────────────────────────────────────────
  // Manufacturer approval / removal
  // ──────────────────────────────────────────────────────────────────────────
  describe("Manufacturer management", function () {
    it("admin can approve a manufacturer", async function () {
      await expect(registry.approveManufacturer(manufacturer.address))
        .to.emit(registry, "ManufacturerApproved")
        .withArgs(manufacturer.address);

      expect(await registry.isApprovedManufacturer(manufacturer.address)).to.be.true;
    });

    it("admin can remove a manufacturer", async function () {
      await registry.approveManufacturer(manufacturer.address);
      await expect(registry.removeManufacturer(manufacturer.address))
        .to.emit(registry, "ManufacturerRemoved")
        .withArgs(manufacturer.address);

      expect(await registry.isApprovedManufacturer(manufacturer.address)).to.be.false;
    });

    it("non-admin cannot approve a manufacturer", async function () {
      await expect(
        registry.connect(other).approveManufacturer(manufacturer.address)
      ).to.be.revertedWith("ProductRegistry: caller is not admin");
    });

    it("non-admin cannot remove a manufacturer", async function () {
      await registry.approveManufacturer(manufacturer.address);
      await expect(
        registry.connect(other).removeManufacturer(manufacturer.address)
      ).to.be.revertedWith("ProductRegistry: caller is not admin");
    });

    it("reverts on zero address approval", async function () {
      await expect(
        registry.approveManufacturer(ethers.ZeroAddress)
      ).to.be.revertedWith("ProductRegistry: zero address");
    });
  });

  // ──────────────────────────────────────────────────────────────────────────
  // Product registration
  // ──────────────────────────────────────────────────────────────────────────
  describe("Product registration", function () {
    beforeEach(async function () {
      await registry.approveManufacturer(manufacturer.address);
    });

    it("approved manufacturer can register a product and emits event", async function () {
      const tx = await registry
        .connect(manufacturer)
        .registerProduct(PRODUCT_ID, METADATA_URI);

      // Resolve receipt and block BEFORE entering the expect() chain.
      // Avoids: (1) double tx.wait() inside getTimestamp + chai matcher,
      //         (2) ethers v6 getBlock() returning null (no guard in helper),
      //         (3) async evaluation hidden inside a withArgs() argument slot.
      const receipt = await tx.wait();
      const block = await ethers.provider.getBlock(receipt.blockNumber);
      if (!block) throw new Error("getBlock returned null for mined block");
      const expectedTimestamp = BigInt(block.timestamp);

      await expect(tx)
        .to.emit(registry, "ProductRegistered")
        .withArgs(PRODUCT_ID, manufacturer.address, METADATA_URI, expectedTimestamp);
    });

    it("registered product is retrievable with correct initial status", async function () {
      await registry.connect(manufacturer).registerProduct(PRODUCT_ID, METADATA_URI);

      const [exists, product] = await registry.getProduct(PRODUCT_ID);

      expect(exists).to.be.true;
      expect(product.productId).to.equal(PRODUCT_ID);
      expect(product.manufacturer).to.equal(manufacturer.address);
      expect(product.metadataURI).to.equal(METADATA_URI);
      expect(product.registryStatus).to.equal(RegistryStatus.Registered);
      expect(product.riskStatus).to.equal(RiskStatus.None);
      expect(product.recallStatus).to.equal(RecallStatus.None);
    });

    it("returns exists=false for an unknown product ID", async function () {
      const [exists] = await registry.getProduct("UNKNOWN-ID-999");
      expect(exists).to.be.false;
    });

    // ── Duplicate rejection ────────────────────────────────────────────────
    it("REVERTS on duplicate registration of the same product ID", async function () {
      await registry.connect(manufacturer).registerProduct(PRODUCT_ID, METADATA_URI);

      await expect(
        registry.connect(manufacturer).registerProduct(PRODUCT_ID, "ipfs://different")
      ).to.be.revertedWith("ProductRegistry: product ID already registered");
    });

    // ── Unauthorized access ────────────────────────────────────────────────
    it("REVERTS when an unapproved wallet tries to register", async function () {
      await expect(
        registry.connect(other).registerProduct(PRODUCT_ID, METADATA_URI)
      ).to.be.revertedWith("ProductRegistry: caller is not an approved manufacturer");
    });

    it("REVERTS when a removed manufacturer tries to register", async function () {
      await registry.removeManufacturer(manufacturer.address);
      await expect(
        registry.connect(manufacturer).registerProduct(PRODUCT_ID, METADATA_URI)
      ).to.be.revertedWith("ProductRegistry: caller is not an approved manufacturer");
    });

    it("REVERTS on empty productId", async function () {
      await expect(
        registry.connect(manufacturer).registerProduct("", METADATA_URI)
      ).to.be.revertedWith("ProductRegistry: empty productId");
    });
  });

  // ──────────────────────────────────────────────────────────────────────────
  // Status updates
  // ──────────────────────────────────────────────────────────────────────────
  describe("Status updates", function () {
    beforeEach(async function () {
      await registry.approveManufacturer(manufacturer.address);
      await registry.connect(manufacturer).registerProduct(PRODUCT_ID, METADATA_URI);
    });

    // Registry status
    it("admin can revoke a product (RegistryStatus)", async function () {
      await expect(
        registry.updateRegistryStatus(PRODUCT_ID, RegistryStatus.Revoked)
      )
        .to.emit(registry, "RegistryStatusUpdated")
        .withArgs(PRODUCT_ID, RegistryStatus.Revoked);

      const [, product] = await registry.getProduct(PRODUCT_ID);
      expect(product.registryStatus).to.equal(RegistryStatus.Revoked);
    });

    // Risk status
    it("admin can flag a product (RiskStatus)", async function () {
      await expect(registry.updateRiskStatus(PRODUCT_ID, RiskStatus.Flagged))
        .to.emit(registry, "RiskStatusUpdated")
        .withArgs(PRODUCT_ID, RiskStatus.Flagged);

      const [, product] = await registry.getProduct(PRODUCT_ID);
      expect(product.riskStatus).to.equal(RiskStatus.Flagged);
    });

    it("admin can clear a flagged product (RiskStatus)", async function () {
      await registry.updateRiskStatus(PRODUCT_ID, RiskStatus.Flagged);
      await registry.updateRiskStatus(PRODUCT_ID, RiskStatus.Cleared);

      const [, product] = await registry.getProduct(PRODUCT_ID);
      expect(product.riskStatus).to.equal(RiskStatus.Cleared);
    });

    // Recall status
    it("admin can mark a product Recalled (RecallStatus)", async function () {
      await expect(registry.updateRecallStatus(PRODUCT_ID, RecallStatus.Recalled))
        .to.emit(registry, "RecallStatusUpdated")
        .withArgs(PRODUCT_ID, RecallStatus.Recalled);

      const [, product] = await registry.getProduct(PRODUCT_ID);
      expect(product.recallStatus).to.equal(RecallStatus.Recalled);
    });

    it("admin can mark a product UnderInvestigation (RecallStatus)", async function () {
      await registry.updateRecallStatus(PRODUCT_ID, RecallStatus.UnderInvestigation);
      const [, product] = await registry.getProduct(PRODUCT_ID);
      expect(product.recallStatus).to.equal(RecallStatus.UnderInvestigation);
    });

    // Unauthorized status updates
    it("non-admin CANNOT update RegistryStatus", async function () {
      await expect(
        registry.connect(other).updateRegistryStatus(PRODUCT_ID, RegistryStatus.Revoked)
      ).to.be.revertedWith("ProductRegistry: caller is not admin");
    });

    it("non-admin CANNOT update RiskStatus", async function () {
      await expect(
        registry.connect(other).updateRiskStatus(PRODUCT_ID, RiskStatus.Flagged)
      ).to.be.revertedWith("ProductRegistry: caller is not admin");
    });

    it("non-admin CANNOT update RecallStatus", async function () {
      await expect(
        registry.connect(other).updateRecallStatus(PRODUCT_ID, RecallStatus.Recalled)
      ).to.be.revertedWith("ProductRegistry: caller is not admin");
    });

    // Update on non-existent product
    it("REVERTS status update on unknown product ID", async function () {
      await expect(
        registry.updateRiskStatus("GHOST-ID", RiskStatus.Flagged)
      ).to.be.revertedWith("ProductRegistry: product not found");
    });
  });
});

