# Security Policy

## Reporting a Vulnerability
If you discover a security vulnerability in **The Starlight Cartridge Club**, please report it responsibly to **kwizzlesurp10@gmail.com** rather than opening a public issue.

## Production Security Posture
- **Seller-Only Custody:** This service holds zero buyer wallet private keys (`wallet_configured: false`).
- **Settle-After-Validation:** Inputs are validated strictly against JSON Schema (`HTTP 422`) prior to x402 settlement so malformed requests never debit payers.
- **Replay & Retired-Payee Protection:** Spent authorizations are rejected with `HTTP 409 Conflict` (`TAP_CODE_ALREADY_PUNCHED`), and retired `payTo` hashes are blocked with `HTTP 403 Forbidden` (`BOOTH_RETIRED`).
- **PayTo Alignment:** Payment authorizations whose `to` field does not match the cabinet requirement are rejected with `HTTP 402` (`PAYTO_MISMATCH`) before settlement.
- **Amount floor:** When `authorization.value` is present, it must be `>=` the quoted micro-USD amount (`INSUFFICIENT_PAYMENT_AMOUNT`, `HTTP 402`) before facilitator verify/settle.
- **Abuse throttle:** Paid `POST /scc/*` routes apply a per-IP token bucket per instance (`HTTP 429`, `Retry-After`). Configure Vercel Firewall for global limits.
- **Persisted Room #402 Keystore:** Ed25519 and ECDSA P-256 signing keys for DSSE v1.0 attestation (`SCC-44`) and pass verification (`SCC-02`) are persisted with `0600` file permissions locally and injected as sensitive secrets in serverless production.
- **Demo Verifier Isolation:** Local test mode (`SCC_DEMO_MODE=true`) is disabled by default (`demo_mode: false` in production).
