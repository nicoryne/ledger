# Security Policy

Project Ledger prioritizes user privacy and data security above all else. Because the application is designed to be entirely "offline-first," the vast majority of traditional web vulnerabilities do not apply.

## Our Security Philosophy

1. **Local-First Processing**: Project Ledger does not send your chats, files, emails, or voice data to any remote cloud servers. All AI inference, transcription, and vector embedding happens physically on your machine's hardware.
2. **No Telemetry**: We do not track your usage, collect analytical data, or phone home.
3. **OS-Level Credential Encryption**: Email passwords and OAuth Access/Refresh tokens are never stored in plaintext. They are passed directly into your operating system's native secure credential manager (Windows Credential Manager / macOS Keychain) using the `keyring` crate.
4. **CSRF Protection**: The local loopback server utilized during the OAuth flow generates and strictly verifies a cryptographically secure `state` parameter to prevent Cross-Site Request Forgery (CSRF).
5. **Bring Your Own Inbox (BYOI)**: Email processing occurs strictly between your local client and your designated provider. We do not proxy, store, or intercept your credentials.

## Reporting a Vulnerability

While Ledger runs locally, vulnerabilities in the local webview, Tauri backend, or third-party crates/packages can still arise. 

If you discover a security vulnerability within Project Ledger, please do not disclose it publicly. Instead, please report it via email to RYNE.DEV (the maintainer).

**Please include the following in your report:**
- A detailed description of the vulnerability.
- Steps to reproduce the issue.
- The operating system and environment details.

We will endeavor to respond to your report within 48 hours and work with you to patch the vulnerability as quickly as possible.

## Supported Versions

Currently, only the `main` branch (latest release) receives security updates. If you are running an outdated version or fork, please pull the latest changes before submitting a report.

| Version | Supported          |
| ------- | ------------------ |
| v0.1.x  | Yes                |
| < v0.1  | No                 |
