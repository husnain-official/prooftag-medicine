const { expect } = require("chai");
const { ethers } = require("hardhat");

// ─── Enum mirrors (must match ProductRegistry.sol) ────────────────────────────
const RegistryStatus = { Registered: 0n, Revoked: 1n };
const RiskStatus     = { None: 0n, Flagged: 1n, Cleared: 2n };
const RecallStatus   = { None: 0n, Recalled: 1n, UnderInvestigation: 2n };
const CustodyStatus  = {
  Manufactured: 0n,
  InWarehouse: 1n,
  InTransit: 2n,
  AtPharmacy: 3n,
  Dispensed: 4n,
  FlaggedDiverted: 5n,
};
const Role = { Manufacturer: 0n, Distributor: 1n, Pharmacy: 2n };
const RequestType = {
  StatusChange: 0n,
  CustodyUpdate: 1n,
  DiversionReport: 2n,
  GeneralComplaint: 3n,
  ManufacturerApproval: 4n,
  EmergencyRecall: 5n,
};
const RequestStatus = {
  Open: 0n,
  UnderReview: 1n,
  Approved: 2n,
  Rejected: 3n,
  Executed: 4n,
  Cancelled: 5n,
};

describe("ProductRegistry", function () {
  let registry;
  let admin, manufacturer, manufacturer2, distributor, pharmacy, other;

  const PRODUCT_ID   = "AMOX-500MG-BATCH-XYZ-001";
  const METADATA_URI = "ipfs://QmExampleCid";

  beforeEach(async function () {
    [admin, manufacturer, manufacturer2, distributor, pharmacy, other] =
      await ethers.getSigners();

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
  // Role management (Manufacturer, Distributor, Pharmacy, getRoles)
  // ──────────────────────────────────────────────────────────────────────────
  describe("Role management", function () {
    it("admin can approve a manufacturer and emits ManufacturerApproved + RoleUpdated", async function () {
      const tx = await registry.approveManufacturer(manufacturer.address);

      await expect(tx)
        .to.emit(registry, "ManufacturerApproved")
        .withArgs(manufacturer.address);
      await expect(tx)
        .to.emit(registry, "RoleUpdated")
        .withArgs(manufacturer.address, Role.Manufacturer, true, admin.address);

      expect(await registry.isApprovedManufacturer(manufacturer.address)).to.be.true;
    });

    it("admin can remove a manufacturer and emits ManufacturerRemoved + RoleUpdated", async function () {
      await registry.approveManufacturer(manufacturer.address);
      const tx = await registry.removeManufacturer(manufacturer.address);

      await expect(tx)
        .to.emit(registry, "ManufacturerRemoved")
        .withArgs(manufacturer.address);
      await expect(tx)
        .to.emit(registry, "RoleUpdated")
        .withArgs(manufacturer.address, Role.Manufacturer, false, admin.address);

      expect(await registry.isApprovedManufacturer(manufacturer.address)).to.be.false;
    });

    it("admin can approve and remove a distributor", async function () {
      await expect(registry.approveDistributor(distributor.address))
        .to.emit(registry, "RoleUpdated")
        .withArgs(distributor.address, Role.Distributor, true, admin.address);
      expect(await registry.isApprovedDistributor(distributor.address)).to.be.true;

      await expect(registry.removeDistributor(distributor.address))
        .to.emit(registry, "RoleUpdated")
        .withArgs(distributor.address, Role.Distributor, false, admin.address);
      expect(await registry.isApprovedDistributor(distributor.address)).to.be.false;
    });

    it("admin can approve and remove a pharmacy", async function () {
      await expect(registry.approvePharmacy(pharmacy.address))
        .to.emit(registry, "RoleUpdated")
        .withArgs(pharmacy.address, Role.Pharmacy, true, admin.address);
      expect(await registry.isApprovedPharmacy(pharmacy.address)).to.be.true;

      await expect(registry.removePharmacy(pharmacy.address))
        .to.emit(registry, "RoleUpdated")
        .withArgs(pharmacy.address, Role.Pharmacy, false, admin.address);
      expect(await registry.isApprovedPharmacy(pharmacy.address)).to.be.false;
    });

    it("getRoles returns accurate flags for every role", async function () {
      await registry.approveManufacturer(manufacturer.address);
      await registry.approveDistributor(distributor.address);
      await registry.approvePharmacy(pharmacy.address);

      const adminRoles = await registry.getRoles(admin.address);
      expect(adminRoles.isAdmin).to.be.true;
      expect(adminRoles.isManufacturer).to.be.false;
      expect(adminRoles.isDistributor).to.be.false;
      expect(adminRoles.isPharmacy).to.be.false;

      const mfgRoles = await registry.getRoles(manufacturer.address);
      expect(mfgRoles.isAdmin).to.be.false;
      expect(mfgRoles.isManufacturer).to.be.true;
      expect(mfgRoles.isDistributor).to.be.false;
      expect(mfgRoles.isPharmacy).to.be.false;

      const distRoles = await registry.getRoles(distributor.address);
      expect(distRoles.isDistributor).to.be.true;

      const pharmRoles = await registry.getRoles(pharmacy.address);
      expect(pharmRoles.isPharmacy).to.be.true;

      const otherRoles = await registry.getRoles(other.address);
      expect(otherRoles.isAdmin).to.be.false;
      expect(otherRoles.isManufacturer).to.be.false;
      expect(otherRoles.isDistributor).to.be.false;
      expect(otherRoles.isPharmacy).to.be.false;
    });

    it("non-admin cannot approve or remove any role", async function () {
      await expect(
        registry.connect(other).approveManufacturer(manufacturer.address)
      ).to.be.revertedWith("ProductRegistry: caller is not admin");

      await expect(
        registry.connect(other).approveDistributor(distributor.address)
      ).to.be.revertedWith("ProductRegistry: caller is not admin");

      await expect(
        registry.connect(other).removeDistributor(distributor.address)
      ).to.be.revertedWith("ProductRegistry: caller is not admin");

      await expect(
        registry.connect(other).approvePharmacy(pharmacy.address)
      ).to.be.revertedWith("ProductRegistry: caller is not admin");

      await expect(
        registry.connect(other).removePharmacy(pharmacy.address)
      ).to.be.revertedWith("ProductRegistry: caller is not admin");

      await registry.approveManufacturer(manufacturer.address);
      await expect(
        registry.connect(other).removeManufacturer(manufacturer.address)
      ).to.be.revertedWith("ProductRegistry: caller is not admin");
    });

    it("reverts on zero address approval for any role", async function () {
      await expect(
        registry.approveManufacturer(ethers.ZeroAddress)
      ).to.be.revertedWith("ProductRegistry: zero address");

      await expect(
        registry.approveDistributor(ethers.ZeroAddress)
      ).to.be.revertedWith("ProductRegistry: zero address");

      await expect(
        registry.approvePharmacy(ethers.ZeroAddress)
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

      const receipt = await tx.wait();
      const block = await ethers.provider.getBlock(receipt.blockNumber);
      if (!block) throw new Error("getBlock returned null for mined block");
      const expectedTimestamp = BigInt(block.timestamp);

      await expect(tx)
        .to.emit(registry, "ProductRegistered")
        .withArgs(PRODUCT_ID, manufacturer.address, METADATA_URI, expectedTimestamp);
    });

    it("registered product initializes with Registered/None/None and CustodyStatus.Manufactured", async function () {
      await registry.connect(manufacturer).registerProduct(PRODUCT_ID, METADATA_URI);

      const [exists, product] = await registry.getProduct(PRODUCT_ID);

      expect(exists).to.be.true;
      expect(product.productId).to.equal(PRODUCT_ID);
      expect(product.manufacturer).to.equal(manufacturer.address);
      expect(product.metadataURI).to.equal(METADATA_URI);
      expect(product.registryStatus).to.equal(RegistryStatus.Registered);
      expect(product.riskStatus).to.equal(RiskStatus.None);
      expect(product.recallStatus).to.equal(RecallStatus.None);
      expect(product.custodyStatus).to.equal(CustodyStatus.Manufactured);
    });

    it("returns exists=false for an unknown product ID", async function () {
      const [exists] = await registry.getProduct("UNKNOWN-ID-999");
      expect(exists).to.be.false;
    });

    it("REVERTS on duplicate registration of the same product ID", async function () {
      await registry.connect(manufacturer).registerProduct(PRODUCT_ID, METADATA_URI);

      await expect(
        registry.connect(manufacturer).registerProduct(PRODUCT_ID, "ipfs://different")
      ).to.be.revertedWith("ProductRegistry: product ID already registered");
    });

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

    it("REVERTS when productId exceeds MAX_PRODUCT_ID_LENGTH (256)", async function () {
      const tooLongId = "A".repeat(257);
      await expect(
        registry.connect(manufacturer).registerProduct(tooLongId, METADATA_URI)
      ).to.be.revertedWith("ProductRegistry: productId too long");
    });

    it("REVERTS on empty metadataURI", async function () {
      await expect(
        registry.connect(manufacturer).registerProduct(PRODUCT_ID, "")
      ).to.be.revertedWith("ProductRegistry: empty metadataURI");
    });

    it("REVERTS when metadataURI exceeds MAX_METADATA_URI_LENGTH (4096)", async function () {
      const tooLongUri = "x".repeat(4097);
      await expect(
        registry.connect(manufacturer).registerProduct(PRODUCT_ID, tooLongUri)
      ).to.be.revertedWith("ProductRegistry: metadataURI too long");
    });
  });

  // ──────────────────────────────────────────────────────────────────────────
  // Status updates (with relatedRequestId + rich events)
  // ──────────────────────────────────────────────────────────────────────────
  describe("Status updates", function () {
    beforeEach(async function () {
      await registry.approveManufacturer(manufacturer.address);
      await registry.connect(manufacturer).registerProduct(PRODUCT_ID, METADATA_URI);
    });

    it("admin can revoke a product (RegistryStatus) and emits rich event", async function () {
      await expect(
        registry.updateRegistryStatus(PRODUCT_ID, RegistryStatus.Revoked, 42)
      )
        .to.emit(registry, "RegistryStatusUpdated")
        .withArgs(
          PRODUCT_ID,
          RegistryStatus.Registered,
          RegistryStatus.Revoked,
          admin.address,
          42n
        );

      const [, product] = await registry.getProduct(PRODUCT_ID);
      expect(product.registryStatus).to.equal(RegistryStatus.Revoked);
    });

    it("admin can flag and clear a product (RiskStatus) with old/new values", async function () {
      await expect(registry.updateRiskStatus(PRODUCT_ID, RiskStatus.Flagged, 0))
        .to.emit(registry, "RiskStatusUpdated")
        .withArgs(PRODUCT_ID, RiskStatus.None, RiskStatus.Flagged, admin.address, 0n);

      await expect(registry.updateRiskStatus(PRODUCT_ID, RiskStatus.Cleared, 7))
        .to.emit(registry, "RiskStatusUpdated")
        .withArgs(PRODUCT_ID, RiskStatus.Flagged, RiskStatus.Cleared, admin.address, 7n);

      const [, product] = await registry.getProduct(PRODUCT_ID);
      expect(product.riskStatus).to.equal(RiskStatus.Cleared);
    });

    it("admin can update RecallStatus (Recalled, UnderInvestigation, None)", async function () {
      await expect(registry.updateRecallStatus(PRODUCT_ID, RecallStatus.Recalled, 99))
        .to.emit(registry, "RecallStatusUpdated")
        .withArgs(PRODUCT_ID, RecallStatus.None, RecallStatus.Recalled, admin.address, 99n);

      await expect(
        registry.updateRecallStatus(PRODUCT_ID, RecallStatus.UnderInvestigation, 0)
      )
        .to.emit(registry, "RecallStatusUpdated")
        .withArgs(
          PRODUCT_ID,
          RecallStatus.Recalled,
          RecallStatus.UnderInvestigation,
          admin.address,
          0n
        );

      await registry.updateRecallStatus(PRODUCT_ID, RecallStatus.None, 100);
      const [, product] = await registry.getProduct(PRODUCT_ID);
      expect(product.recallStatus).to.equal(RecallStatus.None);
    });

    it("non-admin CANNOT update RegistryStatus, RiskStatus, or RecallStatus", async function () {
      await expect(
        registry.connect(other).updateRegistryStatus(PRODUCT_ID, RegistryStatus.Revoked, 0)
      ).to.be.revertedWith("ProductRegistry: caller is not admin");

      await expect(
        registry.connect(other).updateRiskStatus(PRODUCT_ID, RiskStatus.Flagged, 0)
      ).to.be.revertedWith("ProductRegistry: caller is not admin");

      await expect(
        registry.connect(other).updateRecallStatus(PRODUCT_ID, RecallStatus.Recalled, 0)
      ).to.be.revertedWith("ProductRegistry: caller is not admin");
    });

    it("REVERTS status update on unknown product ID", async function () {
      await expect(
        registry.updateRiskStatus("GHOST-ID", RiskStatus.Flagged, 0)
      ).to.be.revertedWith("ProductRegistry: product not found");
    });
  });

  // ──────────────────────────────────────────────────────────────────────────
  // Custody status transitions (§2.3)
  // ──────────────────────────────────────────────────────────────────────────
  describe("Custody status transitions", function () {
    beforeEach(async function () {
      await registry.approveManufacturer(manufacturer.address);
      await registry.approveManufacturer(manufacturer2.address);
      await registry.approveDistributor(distributor.address);
      await registry.approvePharmacy(pharmacy.address);
      await registry.connect(manufacturer).registerProduct(PRODUCT_ID, METADATA_URI);
    });

    it("allows full happy path: Manufactured → InWarehouse → InTransit → AtPharmacy → Dispensed", async function () {
      await expect(
        registry
          .connect(manufacturer)
          .updateCustodyStatus(PRODUCT_ID, CustodyStatus.InWarehouse, 0)
      )
        .to.emit(registry, "CustodyStatusUpdated")
        .withArgs(
          PRODUCT_ID,
          CustodyStatus.Manufactured,
          CustodyStatus.InWarehouse,
          manufacturer.address,
          0n
        );

      await expect(
        registry
          .connect(distributor)
          .updateCustodyStatus(PRODUCT_ID, CustodyStatus.InTransit, 11)
      )
        .to.emit(registry, "CustodyStatusUpdated")
        .withArgs(
          PRODUCT_ID,
          CustodyStatus.InWarehouse,
          CustodyStatus.InTransit,
          distributor.address,
          11n
        );

      // Distributor can also bounce InTransit ↔ InWarehouse before AtPharmacy
      await registry
        .connect(distributor)
        .updateCustodyStatus(PRODUCT_ID, CustodyStatus.InWarehouse, 0);
      await registry
        .connect(distributor)
        .updateCustodyStatus(PRODUCT_ID, CustodyStatus.AtPharmacy, 0);

      await expect(
        registry
          .connect(pharmacy)
          .updateCustodyStatus(PRODUCT_ID, CustodyStatus.Dispensed, 12)
      )
        .to.emit(registry, "CustodyStatusUpdated")
        .withArgs(
          PRODUCT_ID,
          CustodyStatus.AtPharmacy,
          CustodyStatus.Dispensed,
          pharmacy.address,
          12n
        );

      const [, product] = await registry.getProduct(PRODUCT_ID);
      expect(product.custodyStatus).to.equal(CustodyStatus.Dispensed);
    });

    it("manufacturer can also move Manufactured directly to InTransit, and distributor to AtPharmacy", async function () {
      await registry
        .connect(manufacturer)
        .updateCustodyStatus(PRODUCT_ID, CustodyStatus.InTransit, 0);

      await registry
        .connect(distributor)
        .updateCustodyStatus(PRODUCT_ID, CustodyStatus.AtPharmacy, 0);

      const [, product] = await registry.getProduct(PRODUCT_ID);
      expect(product.custodyStatus).to.equal(CustodyStatus.AtPharmacy);
    });

    it("REVERTS when a different approved manufacturer tries to move Manufactured product", async function () {
      await expect(
        registry
          .connect(manufacturer2)
          .updateCustodyStatus(PRODUCT_ID, CustodyStatus.InWarehouse, 0)
      )
        .to.be.revertedWithCustomError(registry, "NotProductManufacturer")
        .withArgs(manufacturer2.address, manufacturer.address);
    });

    it("REVERTS on wrong role for valid stage transitions", async function () {
      // Distributor cannot move Manufactured → InWarehouse
      await expect(
        registry
          .connect(distributor)
          .updateCustodyStatus(PRODUCT_ID, CustodyStatus.InWarehouse, 0)
      ).to.be.revertedWithCustomError(registry, "UnauthorizedCustodyRole");

      // Manufacturer moves to InWarehouse
      await registry
        .connect(manufacturer)
        .updateCustodyStatus(PRODUCT_ID, CustodyStatus.InWarehouse, 0);

      // Manufacturer cannot move InWarehouse → InTransit
      await expect(
        registry
          .connect(manufacturer)
          .updateCustodyStatus(PRODUCT_ID, CustodyStatus.InTransit, 0)
      ).to.be.revertedWithCustomError(registry, "UnauthorizedCustodyRole");

      // Pharmacy cannot move InWarehouse → AtPharmacy
      await expect(
        registry
          .connect(pharmacy)
          .updateCustodyStatus(PRODUCT_ID, CustodyStatus.AtPharmacy, 0)
      ).to.be.revertedWithCustomError(registry, "UnauthorizedCustodyRole");

      // Distributor moves to AtPharmacy
      await registry
        .connect(distributor)
        .updateCustodyStatus(PRODUCT_ID, CustodyStatus.AtPharmacy, 0);

      // Distributor cannot move AtPharmacy → Dispensed
      await expect(
        registry
          .connect(distributor)
          .updateCustodyStatus(PRODUCT_ID, CustodyStatus.Dispensed, 0)
      ).to.be.revertedWithCustomError(registry, "UnauthorizedCustodyRole");

      // Unapproved wallet cannot move anything
      await expect(
        registry
          .connect(other)
          .updateCustodyStatus(PRODUCT_ID, CustodyStatus.Dispensed, 0)
      ).to.be.revertedWithCustomError(registry, "UnauthorizedCustodyRole");
    });

    it("REVERTS on invalid stage transitions even with an approved role", async function () {
      // Manufacturer cannot skip directly from Manufactured → AtPharmacy or Dispensed
      await expect(
        registry
          .connect(manufacturer)
          .updateCustodyStatus(PRODUCT_ID, CustodyStatus.AtPharmacy, 0)
      )
        .to.be.revertedWithCustomError(registry, "InvalidCustodyTransition")
        .withArgs(CustodyStatus.Manufactured, CustodyStatus.AtPharmacy);

      // Move to InWarehouse; Distributor cannot skip InWarehouse → Dispensed
      await registry
        .connect(manufacturer)
        .updateCustodyStatus(PRODUCT_ID, CustodyStatus.InWarehouse, 0);

      await expect(
        registry
          .connect(distributor)
          .updateCustodyStatus(PRODUCT_ID, CustodyStatus.Dispensed, 0)
      )
        .to.be.revertedWithCustomError(registry, "InvalidCustodyTransition")
        .withArgs(CustodyStatus.InWarehouse, CustodyStatus.Dispensed);

      // Move to AtPharmacy → Dispensed; Pharmacy cannot move out of Dispensed
      await registry
        .connect(distributor)
        .updateCustodyStatus(PRODUCT_ID, CustodyStatus.AtPharmacy, 0);
      await registry
        .connect(pharmacy)
        .updateCustodyStatus(PRODUCT_ID, CustodyStatus.Dispensed, 0);

      await expect(
        registry
          .connect(pharmacy)
          .updateCustodyStatus(PRODUCT_ID, CustodyStatus.AtPharmacy, 0)
      )
        .to.be.revertedWithCustomError(registry, "InvalidCustodyTransition")
        .withArgs(CustodyStatus.Dispensed, CustodyStatus.AtPharmacy);
    });

    it("REVERTS when non-admin tries to set or leave FlaggedDiverted", async function () {
      await expect(
        registry
          .connect(manufacturer)
          .updateCustodyStatus(PRODUCT_ID, CustodyStatus.FlaggedDiverted, 0)
      ).to.be.revertedWithCustomError(registry, "AdminRequiredForDiversion");

      await expect(
        registry
          .connect(distributor)
          .updateCustodyStatus(PRODUCT_ID, CustodyStatus.FlaggedDiverted, 0)
      ).to.be.revertedWithCustomError(registry, "AdminRequiredForDiversion");

      // Admin flags as FlaggedDiverted
      await expect(
        registry.updateCustodyStatus(PRODUCT_ID, CustodyStatus.FlaggedDiverted, 55)
      )
        .to.emit(registry, "CustodyStatusUpdated")
        .withArgs(
          PRODUCT_ID,
          CustodyStatus.Manufactured,
          CustodyStatus.FlaggedDiverted,
          admin.address,
          55n
        );

      // Manufacturer / Distributor cannot recover from FlaggedDiverted
      await expect(
        registry
          .connect(manufacturer)
          .updateCustodyStatus(PRODUCT_ID, CustodyStatus.InWarehouse, 0)
      ).to.be.revertedWithCustomError(registry, "AdminRequiredForDiversion");

      await expect(
        registry
          .connect(distributor)
          .updateCustodyStatus(PRODUCT_ID, CustodyStatus.AtPharmacy, 0)
      ).to.be.revertedWithCustomError(registry, "AdminRequiredForDiversion");
    });

    it("Admin can move any stage to any stage and recover from FlaggedDiverted", async function () {
      await registry.updateCustodyStatus(PRODUCT_ID, CustodyStatus.FlaggedDiverted, 1);
      await expect(
        registry.updateCustodyStatus(PRODUCT_ID, CustodyStatus.AtPharmacy, 2)
      )
        .to.emit(registry, "CustodyStatusUpdated")
        .withArgs(
          PRODUCT_ID,
          CustodyStatus.FlaggedDiverted,
          CustodyStatus.AtPharmacy,
          admin.address,
          2n
        );

      const [, product] = await registry.getProduct(PRODUCT_ID);
      expect(product.custodyStatus).to.equal(CustodyStatus.AtPharmacy);
    });

    it("REVERTS when updating custody on an unknown product ID", async function () {
      await expect(
        registry.updateCustodyStatus("NO-SUCH-ID", CustodyStatus.InWarehouse, 0)
      ).to.be.revertedWith("ProductRegistry: product not found");
    });

    it("REVERTS when a removed distributor or pharmacy tries to update custody", async function () {
      await registry
        .connect(manufacturer)
        .updateCustodyStatus(PRODUCT_ID, CustodyStatus.InWarehouse, 0);

      await registry.removeDistributor(distributor.address);
      await expect(
        registry
          .connect(distributor)
          .updateCustodyStatus(PRODUCT_ID, CustodyStatus.InTransit, 0)
      ).to.be.revertedWithCustomError(registry, "UnauthorizedCustodyRole");
    });
  });

  // ──────────────────────────────────────────────────────────────────────────
  // Structured Requests System (§4)
  // ──────────────────────────────────────────────────────────────────────────
  describe("Requests system", function () {
    const REQ_URI = "ipfs://QmRequestDetails";
    const NOTE_URI = "ipfs://QmAdminDecisionNote";

    beforeEach(async function () {
      await registry.approveManufacturer(manufacturer.address);
      await registry.approveDistributor(distributor.address);
      await registry.approvePharmacy(pharmacy.address);
      await registry.connect(manufacturer).registerProduct(PRODUCT_ID, METADATA_URI);
    });

    it("anyone (public) can create DiversionReport, GeneralComplaint, and ManufacturerApproval", async function () {
      const tx1 = await registry
        .connect(other)
        .createRequest(RequestType.DiversionReport, PRODUCT_ID, REQ_URI);
      const b1 = await ethers.provider.getBlock((await tx1.wait()).blockNumber);

      await expect(tx1)
        .to.emit(registry, "RequestCreated")
        .withArgs(
          1n,
          other.address,
          RequestType.DiversionReport,
          PRODUCT_ID,
          REQ_URI,
          RequestStatus.Open,
          BigInt(b1.timestamp)
        );

      await registry
        .connect(other)
        .createRequest(RequestType.GeneralComplaint, "", REQ_URI);
      await registry
        .connect(other)
        .createRequest(RequestType.ManufacturerApproval, "", REQ_URI);

      expect(await registry.getRequestCount()).to.equal(3n);

      const createdByOther = await registry.getRequestsByCreator(other.address);
      expect(createdByOther).to.have.lengthOf(3);
      expect(createdByOther[0].requestType).to.equal(RequestType.DiversionReport);
      expect(createdByOther[1].requestType).to.equal(RequestType.GeneralComplaint);
      expect(createdByOther[2].requestType).to.equal(RequestType.ManufacturerApproval);
      expect(createdByOther[0].status).to.equal(RequestStatus.Open);
    });

    it("creating a request NEVER changes product status or custody state", async function () {
      await registry
        .connect(other)
        .createRequest(RequestType.DiversionReport, PRODUCT_ID, REQ_URI);
      await registry
        .connect(manufacturer)
        .createRequest(RequestType.EmergencyRecall, PRODUCT_ID, REQ_URI);
      await registry
        .connect(pharmacy)
        .createRequest(RequestType.StatusChange, PRODUCT_ID, REQ_URI);

      const [, product] = await registry.getProduct(PRODUCT_ID);
      expect(product.registryStatus).to.equal(RegistryStatus.Registered);
      expect(product.riskStatus).to.equal(RiskStatus.None);
      expect(product.recallStatus).to.equal(RecallStatus.None);
      expect(product.custodyStatus).to.equal(CustodyStatus.Manufactured);
    });

    it("approved Manufacturer, Distributor, Pharmacy, and Admin can create StatusChange and CustodyUpdate; public cannot", async function () {
      await expect(
        registry
          .connect(other)
          .createRequest(RequestType.StatusChange, PRODUCT_ID, REQ_URI)
      )
        .to.be.revertedWithCustomError(registry, "UnauthorizedRequestType")
        .withArgs(other.address, RequestType.StatusChange);

      await expect(
        registry
          .connect(other)
          .createRequest(RequestType.CustodyUpdate, PRODUCT_ID, REQ_URI)
      )
        .to.be.revertedWithCustomError(registry, "UnauthorizedRequestType")
        .withArgs(other.address, RequestType.CustodyUpdate);

      await registry
        .connect(manufacturer)
        .createRequest(RequestType.StatusChange, PRODUCT_ID, REQ_URI);
      await registry
        .connect(distributor)
        .createRequest(RequestType.CustodyUpdate, PRODUCT_ID, REQ_URI);
      await registry
        .connect(pharmacy)
        .createRequest(RequestType.StatusChange, PRODUCT_ID, REQ_URI);
      await registry
        .connect(admin)
        .createRequest(RequestType.CustodyUpdate, PRODUCT_ID, REQ_URI);

      expect(await registry.getRequestCount()).to.equal(4n);
    });

    it("only Manufacturer or Admin can create EmergencyRecall; Distributor, Pharmacy, and Public cannot", async function () {
      await expect(
        registry
          .connect(distributor)
          .createRequest(RequestType.EmergencyRecall, PRODUCT_ID, REQ_URI)
      )
        .to.be.revertedWithCustomError(registry, "UnauthorizedRequestType")
        .withArgs(distributor.address, RequestType.EmergencyRecall);

      await expect(
        registry
          .connect(pharmacy)
          .createRequest(RequestType.EmergencyRecall, PRODUCT_ID, REQ_URI)
      )
        .to.be.revertedWithCustomError(registry, "UnauthorizedRequestType")
        .withArgs(pharmacy.address, RequestType.EmergencyRecall);

      await expect(
        registry
          .connect(other)
          .createRequest(RequestType.EmergencyRecall, PRODUCT_ID, REQ_URI)
      )
        .to.be.revertedWithCustomError(registry, "UnauthorizedRequestType")
        .withArgs(other.address, RequestType.EmergencyRecall);

      await registry
        .connect(manufacturer)
        .createRequest(RequestType.EmergencyRecall, PRODUCT_ID, REQ_URI);
      await registry
        .connect(admin)
        .createRequest(RequestType.EmergencyRecall, PRODUCT_ID, REQ_URI);

      expect(await registry.getRequestCount()).to.equal(2n);
    });

    it("enforces bounds on metadataURI and productId in createRequest", async function () {
      await expect(
        registry
          .connect(other)
          .createRequest(RequestType.GeneralComplaint, "", "")
      ).to.be.revertedWith("ProductRegistry: empty metadataURI");

      await expect(
        registry
          .connect(other)
          .createRequest(RequestType.DiversionReport, "A".repeat(257), REQ_URI)
      ).to.be.revertedWith("ProductRegistry: productId too long");

      await expect(
        registry
          .connect(other)
          .createRequest(RequestType.GeneralComplaint, "", "x".repeat(4097))
      ).to.be.revertedWith("ProductRegistry: metadataURI too long");
    });

    it("supports full lifecycle: Open → UnderReview → Approved → Executed", async function () {
      await registry
        .connect(other)
        .createRequest(RequestType.DiversionReport, PRODUCT_ID, REQ_URI);

      const tx1 = await registry.setRequestStatus(1n, RequestStatus.UnderReview, "");
      const b1 = await ethers.provider.getBlock((await tx1.wait()).blockNumber);
      await expect(tx1)
        .to.emit(registry, "RequestStatusChanged")
        .withArgs(
          1n,
          RequestStatus.Open,
          RequestStatus.UnderReview,
          admin.address,
          "",
          BigInt(b1.timestamp)
        );

      await registry.setRequestStatus(1n, RequestStatus.Approved, NOTE_URI);
      const tx3 = await registry.setRequestStatus(1n, RequestStatus.Executed, NOTE_URI);
      const b3 = await ethers.provider.getBlock((await tx3.wait()).blockNumber);
      await expect(tx3)
        .to.emit(registry, "RequestStatusChanged")
        .withArgs(
          1n,
          RequestStatus.Approved,
          RequestStatus.Executed,
          admin.address,
          NOTE_URI,
          BigInt(b3.timestamp)
        );

      const req = await registry.getRequest(1n);
      expect(req.status).to.equal(RequestStatus.Executed);
      expect(req.reviewer).to.equal(admin.address);
      expect(req.decisionNoteURI).to.equal(NOTE_URI);
    });

    it("supports Open → Rejected and Open → Approved → Executed", async function () {
      await registry
        .connect(other)
        .createRequest(RequestType.GeneralComplaint, "", REQ_URI);
      await registry.setRequestStatus(1n, RequestStatus.Rejected, NOTE_URI);
      expect((await registry.getRequest(1n)).status).to.equal(RequestStatus.Rejected);

      await registry
        .connect(pharmacy)
        .createRequest(RequestType.StatusChange, PRODUCT_ID, REQ_URI);
      await registry.setRequestStatus(2n, RequestStatus.Approved, "");
      await registry.setRequestStatus(2n, RequestStatus.Executed, NOTE_URI);
      expect((await registry.getRequest(2n)).status).to.equal(RequestStatus.Executed);
    });

    it("allows creator to cancel while Open, and blocks non-creator or non-Open cancel", async function () {
      await registry
        .connect(other)
        .createRequest(RequestType.GeneralComplaint, "", REQ_URI);

      await expect(registry.connect(pharmacy).cancelRequest(1n))
        .to.be.revertedWithCustomError(registry, "NotRequestCreator")
        .withArgs(pharmacy.address, other.address);

      const cancelTx = await registry.connect(other).cancelRequest(1n);
      const cancelBlock = await ethers.provider.getBlock(
        (await cancelTx.wait()).blockNumber
      );
      await expect(cancelTx)
        .to.emit(registry, "RequestStatusChanged")
        .withArgs(
          1n,
          RequestStatus.Open,
          RequestStatus.Cancelled,
          other.address,
          "",
          BigInt(cancelBlock.timestamp)
        );

      // Cannot cancel twice
      await expect(registry.connect(other).cancelRequest(1n))
        .to.be.revertedWithCustomError(registry, "InvalidRequestTransition")
        .withArgs(RequestStatus.Cancelled, RequestStatus.Cancelled);

      // Cannot cancel once UnderReview
      await registry
        .connect(other)
        .createRequest(RequestType.DiversionReport, PRODUCT_ID, REQ_URI);
      await registry.setRequestStatus(2n, RequestStatus.UnderReview, "");
      await expect(registry.connect(other).cancelRequest(2n))
        .to.be.revertedWithCustomError(registry, "InvalidRequestTransition")
        .withArgs(RequestStatus.UnderReview, RequestStatus.Cancelled);
    });

    it("REVERTS non-admin setRequestStatus and invalid lifecycle transitions", async function () {
      await registry
        .connect(other)
        .createRequest(RequestType.DiversionReport, PRODUCT_ID, REQ_URI);

      await expect(
        registry
          .connect(other)
          .setRequestStatus(1n, RequestStatus.UnderReview, "")
      ).to.be.revertedWith("ProductRegistry: caller is not admin");

      // Cannot jump directly Open → Executed without Approved
      await expect(
        registry.setRequestStatus(1n, RequestStatus.Executed, "")
      )
        .to.be.revertedWithCustomError(registry, "InvalidRequestTransition")
        .withArgs(RequestStatus.Open, RequestStatus.Executed);

      // Admin cannot set Cancelled via setRequestStatus
      await expect(
        registry.setRequestStatus(1n, RequestStatus.Cancelled, "")
      )
        .to.be.revertedWithCustomError(registry, "InvalidRequestTransition")
        .withArgs(RequestStatus.Open, RequestStatus.Cancelled);

      // UnderReview → cannot go back to Open or skip to Executed
      await registry.setRequestStatus(1n, RequestStatus.UnderReview, "");
      await expect(registry.setRequestStatus(1n, RequestStatus.Open, ""))
        .to.be.revertedWithCustomError(registry, "InvalidRequestTransition");
      await expect(registry.setRequestStatus(1n, RequestStatus.Executed, ""))
        .to.be.revertedWithCustomError(registry, "InvalidRequestTransition");

      // Approved → cannot transition to Rejected or UnderReview
      await registry.setRequestStatus(1n, RequestStatus.Approved, "");
      await expect(registry.setRequestStatus(1n, RequestStatus.Rejected, ""))
        .to.be.revertedWithCustomError(registry, "InvalidRequestTransition");

      // Executed is terminal
      await registry.setRequestStatus(1n, RequestStatus.Executed, "");
      await expect(registry.setRequestStatus(1n, RequestStatus.Approved, ""))
        .to.be.revertedWithCustomError(registry, "InvalidRequestTransition");
    });

    it("REVERTS on unknown request ID", async function () {
      await expect(registry.getRequest(0n))
        .to.be.revertedWithCustomError(registry, "RequestNotFound")
        .withArgs(0n);

      await expect(registry.getRequest(999n))
        .to.be.revertedWithCustomError(registry, "RequestNotFound")
        .withArgs(999n);

      await expect(
        registry.setRequestStatus(999n, RequestStatus.UnderReview, "")
      )
        .to.be.revertedWithCustomError(registry, "RequestNotFound")
        .withArgs(999n);

      await expect(registry.connect(other).cancelRequest(999n))
        .to.be.revertedWithCustomError(registry, "RequestNotFound")
        .withArgs(999n);
    });
  });
});
