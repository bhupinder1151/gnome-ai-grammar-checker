# AGENTS.MD — Grammar Assistant Repository Guide

> **Note for AI Agents**: This document serves as the central context and operational guide for any AI agent assisting in this repository.

---

## 1. Project Overview

**Grammar Assistant** is an AI-powered writing companion designed to provide seamless, fast, and accurate grammar corrections and writing enhancements.

### Core Workflow
1. **User Input**: The user enters text or a prompt through a minimalist, chat-like interface.
2. **AI Processing**: The text is sent via a secure API request to an LLM provider (OpenRouter by default; Gemini, OpenAI, Claude, Groq, Mistral or a custom service).
3. **Grammar Correction**: The AI fixes grammar, spelling, punctuation, and flow while preserving the user's intent.
4. **Response Delivery**: The corrected prompt/text is returned and displayed in the chat interface.
5. **Local Chat History**: Conversations and past queries are retained locally on the user's device, isolated by environment (extension, web, app).

---

## 2. Monorepo Structure

This repository acts as the central hub for all Grammar Assistant platforms:

```text
gnex-grammar-assistant/
├── agents.md               # Instructions and context for AI agents
├── README.md               # General user & developer documentation
├── ubuntu-extension/       # [CURRENT FOCUS] Ubuntu / GNOME Shell extension
├── website/                # Web application version
└── app/                    # Standalone desktop/mobile application
```

---

## 3. Current Focus: Ubuntu Extension

> **Active Development Priority**: We are currently building the **Ubuntu Extension** (`ubuntu-extension/`).

### Target Features & Architecture
- **Chat-like Interface**:
  - Compact, accessible interface directly integrated into the Ubuntu desktop (e.g., GNOME top panel, popup menu, or quick toggle overlay).
  - Clean input field with quick submission (Enter or hotkey).
- **API Integration**:
  - Direct communication with LLM APIs (see `ubuntu-extension/lib/providers/`).
  - Formulated prompts designed specifically for grammar and readability fixes.
- **Secure Credential Storage**:
  - API keys and tokens must **never** be hardcoded or logged.
  - Integration with Linux system keyrings (e.g., `Secret Service API`, `libsecret`, or securely permissioned local config files).
- **Local History Management**:
  - Store chat entries and corrections locally on the Ubuntu host system (e.g., via SQLite, JSON files in `~/.local/share/` or `~/.config/`).
  - History remains strictly offline and private to the local environment.

---

## 4. Key Engineering & Security Guidelines

1. **Security & Secrets**:
   - Never commit API keys, secrets, or credential tokens.
   - Always provide instructions or UI for users to securely supply their own API key.
2. **Platform Independence of Local Data**:
   - Each client (`ubuntu-extension`, `website`, `app`) manages its own local storage storage layer suited to its platform (e.g., local storage/IndexedDB for Web, keyring/local directory for Ubuntu).
3. **Code Style & Modularity**:
   - Keep API calling logic, UI rendering, and storage mechanisms separated.
   - Provide clear setup, installation, and debugging steps in each subfolder.
