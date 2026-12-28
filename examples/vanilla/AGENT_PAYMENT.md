# Agent-prepared XRP Payment

Use this React preview with an agent that constructs XRPL payments, such as the [XRPL Payments Skill](https://xrpl.org/docs/agents/xrpl-payments-skill). Instruct the agent to prepare the intent and leave approval, signing and submission to the user's wallet.

Ask the agent for version 1 JSON on chain `xrpl:1`, with a classic destination, XRP amount in drops and optional numeric destination tag. Use the real Testnet destination when trying the flow.

```json
{"version":1,"chain":"xrpl:1","tx":{"TransactionType":"Payment","Destination":"rHb9CJAWyB4rj91VRWn96DkukG4bwdtyTh","Amount":"1250000"}}
```

Start the demo with `npm run dev:react`, select XRPL Testnet and connect your wallet. Open **Transaction JSON → Agent Payment**, paste the intent and select **Review payment**. Verify the account, destination, amount and tag. Select **Open wallet to confirm** and inspect the fee and transaction in your wallet.

Read the result for the transaction hash and status. If the outcome is unknown, look up the hash or the account's transaction history before trying again.
