// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/**
 * @title ProductRegistry
 * @notice Pharmaceutical product identity & verification registry — ProofTag Medicine
 *         Deployed on Avalanche Fuji C-Chain (chainId 43113).
 *
 * STATUS MODEL (Section 5 of spec):
 *   Registry  : Registered | Revoked
 *   Risk      : None | Flagged | Cleared
 *   Recall    : None | Recalled | UnderInvestigation
 *
 * ROLES:
 *   admin        — deployer; can approve/remove manufacturers, update any status
 *   manufacturer — approved wallet; can registerProduct
 *   public       — anyone; can call getProduct (view)
 */
contract ProductRegistry {
    // ─── Enums ────────────────────────────────────────────────────────────────

    enum RegistryStatus  { Registered, Revoked }
    enum RiskStatus      { None, Flagged, Cleared }
    enum RecallStatus    { None, Recalled, UnderInvestigation }

    // ─── Structs ──────────────────────────────────────────────────────────────

    struct Product {
        string        productId;
        address       manufacturer;
        string        metadataURI;
        uint256       registeredAt;
        RegistryStatus registryStatus;
        RiskStatus     riskStatus;
        RecallStatus   recallStatus;
    }

    // ─── State ────────────────────────────────────────────────────────────────

    address public admin;

    mapping(address => bool)   private _approvedManufacturers;
    mapping(string  => Product) private _products;   // productId → Product
    mapping(string  => bool)   private _exists;      // productId → registered?

    // ─── Events ───────────────────────────────────────────────────────────────

    event ManufacturerApproved(address indexed manufacturer);
    event ManufacturerRemoved(address indexed manufacturer);

    event ProductRegistered(
        string  indexed productId,
        address indexed manufacturer,
        string          metadataURI,
        uint256         registeredAt
    );

    event RegistryStatusUpdated(string indexed productId, RegistryStatus newStatus);
    event RiskStatusUpdated    (string indexed productId, RiskStatus     newStatus);
    event RecallStatusUpdated  (string indexed productId, RecallStatus   newStatus);

    // ─── Modifiers ────────────────────────────────────────────────────────────

    modifier onlyAdmin() {
        require(msg.sender == admin, "ProductRegistry: caller is not admin");
        _;
    }

    modifier onlyManufacturer() {
        require(_approvedManufacturers[msg.sender], "ProductRegistry: caller is not an approved manufacturer");
        _;
    }

    modifier productExists(string calldata productId) {
        require(_exists[productId], "ProductRegistry: product not found");
        _;
    }

    // ─── Constructor ──────────────────────────────────────────────────────────

    constructor() {
        admin = msg.sender;
    }

    // ─── Admin: Manufacturer management ──────────────────────────────────────

    /// @notice Approve a wallet as an authorised manufacturer/importer.
    function approveManufacturer(address manufacturer) external onlyAdmin {
        require(manufacturer != address(0), "ProductRegistry: zero address");
        _approvedManufacturers[manufacturer] = true;
        emit ManufacturerApproved(manufacturer);
    }

    /// @notice Revoke a manufacturer's approval.
    function removeManufacturer(address manufacturer) external onlyAdmin {
        _approvedManufacturers[manufacturer] = false;
        emit ManufacturerRemoved(manufacturer);
    }

    /// @notice Check whether a wallet is an approved manufacturer.
    function isApprovedManufacturer(address manufacturer) external view returns (bool) {
        return _approvedManufacturers[manufacturer];
    }

    // ─── Manufacturer: Product registration ──────────────────────────────────

    /**
     * @notice Register a unique medicine product/batch.
     * @param productId   Unique identifier (e.g. batch+serial string or hash).
     * @param metadataURI IPFS CID or HTTPS URL pointing to JSON metadata.
     *
     * Reverts if:
     *   - caller is not an approved manufacturer
     *   - productId has already been registered (duplicate rejection, §3)
     */
    function registerProduct(
        string calldata productId,
        string calldata metadataURI
    ) external onlyManufacturer {
        require(bytes(productId).length > 0, "ProductRegistry: empty productId");
        require(!_exists[productId], "ProductRegistry: product ID already registered");

        _products[productId] = Product({
            productId:       productId,
            manufacturer:    msg.sender,
            metadataURI:     metadataURI,
            registeredAt:    block.timestamp,
            registryStatus:  RegistryStatus.Registered,
            riskStatus:      RiskStatus.None,
            recallStatus:    RecallStatus.None
        });
        _exists[productId] = true;

        emit ProductRegistered(productId, msg.sender, metadataURI, block.timestamp);
    }

    // ─── Public: Read ─────────────────────────────────────────────────────────

    /**
     * @notice Fetch the full on-chain record for a product ID.
     * @return exists_      false when ID has never been registered.
     * @return product      Populated Product struct (empty/zero if not found).
     */
    function getProduct(string calldata productId)
        external
        view
        returns (bool exists_, Product memory product)
    {
        exists_ = _exists[productId];
        if (exists_) {
            product = _products[productId];
        }
    }

    // ─── Admin: Status management (§5) ───────────────────────────────────────

    /// @notice Update the registry dimension (Registered ↔ Revoked).
    function updateRegistryStatus(
        string calldata productId,
        RegistryStatus  newStatus
    ) external onlyAdmin productExists(productId) {
        _products[productId].registryStatus = newStatus;
        emit RegistryStatusUpdated(productId, newStatus);
    }

    /// @notice Update the risk/review dimension (None / Flagged / Cleared).
    function updateRiskStatus(
        string calldata productId,
        RiskStatus      newStatus
    ) external onlyAdmin productExists(productId) {
        _products[productId].riskStatus = newStatus;
        emit RiskStatusUpdated(productId, newStatus);
    }

    /// @notice Update the recall/safety dimension (None / Recalled / UnderInvestigation).
    function updateRecallStatus(
        string calldata productId,
        RecallStatus    newStatus
    ) external onlyAdmin productExists(productId) {
        _products[productId].recallStatus = newStatus;
        emit RecallStatusUpdated(productId, newStatus);
    }
}
