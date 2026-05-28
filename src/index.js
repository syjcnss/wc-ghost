#!/usr/bin/env node
import { Core } from "@walletconnect/core";
import { Web3Wallet } from "@walletconnect/web3wallet";
import { buildApprovedNamespaces, getSdkError } from "@walletconnect/utils";
import { Command } from "commander";
import chalk from "chalk";
import readline from "node:readline";

const program = new Command();

program
  .name("wc-ghost")
  .description("Haunt a dApp over WalletConnect v2 with any wallet address and chain — no private key required.")
  .requiredOption("-a, --address <address>", "EVM wallet address to impersonate (0x...)")
  .requiredOption("-c, --chain <chainId>", "EVM chain ID (e.g. 1 for mainnet, 137 for polygon)", (v) => parseInt(v, 10))
  .requiredOption("-u, --uri <wcUri>", "WalletConnect pairing URI (wc:...@2?...)")
  .option("-p, --project-id <id>", "WalletConnect Cloud project ID", process.env.WC_PROJECT_ID)
  .option("--name <name>", "Wallet display name shown to the dApp", "WC Ghost")
  .option("--auto-sign", "Auto-return a dummy 65-byte signature for personal_sign / eth_sign / eth_signTypedData_v4 requests")
  .option("--methods <list>", "Comma-separated EVM methods to advertise", "eth_sendTransaction,eth_signTransaction,eth_sign,personal_sign,eth_signTypedData,eth_signTypedData_v4")
  .option("--events <list>", "Comma-separated session events to advertise", "chainChanged,accountsChanged")
  .parse(process.argv);

const opts = program.opts();

if (!/^0x[0-9a-fA-F]{40}$/.test(opts.address)) {
  console.error(chalk.red("✖ --address must be a 0x-prefixed 40-hex-char EVM address"));
  process.exit(1);
}
if (!Number.isFinite(opts.chain) || opts.chain <= 0) {
  console.error(chalk.red("✖ --chain must be a positive integer"));
  process.exit(1);
}
if (!opts.uri.startsWith("wc:")) {
  console.error(chalk.red('✖ --uri must start with "wc:"'));
  process.exit(1);
}
if (!opts.projectId) {
  console.error(chalk.red("✖ Missing WalletConnect Cloud project ID. Pass --project-id or set WC_PROJECT_ID."));
  console.error(chalk.dim("  Register a project at https://cloud.walletconnect.com to get one (free)."));
  process.exit(1);
}

const chainNs = `eip155:${opts.chain}`;
const account = `${chainNs}:${opts.address}`;
const methods = opts.methods.split(",").map((s) => s.trim()).filter(Boolean);
const events = opts.events.split(",").map((s) => s.trim()).filter(Boolean);

const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
const ask = (q) => new Promise((res) => rl.question(q, (a) => res(a.trim())));

function banner() {
  console.log(chalk.cyan.bold("\n  wc-ghost"));
  console.log(chalk.dim("  ─────────────────────────────────────────"));
  console.log(`  ${chalk.dim("address:")} ${chalk.yellow(opts.address)}`);
  console.log(`  ${chalk.dim("chain:  ")} ${chalk.yellow(chainNs)}`);
  console.log(`  ${chalk.dim("methods:")} ${chalk.gray(methods.join(", "))}`);
  console.log(chalk.dim("  ─────────────────────────────────────────\n"));
}

function dummySignature() {
  // 65-byte ECDSA-shaped signature (r ‖ s ‖ v). Will not verify — for inspection only.
  return "0x" + "11".repeat(32) + "22".repeat(32) + "1b";
}

async function main() {
  banner();

  const core = new Core({ projectId: opts.projectId });
  const wallet = await Web3Wallet.init({
    core,
    metadata: {
      name: opts.name,
      description: "wc-ghost — CLI WalletConnect ghost wallet",
      url: "https://localhost",
      icons: [],
    },
  });

  wallet.on("session_proposal", async (proposal) => {
    const { id, params } = proposal;
    const dapp = params.proposer.metadata;
    console.log(chalk.green("◆ session_proposal"), chalk.dim(`id=${id}`));
    console.log(`  ${chalk.dim("from:")} ${dapp.name} ${chalk.dim(`(${dapp.url})`)}`);
    console.log(`  ${chalk.dim("required:")} ${JSON.stringify(params.requiredNamespaces)}`);
    if (Object.keys(params.optionalNamespaces || {}).length) {
      console.log(`  ${chalk.dim("optional:")} ${JSON.stringify(params.optionalNamespaces)}`);
    }

    try {
      const approvedNamespaces = buildApprovedNamespaces({
        proposal: params,
        supportedNamespaces: {
          eip155: {
            chains: [chainNs],
            methods,
            events,
            accounts: [account],
          },
        },
      });
      const session = await wallet.approveSession({ id, namespaces: approvedNamespaces });
      console.log(chalk.green("✔ session approved"), chalk.dim(`topic=${session.topic}`));
    } catch (e) {
      console.error(chalk.red("✖ failed to approve session:"), e.message);
      await wallet.rejectSession({ id, reason: getSdkError("USER_REJECTED") });
    }
  });

  wallet.on("session_request", async (event) => {
    const { topic, params, id } = event;
    const { request, chainId } = params;
    console.log(chalk.magenta("\n◆ session_request"), chalk.dim(`id=${id} chain=${chainId}`));
    console.log(`  ${chalk.dim("method:")} ${chalk.yellow(request.method)}`);
    console.log(`  ${chalk.dim("params:")} ${JSON.stringify(request.params, null, 2).split("\n").join("\n          ")}`);

    let result;
    let error;

    switch (request.method) {
      case "eth_accounts":
      case "eth_requestAccounts":
        result = [opts.address];
        break;
      case "eth_chainId":
        result = "0x" + opts.chain.toString(16);
        break;
      case "personal_sign":
      case "eth_sign":
      case "eth_signTypedData":
      case "eth_signTypedData_v3":
      case "eth_signTypedData_v4":
        if (opts.autoSign) {
          result = dummySignature();
          console.log(chalk.yellow("  ↳ auto-signed with dummy signature (will not verify)"));
        } else {
          const ans = await ask(chalk.cyan("  paste signature (0x...) or press enter to reject: "));
          if (ans && ans.startsWith("0x")) result = ans;
          else error = getSdkError("USER_REJECTED");
        }
        break;
      case "eth_sendTransaction":
      case "eth_signTransaction": {
        const ans = await ask(chalk.cyan("  paste tx hash / signed-tx (0x...) or press enter to reject: "));
        if (ans && ans.startsWith("0x")) result = ans;
        else error = getSdkError("USER_REJECTED");
        break;
      }
      default: {
        const ans = await ask(chalk.cyan("  paste JSON result, or press enter to reject: "));
        if (ans) {
          try { result = JSON.parse(ans); } catch { result = ans; }
        } else {
          error = getSdkError("USER_REJECTED");
        }
      }
    }

    const response = error
      ? { id, jsonrpc: "2.0", error }
      : { id, jsonrpc: "2.0", result };
    await wallet.respondSessionRequest({ topic, response });
    console.log(error ? chalk.red("  ✖ rejected") : chalk.green("  ✔ responded"));
  });

  wallet.on("session_delete", ({ topic }) => {
    console.log(chalk.dim(`◆ session_delete topic=${topic}`));
  });

  console.log(chalk.dim("pairing..."));
  await wallet.pair({ uri: opts.uri });
  console.log(chalk.dim("paired — waiting for session_proposal (Ctrl-C to quit)\n"));
}

main().catch((e) => {
  console.error(chalk.red("fatal:"), e);
  process.exit(1);
});
