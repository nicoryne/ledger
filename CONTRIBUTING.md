# Contributing to Project Ledger

First off, thank you for considering contributing to Project Ledger! It's people like you that make the open-source community such an amazing place to learn, inspire, and create.

## Code of Conduct
By participating in this project, you are expected to uphold a welcoming, respectful, and collaborative environment.

## How Can I Contribute?

### 1. Reporting Bugs
If you find a bug, please check the existing issues to see if it has already been reported. If not, open a new issue. Please include:
- A clear and descriptive title.
- Steps to reproduce the bug.
- Expected vs. actual behavior.
- Your OS and hardware specifications (especially important for local LLM issues).

### 2. Suggesting Enhancements
We love new ideas! If you have a feature request:
- Open an issue describing the enhancement.
- Explain *why* this enhancement would be useful.
- If it involves a new local AI model or extraction engine, please provide links to the relevant documentation or HuggingFace repository.
- Make sure any new models fit into our 3-Tier architecture: Tier 1 (Edge/Fast), Tier 2 (Pro/Agents), Tier 3 (Ultra/Reasoning).

### 3. Submitting Pull Requests
1. Fork the repository and create your branch from `main`.
2. If you've added code that should be tested, add tests.
3. Ensure your code follows the existing style (editorial aesthetics, Tailwind v4 rules, standard Rust formatting). **NO EMOJIS ARE ALLOWED ANYWHERE IN THIS PROJECT**. Do not use emojis in the UI, code, or documentation.
4. Run `cargo fmt` and `cargo clippy` for backend changes.
5. Issue the pull request with a detailed description of your changes.

## Development Setup

To get your environment set up:
1. Ensure Node v18+ and Rust are installed.
2. Ensure Ollama is running.
3. Run `npm install` and `npm run tauri dev`.

Please keep pull requests focused. A PR should do one thing and do it well. If you have multiple unrelated changes, submit them as separate PRs.
