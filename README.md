# wc-ghost

CLI WalletConnect ghost wallet. Pair with a dApp using any EVM address and chain — no private key required.

## Install

```sh
npm install
```

You'll also need a WalletConnect Cloud project ID (free): https://dashboard.walletconnect.com

## Usage

1. Open a dApp, click "Connect Wallet" → "WalletConnect", and copy the pairing URI (starts with `wc:`).
2. Run the CLI with the address you want to impersonate, the chain ID, and that URI:

```sh
WC_PROJECT_ID=your_project_id \
node src/index.js \
  --address 0xYourTargetAddress \
  --chain 1 \
  --uri "wc:abc123...@2?relay-protocol=irn&symKey=..."
```

The dApp will then see the connection as that address on the chosen chain.

## Options

| Flag | Description |
| --- | --- |
| `-a, --address` | EVM address to impersonate (`0x...`) |
| `-c, --chain` | EVM chain ID (e.g. `1`, `137`, `8453`) |
| `-u, --uri` | WalletConnect pairing URI |
| `-p, --project-id` | WalletConnect Cloud project ID (or set `WC_PROJECT_ID`) |
| `--name` | Wallet display name shown to the dApp |
| `--auto-sign` | Auto-respond to sign requests with a dummy 65-byte signature (will not verify) |
| `--methods` | Comma-separated EVM methods to advertise |
| `--events` | Comma-separated session events to advertise |

## Handling requests

When the dApp sends a `session_request`, the CLI prints the method and params, then prompts:

- **personal_sign / eth_sign / eth_signTypedData\***: paste a signature, or press enter to reject. Use `--auto-sign` to skip the prompt with a dummy signature.
- **eth_sendTransaction / eth_signTransaction**: paste a tx hash or signed-tx hex, or press enter to reject.
- **Other methods**: paste a JSON result, or press enter to reject.

`eth_accounts`, `eth_requestAccounts`, and `eth_chainId` are answered automatically from the CLI flags.

## Notes

- This is a read-only ghost wallet: it cannot produce real signatures or broadcast real transactions. Use it for inspection, UI testing, or to forward requests to a real signer of your own.
- Auto-signed responses are syntactically valid but will not recover to the impersonated address.
