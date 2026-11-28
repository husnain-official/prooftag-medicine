// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/**
 * @title ProductRegistry
 * @notice Pharmaceutical product identity, custody & verification registry — ProofTag Medicine
 *         Deployed on Avalanche Fuji C-Chain (chainId 43113).
 *
 * STATUS MODEL:
 *   Registry : Registered | Revoked
 *   Risk     : None | Flagged | Cleared
 *   Recall   : None | Recalled | UnderInvestigation
 *   Custody  : Manufactured | InWarehouse | InTransit | AtPharmacy | Dispensed | FlaggedDiverted
 *
 * ROLES:
 *   admin        — deployer; manages roles, status dimensions, and any custody stage (including diversion)
 *   manufacturer — approved wallet; can registerProduct and move own Manufactured → InWarehouse / InTransit
 *   distributor  — approved wallet; can move InWarehouse ↔ InTransit and → AtPharmacy
 *   pharmacy     — approved wallet; can move AtPharmacy → Dispensed
 *   public       — anyone; can call getProduct and getRoles (views)
 */
contract ProductRegistry {
    // ─── Enums ────────────────────────────────────────────────────────────────

    enum RegistryStatus { Registered, Revoked }
    enum RiskStatus     { None, Flagged, Cleared }
    enum RecallStatus   { None, Recalled, UnderInvestigation }
    enum CustodyStatus {
        Manufactured,      // 0
        InWarehouse,       // 1
        InTransit,         // 2
        AtPharmacy,        // 3
        Dispensed,         // 4
        FlaggedDiverted    // 5
    }
    enum Role { Manufacturer, Distributor, Pharmacy }
    enum RequestType {
        StatusChange,         // 0
        CustodyUpdate,        // 1
        DiversionReport,      // 2
        GeneralComplaint,     // 3
        ManufacturerApproval, // 4
        EmergencyRecall       // 5
    }
    enum RequestStatus {
        Open,        // 0
        UnderReview, // 1
        Approved,    // 2
        Rejected,    // 3
        Executed,    // 4
        Cancelled    // 5
    }

    // ─── Custom Errors ────────────────────────────────────────────────────────

    error InvalidCustodyTransition(CustodyStatus currentStatus, CustodyStatus newStatus);
    error UnauthorizedCustodyRole(address actor, CustodyStatus currentStatus, CustodyStatus newStatus);
    error NotProductManufacturer(address actor, address registeredManufacturer);
    error AdminRequiredForDiversion(address actor, CustodyStatus currentStatus, CustodyStatus newStatus);
    error UnauthorizedRequestType(address actor, RequestType requestType);
    error RequestNotFound(uint256 requestId);
    error NotRequestCreator(address actor, address creator);
    error InvalidRequestTransition(RequestStatus currentStatus, RequestStatus newStatus);

    // ─── Structs ──────────────────────────────────────────────────────────────

    struct Product {
        string         productId;
        address        manufacturer;
        string         metadataURI;
        uint256        registeredAt;
        RegistryStatus registryStatus;
        RiskStatus     riskStatus;
        RecallStatus   recallStatus;
        CustodyStatus  custodyStatus;
    }

    struct Request {
        uint256       id;
        address       creator;
        RequestType   requestType;
        string        productId;
        string        metadataURI;
        RequestStatus status;
        address       reviewer;
        uint256       createdAt;
        uint256       updatedAt;
        string        decisionNoteURI;
    }

    // ─── State ────────────────────────────────────────────────────────────────

    uint256 public constant MAX_PRODUCT_ID_LENGTH = 256;
    uint256 public constant MAX_METADATA_URI_LENGTH = 4096;

    address public admin;

    mapping(address => bool)      private _approvedManufacturers;
    mapping(address => bool)      private _approvedDistributors;
    mapping(address => bool)      private _approvedPharmacies;
    mapping(string  => Product)   private _products;   // productId → Product
    mapping(string  => bool)      private _exists;      // productId → registered?
    uint256                       private _requestCount;
    mapping(uint256 => Request)   private _requests;
    mapping(address => uint256[]) private _requestsByCreator;

    // ─── Events ───────────────────────────────────────────────────────────────

    event ManufacturerApproved(address indexed manufacturer);
    event ManufacturerRemoved(address indexed manufacturer);
    event RoleUpdated(
        address indexed account,
        Role    indexed role,
        bool            enabled,
        address indexed actor
    );

    event ProductRegistered(
        string  indexed productId,
        address indexed manufacturer,
        string          metadataURI,
        uint256         registeredAt
    );

    event RegistryStatusUpdated(
        string         indexed productId,
        RegistryStatus         oldStatus,
        RegistryStatus         newStatus,
        address        indexed actor,
        uint256                relatedRequestId
    );
    event RiskStatusUpdated(
        string     indexed productId,
        RiskStatus         oldStatus,
        RiskStatus         newStatus,
        address    indexed actor,
        uint256            relatedRequestId
    );
    event RecallStatusUpdated(
        string       indexed productId,
        RecallStatus         oldStatus,
        RecallStatus         newStatus,
        address      indexed actor,
        uint256              relatedRequestId
    );
    event CustodyStatusUpdated(
        string        indexed productId,
        CustodyStatus         oldStatus,
        CustodyStatus         newStatus,
        address       indexed actor,
        uint256               relatedRequestId
    );

    event RequestCreated(
        uint256       indexed requestId,
        address       indexed actor,
        RequestType   indexed requestType,
        string                productId,
        string                metadataURI,
        RequestStatus         status,
        uint256               timestamp
    );

    event RequestStatusChanged(
        uint256       indexed requestId,
        RequestStatus         oldStatus,
        RequestStatus         newStatus,
        address       indexed actor,
        string                decisionNoteURI,
        uint256               timestamp
    );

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

    // ─── Admin: Role management ───────────────────────────────────────────────

    function _setRole(
        mapping(address => bool) storage roleMap,
        address account,
        Role role,
        bool enabled
    ) private {
        if (enabled) {
            require(account != address(0), "ProductRegistry: zero address");
        }
        roleMap[account] = enabled;
        emit RoleUpdated(account, role, enabled, msg.sender);
    }

    /// @notice Approve a wallet as an authorised manufacturer/importer.
    function approveManufacturer(address manufacturer) external onlyAdmin {
        _setRole(_approvedManufacturers, manufacturer, Role.Manufacturer, true);
        emit ManufacturerApproved(manufacturer);
    }

    /// @notice Revoke a manufacturer's approval.
    function removeManufacturer(address manufacturer) external onlyAdmin {
        _setRole(_approvedManufacturers, manufacturer, Role.Manufacturer, false);
        emit ManufacturerRemoved(manufacturer);
    }

    /// @notice Approve a wallet as an authorised distributor.
    function approveDistributor(address distributor) external onlyAdmin {
        _setRole(_approvedDistributors, distributor, Role.Distributor, true);
    }

    /// @notice Revoke a distributor's approval.
    function removeDistributor(address distributor) external onlyAdmin {
        _setRole(_approvedDistributors, distributor, Role.Distributor, false);
    }

    /// @notice Approve a wallet as an authorised pharmacy.
    function approvePharmacy(address pharmacy) external onlyAdmin {
        _setRole(_approvedPharmacies, pharmacy, Role.Pharmacy, true);
    }

    /// @notice Revoke a pharmacy's approval.
    function removePharmacy(address pharmacy) external onlyAdmin {
        _setRole(_approvedPharmacies, pharmacy, Role.Pharmacy, false);
    }

    /// @notice Check whether a wallet is an approved manufacturer.
    function isApprovedManufacturer(address manufacturer) external view returns (bool) {
        return _approvedManufacturers[manufacturer];
    }

    /// @notice Check whether a wallet is an approved distributor.
    function isApprovedDistributor(address distributor) external view returns (bool) {
        return _approvedDistributors[distributor];
    }

    /// @notice Check whether a wallet is an approved pharmacy.
    function isApprovedPharmacy(address pharmacy) external view returns (bool) {
        return _approvedPharmacies[pharmacy];
    }

    /// @notice Return all role flags for an address in a single view call.
    function getRoles(address account)
        external
        view
        returns (
            bool isAdmin,
            bool isManufacturer,
            bool isDistributor,
            bool isPharmacy
        )
    {
        isAdmin = (account == admin);
        isManufacturer = _approvedManufacturers[account];
        isDistributor = _approvedDistributors[account];
        isPharmacy = _approvedPharmacies[account];
    }

    // ─── Manufacturer: Product registration ──────────────────────────────────

    /**
     * @notice Register a unique medicine product/batch.
     * @param productId   Unique identifier (e.g. batch+serial string or hash).
     * @param metadataURI IPFS CID, HTTPS URL, or inline JSON data URI pointing to metadata.
     */
    function registerProduct(
        string calldata productId,
        string calldata metadataURI
    ) external onlyManufacturer {
        require(bytes(productId).length > 0, "ProductRegistry: empty productId");
        require(
            bytes(productId).length <= MAX_PRODUCT_ID_LENGTH,
            "ProductRegistry: productId too long"
        );
        require(bytes(metadataURI).length > 0, "ProductRegistry: empty metadataURI");
        require(
            bytes(metadataURI).length <= MAX_METADATA_URI_LENGTH,
            "ProductRegistry: metadataURI too long"
        );
        require(!_exists[productId], "ProductRegistry: product ID already registered");

        _products[productId] = Product({
            productId:      productId,
            manufacturer:   msg.sender,
            metadataURI:    metadataURI,
            registeredAt:   block.timestamp,
            registryStatus: RegistryStatus.Registered,
            riskStatus:     RiskStatus.None,
            recallStatus:   RecallStatus.None,
            custodyStatus:  CustodyStatus.Manufactured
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

    // ─── Custody stage management (§2.3 & §3) ────────────────────────────────

    /**
     * @notice Advance or update the supply-chain custody stage of a product.
     * @param productId        Unique product ID.
     * @param newStatus        Target CustodyStatus.
     * @param relatedRequestId Optional request ID triggering this update (0 if none).
     */
    function updateCustodyStatus(
        string calldata productId,
        CustodyStatus   newStatus,
        uint256         relatedRequestId
    ) external productExists(productId) {
        Product storage product = _products[productId];
        CustodyStatus current = product.custodyStatus;

        if (msg.sender != admin) {
            bool hasAnyRole = _approvedManufacturers[msg.sender] ||
                _approvedDistributors[msg.sender] ||
                _approvedPharmacies[msg.sender];
            if (!hasAnyRole) {
                revert UnauthorizedCustodyRole(msg.sender, current, newStatus);
            }

            if (
                current == CustodyStatus.FlaggedDiverted ||
                newStatus == CustodyStatus.FlaggedDiverted
            ) {
                revert AdminRequiredForDiversion(msg.sender, current, newStatus);
            }

            if (current == CustodyStatus.Manufactured) {
                if (
                    newStatus != CustodyStatus.InWarehouse &&
                    newStatus != CustodyStatus.InTransit
                ) {
                    revert InvalidCustodyTransition(current, newStatus);
                }
                if (!_approvedManufacturers[msg.sender]) {
                    revert UnauthorizedCustodyRole(msg.sender, current, newStatus);
                }
                if (msg.sender != product.manufacturer) {
                    revert NotProductManufacturer(msg.sender, product.manufacturer);
                }
            } else if (current == CustodyStatus.InWarehouse) {
                if (
                    newStatus != CustodyStatus.InTransit &&
                    newStatus != CustodyStatus.AtPharmacy
                ) {
                    revert InvalidCustodyTransition(current, newStatus);
                }
                if (!_approvedDistributors[msg.sender]) {
                    revert UnauthorizedCustodyRole(msg.sender, current, newStatus);
                }
            } else if (current == CustodyStatus.InTransit) {
                if (
                    newStatus != CustodyStatus.AtPharmacy &&
                    newStatus != CustodyStatus.InWarehouse
                ) {
                    revert InvalidCustodyTransition(current, newStatus);
                }
                if (!_approvedDistributors[msg.sender]) {
                    revert UnauthorizedCustodyRole(msg.sender, current, newStatus);
                }
            } else if (current == CustodyStatus.AtPharmacy) {
                if (newStatus != CustodyStatus.Dispensed) {
                    revert InvalidCustodyTransition(current, newStatus);
                }
                if (!_approvedPharmacies[msg.sender]) {
                    revert UnauthorizedCustodyRole(msg.sender, current, newStatus);
                }
            } else {
                // Dispensed has no non-admin outgoing transitions
                revert InvalidCustodyTransition(current, newStatus);
            }
        }

        product.custodyStatus = newStatus;
        emit CustodyStatusUpdated(productId, current, newStatus, msg.sender, relatedRequestId);
    }

    // ─── Admin: Status management (§5) ───────────────────────────────────────

    /// @notice Update the registry dimension (Registered ↔ Revoked).
    function updateRegistryStatus(
        string calldata productId,
        RegistryStatus  newStatus,
        uint256         relatedRequestId
    ) external onlyAdmin productExists(productId) {
        RegistryStatus oldStatus = _products[productId].registryStatus;
        _products[productId].registryStatus = newStatus;
        emit RegistryStatusUpdated(productId, oldStatus, newStatus, msg.sender, relatedRequestId);
    }

    /// @notice Update the risk/review dimension (None / Flagged / Cleared).
    function updateRiskStatus(
        string calldata productId,
        RiskStatus      newStatus,
        uint256         relatedRequestId
    ) external onlyAdmin productExists(productId) {
        RiskStatus oldStatus = _products[productId].riskStatus;
        _products[productId].riskStatus = newStatus;
        emit RiskStatusUpdated(productId, oldStatus, newStatus, msg.sender, relatedRequestId);
    }

    /// @notice Update the recall/safety dimension (None / Recalled / UnderInvestigation).
    function updateRecallStatus(
        string calldata productId,
        RecallStatus    newStatus,
        uint256         relatedRequestId
    ) external onlyAdmin productExists(productId) {
        RecallStatus oldStatus = _products[productId].recallStatus;
        _products[productId].recallStatus = newStatus;
        emit RecallStatusUpdated(productId, oldStatus, newStatus, msg.sender, relatedRequestId);
    }

    // ─── Structured Requests System (§4) ──────────────────────────────────────

    /**
     * @notice Submit a structured request or public report. Never mutates product state directly.
     * @param requestType Request category (controls who may submit).
     * @param productId   Related product ID (may be empty for ManufacturerApproval / GeneralComplaint).
     * @param metadataURI Off-chain / inline JSON URI describing details & evidence.
     */
    function createRequest(
        RequestType     requestType,
        string calldata productId,
        string calldata metadataURI
    ) external returns (uint256 requestId) {
        if (
            requestType == RequestType.StatusChange ||
            requestType == RequestType.CustodyUpdate
        ) {
            bool allowed = msg.sender == admin ||
                _approvedManufacturers[msg.sender] ||
                _approvedDistributors[msg.sender] ||
                _approvedPharmacies[msg.sender];
            if (!allowed) {
                revert UnauthorizedRequestType(msg.sender, requestType);
            }
        } else if (requestType == RequestType.EmergencyRecall) {
            bool allowed = msg.sender == admin || _approvedManufacturers[msg.sender];
            if (!allowed) {
                revert UnauthorizedRequestType(msg.sender, requestType);
            }
        }
        // DiversionReport, GeneralComplaint, ManufacturerApproval are open to everyone.

        require(
            bytes(productId).length <= MAX_PRODUCT_ID_LENGTH,
            "ProductRegistry: productId too long"
        );
        require(bytes(metadataURI).length > 0, "ProductRegistry: empty metadataURI");
        require(
            bytes(metadataURI).length <= MAX_METADATA_URI_LENGTH,
            "ProductRegistry: metadataURI too long"
        );

        requestId = ++_requestCount;
        _requests[requestId] = Request({
            id:              requestId,
            creator:         msg.sender,
            requestType:     requestType,
            productId:       productId,
            metadataURI:     metadataURI,
            status:          RequestStatus.Open,
            reviewer:        address(0),
            createdAt:       block.timestamp,
            updatedAt:       block.timestamp,
            decisionNoteURI: ""
        });
        _requestsByCreator[msg.sender].push(requestId);

        emit RequestCreated(
            requestId,
            msg.sender,
            requestType,
            productId,
            metadataURI,
            RequestStatus.Open,
            block.timestamp
        );
    }

    /**
     * @notice Advance a request's review/decision lifecycle (Admin only).
     *         Valid transitions:
     *           Open        -> UnderReview | Approved | Rejected
     *           UnderReview -> Approved | Rejected
     *           Approved    -> Executed
     */
    function setRequestStatus(
        uint256         requestId,
        RequestStatus   newStatus,
        string calldata decisionNoteURI
    ) external onlyAdmin {
        if (requestId == 0 || requestId > _requestCount) {
            revert RequestNotFound(requestId);
        }
        require(
            bytes(decisionNoteURI).length <= MAX_METADATA_URI_LENGTH,
            "ProductRegistry: decisionNoteURI too long"
        );

        Request storage req = _requests[requestId];
        RequestStatus oldStatus = req.status;

        bool validTransition = false;
        if (oldStatus == RequestStatus.Open) {
            validTransition = (newStatus == RequestStatus.UnderReview ||
                newStatus == RequestStatus.Approved ||
                newStatus == RequestStatus.Rejected);
        } else if (oldStatus == RequestStatus.UnderReview) {
            validTransition = (newStatus == RequestStatus.Approved ||
                newStatus == RequestStatus.Rejected);
        } else if (oldStatus == RequestStatus.Approved) {
            validTransition = (newStatus == RequestStatus.Executed);
        }

        if (!validTransition) {
            revert InvalidRequestTransition(oldStatus, newStatus);
        }

        req.status = newStatus;
        req.reviewer = msg.sender;
        req.updatedAt = block.timestamp;
        req.decisionNoteURI = decisionNoteURI;

        emit RequestStatusChanged(
            requestId,
            oldStatus,
            newStatus,
            msg.sender,
            decisionNoteURI,
            block.timestamp
        );
    }

    /// @notice Cancel a request (creator only, and only while status is Open).
    function cancelRequest(uint256 requestId) external {
        if (requestId == 0 || requestId > _requestCount) {
            revert RequestNotFound(requestId);
        }

        Request storage req = _requests[requestId];
        if (msg.sender != req.creator) {
            revert NotRequestCreator(msg.sender, req.creator);
        }
        if (req.status != RequestStatus.Open) {
            revert InvalidRequestTransition(req.status, RequestStatus.Cancelled);
        }

        req.status = RequestStatus.Cancelled;
        req.updatedAt = block.timestamp;

        emit RequestStatusChanged(
            requestId,
            RequestStatus.Open,
            RequestStatus.Cancelled,
            msg.sender,
            "",
            block.timestamp
        );
    }

    /// @notice Fetch a single request by ID.
    function getRequest(uint256 requestId) external view returns (Request memory) {
        if (requestId == 0 || requestId > _requestCount) {
            revert RequestNotFound(requestId);
        }
        return _requests[requestId];
    }

    /// @notice Total number of created requests (IDs are 1..getRequestCount()).
    function getRequestCount() external view returns (uint256) {
        return _requestCount;
    }

    /// @notice Fetch all requests created by a given address.
    function getRequestsByCreator(address creator) external view returns (Request[] memory) {
        uint256[] storage ids = _requestsByCreator[creator];
        Request[] memory result = new Request[](ids.length);
        for (uint256 i = 0; i < ids.length; i++) {
            result[i] = _requests[ids[i]];
        }
        return result;
    }
}
