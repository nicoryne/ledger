# Project Ledger
By RYNE.DEV

**Project Ledger** is a next-generation, offline-first personal AI workspace. Built with privacy, speed, and aesthetics at its core, it brings the power of massive language models, semantic vector search, voice processing, and Optical Character Recognition (OCR) directly to your local machine.

No cloud. No subscriptions. No telemetry. Your data never leaves your device.

![Ledger Interface](docs/screenshot.png) *(Placeholder for screenshot)*

## Features

- **3-Tier Local AI Architecture**: Chat with locally hosted LLMs (powered by Ollama) seamlessly.
  - **Tier 1 (Edge - gemma2:2b)**: Lightning fast, pure text inference for instantaneous brainstorming.
  - **Tier 2 (Pro - llama3.2:3b)**: The daily driver. Fast with full agentic tool access (RAG, Web Search, Email processing).
  - **Tier 3 (Ultra - gemma3:12b)**: Heavy-duty reasoning for complex architectural or analytical queries.
- **Deep Think Pipeline**: Toggle the Deep Think engine to have the AI autonomously Draft, Critique, and Revise its own answers before showing you the final result.
- **Web Search Integration**: The agent dynamically fetches real-time internet data via DuckDuckGo Lite when asked about current events or public knowledge, ensuring up-to-date responses.
- **Semantic Vector Memory**: A fully local vector database (LanceDB) acts as the AI's long-term memory. It seamlessly indexes conversations, emails, and documents.
- **Universal File Viewer & OCR**: Drag and drop Spreadsheets (.csv, .xlsx), PDFs, Word Documents (.docx), and Images. If a PDF or image lacks text layers, the local Tesseract.js WebWorker will dynamically spin up and OCR the document before embedding it into the AI's memory.
- **Google Drive Integration**: Connect your Google Workspace via secure OAuth to instantly browse your Drive. Proprietary Google Docs and Google Sheets are automatically converted to standard formats on the fly and downloaded to local cache for offline reading and instant RAG memory embedding.
- **Contextual Email Drafting Engine**: Connect your Gmail inbox via OAuth to poll for emails. The auto-drafter performs a semantic vector search across your history to pull your past emails, documents, and transcripts, feeding them into a "Mega-Prompt" so the AI clones your exact tone and context when drafting replies.
- **Local Voice Transcription**: Speak directly to the AI. Your voice is transcribed locally using a background WebWorker running Whisper via Transformers.js.
- **Customizable Persona**: Define exactly how the AI should behave, speak, and format its responses. Strict prompt engineering ensures the AI never breaks character.
- **Real-time AI Inspector**: Pop open the right-hand split pane to watch the AI's internal pipeline execute in real-time. See exactly what memories it retrieves or tools it executes.

## Architecture & Tech Stack

Ledger is built as a high-performance desktop application using:
- **Tauri v2** (Rust) for the secure, lightweight desktop runtime.
- **React + Vite + TypeScript** for a blisteringly fast frontend.
- **Tailwind CSS v4** for a bespoke, premium editorial dark/light mode aesthetic.
- **Ollama** for managing and running local LLMs.
- **LanceDB** for embedded semantic vector search.
- **Transformers.js & Tesseract.js** for local machine learning tasks (Voice & OCR) directly in the browser layer.

## Security Features

- **Zero-Trust Token Storage**: OAuth tokens and passwords are never saved in plaintext files. They are encrypted and piped directly into your OS's native secure credential manager (Windows Credential Manager / macOS Keychain) via the `keyring` Rust crate.
- **CSRF Protected OAuth**: The local loopback server uses strict cryptographically secure `state` parameter verification during the Google Workspace login flow to completely neutralize cross-site request forgery attacks.

## Getting Started

### Prerequisites
- [Node.js](https://nodejs.org/) (v18+)
- [Rust](https://rustup.rs/)
- [Ollama](https://ollama.com/) (Must be installed and running locally)
- At least 16GB of RAM (Recommended 32GB for Ultra Mode LLMs).

### Installation

1. Clone the repository:
   ```bash
   git clone https://github.com/yourusername/project-ledger.git
   cd project-ledger
   ```

2. Install dependencies:
   ```bash
   npm install
   ```

3. Start the development server:
   ```bash
   npm run tauri dev
   ```

## Documentation

- [SECURITY.md](SECURITY.md) - Security and vulnerability reporting.
- [CONTRIBUTING.md](CONTRIBUTING.md) - Guidelines for contributing to the project.
- [TERMS.md](TERMS.md) - Terms of Service and usage limitations.
- [LICENSE](LICENSE) - Project licensing and liability protections.
