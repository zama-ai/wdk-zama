// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity 0.8.27;

// Deploys the token world the e2e suite runs against, on top of the cleartext FHEVM host stack.
// Built inside a checkout of zama-ai/sdk (see ../build-state.sh), which provides the imports.

import {Script} from "forge-std/Script.sol";
import {TestERC20} from "../src/mocks/Erc20Mintable.sol";
import {TestERC1363} from "../src/mocks/Erc1363Mintable.sol";
import {ConfidentialWrapper} from "protocol-apps-wrapper/contracts/confidential-wrapper/contracts/ConfidentialWrapper.sol";
import {ConfidentialWrapperV3} from
    "protocol-apps-wrapper/contracts/confidential-wrapper/contracts/upgrades/ConfidentialWrapperV3.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {ERC1967Proxy} from "@openzeppelin/contracts/proxy/ERC1967/ERC1967Proxy.sol";
import {ConfidentialTokenWrappersRegistry} from
    "protocol-apps-registry/contracts/confidential-token-wrappers-registry/contracts/ConfidentialTokenWrappersRegistry.sol";

contract DeployWorld is Script {
    function run() external {
        vm.startBroadcast();

        // The implementation live on mainnet and Sepolia.
        ConfidentialWrapperV3 impl = new ConfidentialWrapperV3();

        // USDT: 6 decimals, plain ERC-20, so a shield takes approve + wrap.
        TestERC20 usdt = new TestERC20("Tether USD", "USDT", 6);
        ConfidentialWrapperV3 cusdt = _wrapper(address(impl), "Confidential Tether USD", "cUSDT", usdt);

        // ERC-1363 token: a shield takes one transferAndCall.
        TestERC1363 erc1363 = new TestERC1363("ERC1363 Token", "TK1363", 6);
        ConfidentialWrapperV3 cerc1363 = _wrapper(address(impl), "Confidential ERC1363 Token", "cTK1363", IERC20(address(erc1363)));

        // 18 decimals: the wrapper keeps 6, so its rate is 10^12.
        TestERC20 dai = new TestERC20("Dai Stablecoin", "DAI", 18);
        ConfidentialWrapperV3 cdai = _wrapper(address(impl), "Confidential Dai", "cDAI", dai);

        // Registry: USDT and the ERC-1363 token are registered, DAI is not.
        ConfidentialTokenWrappersRegistry registryImpl = new ConfidentialTokenWrappersRegistry();
        ConfidentialTokenWrappersRegistry registry = ConfidentialTokenWrappersRegistry(
            payable(address(new ERC1967Proxy(address(registryImpl), abi.encodeCall(ConfidentialTokenWrappersRegistry.initialize, (msg.sender)))))
        );
        registry.registerConfidentialToken(address(usdt), address(cusdt));
        registry.registerConfidentialToken(address(erc1363), address(cerc1363));

        // V3 storage, so the owner-controlled denylist is active.
        cusdt.reinitializeV3(new address[](0), bytes4(0), false);
        cerc1363.reinitializeV3(new address[](0), bytes4(0), false);
        cdai.reinitializeV3(new address[](0), bytes4(0), false);

        vm.stopBroadcast();

        string memory json = "deployments";
        vm.serializeAddress(json, "owner", msg.sender);
        vm.serializeAddress(json, "usdt", address(usdt));
        vm.serializeAddress(json, "cusdt", address(cusdt));
        vm.serializeAddress(json, "erc1363", address(erc1363));
        vm.serializeAddress(json, "cerc1363", address(cerc1363));
        vm.serializeAddress(json, "dai", address(dai));
        vm.serializeAddress(json, "cdai", address(cdai));
        string memory out = vm.serializeAddress(json, "registry", address(registry));
        vm.writeJson(out, vm.envString("DEPLOYMENTS_OUT"));
    }

    function _wrapper(address impl, string memory name, string memory symbol, IERC20 underlying)
        internal
        returns (ConfidentialWrapperV3)
    {
        string memory uri = string.concat("data:application/json;utf8,", '{"name":"', name, '","symbol":"', symbol, '"}');
        bytes memory init = abi.encodeCall(ConfidentialWrapper.initialize, (name, symbol, uri, underlying, msg.sender));
        return ConfidentialWrapperV3(payable(address(new ERC1967Proxy(impl, init))));
    }
}
