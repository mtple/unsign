// SPDX-License-Identifier: Apache-2.0
pragma solidity ^0.8.24;

import {ERC721} from "@openzeppelin/contracts/token/ERC721/ERC721.sol";
import {EIP712} from "@openzeppelin/contracts/utils/cryptography/EIP712.sol";
import {SignatureChecker} from "@openzeppelin/contracts/utils/cryptography/SignatureChecker.sol";
import {Base64} from "@openzeppelin/contracts/utils/Base64.sol";
import {Strings} from "@openzeppelin/contracts/utils/Strings.sol";

interface IAccessNft {
    function ownerOf(uint256 tokenId) external view returns (address);
}

/// @title UndoRegistry
/// @notice A public, onchain counter-signature for social contracts that an app
///         made a condition of access.
///
///         Such a contract leaves an "access NFT" as proof of acceptance. The
///         Network School Farcaster client has two on Base, both non-transferable,
///         both numbered by Farcaster id and held by the wallet whose EIP-712
///         signature accepted:
///           VOTE  "Network School Farcaster client" 0x4ecfEd276c566AeB49Da1f3A888E8Dbb7263028D
///           VOTE2 "Network Code"                    0x7c94BAD60B8758A367EF615E141d497346e8c344
///
///         An Undo mirrors that exactly. It lives on the same chain, it is an
///         EIP-712 signature (or a direct call) from the very wallet that holds
///         the access NFT, it names the same NFT and token id, and it mints a
///         soulbound Undo NFT to that wallet. No operator vouches for anything:
///         the access NFT itself is the check.
///
///         An Undo targets the acceptance, not a version of the text. Neither
///         contract records onchain which terms a given account signed, and the
///         text has changed between signers, so the Undo covers whatever terms
///         that token stands for.
///
///         An Undo is a statement, not a switch. It does not burn the access NFT
///         or change what the app enforces; it puts the signer's dissent on the
///         same public record, with the same strength of proof, as the acceptance.
contract UndoRegistry is ERC721, EIP712 {
    using Strings for uint256;

    /// @notice The words every Undo signs. Shown in the wallet at signing time.
    string public constant STATEMENT =
        "I accepted this social contract only because it was required to keep using the app. "
        "This is my public, signed notice that I do not endorse it and do not stand behind that acceptance.";

    bytes32 public constant UNDO_TYPEHASH = keccak256(
        "Undo(address accessNft,uint256 tokenId,string statement,uint256 nonce,uint256 deadline)"
    );

    struct UndoRecord {
        address accessNft; // the NFT that records the acceptance being undone
        uint256 accessTokenId; // its token id (the Farcaster id, for VOTE and VOTE2)
        address signer; // holder of the access NFT at signing time
        uint64 timestamp;
    }

    /// @notice Undo token for an acceptance; 0 if it has not been undone.
    mapping(address accessNft => mapping(uint256 tokenId => uint256 undoTokenId)) public undoTokenOf;
    mapping(uint256 undoTokenId => UndoRecord) private _records;
    /// @notice Replay protection for relayed signatures, per signer.
    mapping(address signer => uint256) public nonces;
    /// @notice How many acceptances of a given contract are currently undone.
    mapping(address accessNft => uint256) public undoCount;

    uint256 private _nextTokenId = 1;

    event Undone(address indexed accessNft, uint256 indexed accessTokenId, uint256 indexed undoTokenId, address signer);
    event Retracted(address indexed accessNft, uint256 indexed accessTokenId, uint256 indexed undoTokenId);

    error NoAcceptanceOnRecord();
    error NotTheAcceptingWallet();
    error AlreadyUndone();
    error NothingToRetract();
    error SignatureExpired();
    error InvalidSignature();
    error Soulbound();

    constructor() ERC721("Undo Social Contract", "UNDO") EIP712("Undo Social Contract", "1") {}

    // ---------------------------------------------------------------- undo

    /// @notice Undo an acceptance, sent directly by the wallet holding the access NFT.
    function undo(address accessNft, uint256 tokenId) external returns (uint256) {
        if (_holderOf(accessNft, tokenId) != msg.sender) revert NotTheAcceptingWallet();
        return _undo(accessNft, tokenId, msg.sender);
    }

    /// @notice Undo an acceptance with an EIP-712 signature from the wallet holding
    ///         the access NFT. Anyone may submit it, so the signer needs no gas.
    function undoFor(address accessNft, uint256 tokenId, uint256 deadline, bytes calldata signature)
        external
        returns (uint256)
    {
        if (block.timestamp > deadline) revert SignatureExpired();
        address holder = _holderOf(accessNft, tokenId);
        bytes32 digest = undoDigest(accessNft, tokenId, nonces[holder]++, deadline);
        if (!SignatureChecker.isValidSignatureNow(holder, digest, signature)) revert InvalidSignature();
        return _undo(accessNft, tokenId, holder);
    }

    /// @notice Take an Undo back. Only the wallet that signed it can.
    function retract(address accessNft, uint256 tokenId) external {
        uint256 undoTokenId = undoTokenOf[accessNft][tokenId];
        if (undoTokenId == 0 || _records[undoTokenId].signer != msg.sender) revert NothingToRetract();
        delete undoTokenOf[accessNft][tokenId];
        delete _records[undoTokenId];
        undoCount[accessNft]--;
        _burn(undoTokenId);
        emit Retracted(accessNft, tokenId, undoTokenId);
    }

    function _undo(address accessNft, uint256 tokenId, address holder) private returns (uint256 undoTokenId) {
        if (undoTokenOf[accessNft][tokenId] != 0) revert AlreadyUndone();
        undoTokenId = _nextTokenId++;
        undoTokenOf[accessNft][tokenId] = undoTokenId;
        _records[undoTokenId] = UndoRecord(accessNft, tokenId, holder, uint64(block.timestamp));
        undoCount[accessNft]++;
        _mint(holder, undoTokenId);
        emit Undone(accessNft, tokenId, undoTokenId, holder);
    }

    function _holderOf(address accessNft, uint256 tokenId) private view returns (address holder) {
        if (accessNft.code.length == 0) revert NoAcceptanceOnRecord();
        try IAccessNft(accessNft).ownerOf(tokenId) returns (address h) {
            holder = h;
        } catch {
            revert NoAcceptanceOnRecord();
        }
        if (holder == address(0)) revert NoAcceptanceOnRecord();
    }

    // ------------------------------------------------------------- reading

    function isUndone(address accessNft, uint256 tokenId) external view returns (bool) {
        return undoTokenOf[accessNft][tokenId] != 0;
    }

    function undoRecord(uint256 undoTokenId) external view returns (UndoRecord memory) {
        _requireOwned(undoTokenId);
        return _records[undoTokenId];
    }

    /// @notice The EIP-712 digest the access NFT's holder signs for `undoFor`.
    function undoDigest(address accessNft, uint256 tokenId, uint256 nonce, uint256 deadline)
        public
        view
        returns (bytes32)
    {
        return _hashTypedDataV4(
            keccak256(abi.encode(UNDO_TYPEHASH, accessNft, tokenId, keccak256(bytes(STATEMENT)), nonce, deadline))
        );
    }

    // ----------------------------------------------------------- the token

    /// @dev Soulbound: an Undo can be minted and burned, never moved.
    function _update(address to, uint256 tokenId, address auth) internal override returns (address from) {
        from = super._update(to, tokenId, auth);
        if (from != address(0) && to != address(0)) revert Soulbound();
    }

    function tokenURI(uint256 undoTokenId) public view override returns (string memory) {
        _requireOwned(undoTokenId);
        UndoRecord memory r = _records[undoTokenId];
        string memory nft = Strings.toHexString(r.accessNft);
        string memory svg = string.concat(
            '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400">',
            '<rect width="400" height="400" fill="#111"/>',
            '<text x="32" y="120" fill="#fff" font-family="monospace" font-size="56">UNDO</text>',
            '<text x="32" y="180" fill="#fff" font-family="monospace" font-size="22">#',
            r.accessTokenId.toString(),
            '</text><text x="32" y="220" fill="#999" font-family="monospace" font-size="11">',
            nft,
            '</text><text x="32" y="340" fill="#999" font-family="monospace" font-size="14">signed under protest</text></svg>'
        );
        string memory json = string.concat(
            '{"name":"Undo #',
            undoTokenId.toString(),
            '","description":"',
            STATEMENT,
            '","image":"data:image/svg+xml;base64,',
            Base64.encode(bytes(svg)),
            '","attributes":[{"trait_type":"access NFT","value":"',
            nft,
            '"},{"trait_type":"access token id","value":"',
            r.accessTokenId.toString(),
            '"}]}'
        );
        return string.concat("data:application/json;base64,", Base64.encode(bytes(json)));
    }
}
