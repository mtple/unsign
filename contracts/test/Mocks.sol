// SPDX-License-Identifier: Apache-2.0
pragma solidity ^0.8.24;

import {IERC1271} from "@openzeppelin/contracts/interfaces/IERC1271.sol";
import {ECDSA} from "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";

/// @dev Test stand-in for an access NFT such as VOTE: token id = account id,
///      minted and burned by an operator, ownerOf reverts when there is no token.
contract MockAccessNft {
    mapping(uint256 => address) private _owners;

    error NoToken();

    function mint(address to, uint256 tokenId) external {
        _owners[tokenId] = to;
    }

    function burn(uint256 tokenId) external {
        delete _owners[tokenId];
    }

    function ownerOf(uint256 tokenId) external view returns (address owner) {
        owner = _owners[tokenId];
        if (owner == address(0)) revert NoToken();
    }
}

/// @dev Minimal smart wallet: a signature is valid if its owner made it.
contract MockSmartWallet is IERC1271 {
    address public immutable owner;

    constructor(address owner_) {
        owner = owner_;
    }

    function isValidSignature(bytes32 hash, bytes calldata sig) external view returns (bytes4) {
        return ECDSA.recover(hash, sig) == owner ? IERC1271.isValidSignature.selector : bytes4(0);
    }
}
