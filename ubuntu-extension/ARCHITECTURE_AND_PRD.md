# Architecture & Product Requirements Document (PRD)

> **Original design document.** The finished code differs in file names, interfaces, models and prompt. For how it works now, see the [Developer Guide](DEVELOPER_GUIDE.md).

## Project: Ubuntu GNEX Grammar Assistant Extension
**Repository Component**: `ubuntu-extension/`  
**Target Platform**: Ubuntu 24.04 LTS (GNOME Shell 46)  
**Status**: Initial Architecture & Design Phase  

---

## 1. Executive Summary & Goals

The **Ubuntu GNEX Grammar Assistant Extension** is a native GNOME desktop extension that provides instant, chat-driven grammar and writing corrections. 

### Core User Journey
1. The user clicks an indicator icon in the Ubuntu top panel (or triggers a global hotkey such as `Super+Alt+G`).
2. A sleek, distraction-free popup window opens with a chat-like interface.
3. The user pastes or types unpolished text into the prompt box and hits `Enter` or `Fix Grammar`.
4. The extension asynchronously queries an AI provider (initially **Google Gemini 1.5 Flash**) using securely stored credentials.
5. The corrected, grammatically sound text appears in the chat stream with an instant "Copy to Clipboard" button.
6. The interaction is recorded in a **local history panel**, enabling the user to browse, search, or re-copy past corrections without any external sync or cloud tracking.

---

## 2. Technical Stack & Dependencies

| Component | Technology | Rationale |
| :--- | :--- | :--- |
| **Host OS** | Ubuntu 24.04 LTS (Noble Numbat) | Standard enterprise LTS release |
| **Desktop Shell** | GNOME Shell 46 | Modern ESM architecture (`import` syntax) |
| **Language / Engine** | GJS (JavaScript / SpiderMonkey) | Official scripting language for GNOME Shell |
| **Popup UI Toolkit** | `St` (Shell Toolkit) & `Clutter` | Native, GPU-accelerated shell widgets |
| **Preferences UI** | `Adw` (Libadwaita 1) & `Gtk 4` | Follows GNOME Human Interface Guidelines |
| **Networking** | `Soup 3.0` (`gi://Soup?version=3.0`) | Non-blocking asynchronous HTTP/REST client |
| **Secret Storage** | `Secret` (`gi://Secret` / `libsecret`) | Hardware/Keyring-backed encrypted credentials |
| **Local Storage** | Local JSON Store (`Gio.File`) | Offline, privacy-first local chat storage |

---

## 3. Secure Credential Storage Architecture

### The Problem with Plaintext Configs
Normally, extensions store settings in `GSettings` (dconf) or JSON files in `~/.config/`. These are stored in **plain text**, which means any local script, backup, or inspection tool can read private API keys.

### The Solution: Native Encrypted Storage via `libsecret`
**Can we save the API key in encrypted form? YES.**  
On Ubuntu/GNOME, the recommended standard for password and API token security is the **Secret Service API**, accessed via **`libsecret`** (`gi://Secret`).

```
┌─────────────────────────────────────────────────────────────┐
│ Extension Preferences (prefs.js)                            │
│ User enters Gemini API Key into Adw.PasswordEntryRow        │
└──────────────────────────────┬──────────────────────────────┘
                               │ Secret.password_store(...)
                               ▼
┌─────────────────────────────────────────────────────────────┐
│ GNOME Keyring Daemon (Secret Service)                       │
│ Encrypted using AES with user's login keyring               │
│ (~/.local/share/keyrings/login.keyring)                     │
└──────────────────────────────┬──────────────────────────────┘
                               │ Secret.password_lookup(...) (in-memory only)
                               ▼
┌─────────────────────────────────────────────────────────────┐
│ Extension Runtime (extension.js / GeminiProvider)           │
│ Key used exclusively in transient memory during API call   │
└─────────────────────────────────────────────────────────────┘
```

#### Technical Implementation Details:
- **Schema Name**: `org.gnome.shell.extensions.grammar-assistant`
- **Attributes**: `{ "provider": "gemini", "account": "user-default" }`
- **Storage API**: `Secret.password_store()` (asynchronous)
- **Retrieval API**: `Secret.password_lookup()` (asynchronous, read only into RAM when making the request)
- **Deletion API**: `Secret.password_clear()` (when user resets their key)

---

## 4. Scalable Multi-Provider Architecture

Even though **Google Gemini** is the initial active provider, the extension is structured with an extensible **Provider Pattern** so additional AI engines (e.g. OpenAI ChatGPT, Anthropic Claude, DeepSeek, local Ollama) can be added with zero changes to the UI or history layers.

### Architecture Diagram

```
                             ┌───────────────────────┐
                             │    Chat UI (St)       │
                             │  (Input, Output,      │
                             │   History Viewer)     │
                             └──────────┬────────────┘
                                        │ Calls
                                        ▼
                             ┌───────────────────────┐
                             │  GrammarService       │
                             │  (Controller)         │
                             └──────────┬────────────┘
                                        │ Uses
                                        ▼
                             ┌───────────────────────┐
                             │   AIProviderFactory   │
                             └──────────┬────────────┘
                                        │ Instantiates
               ┌────────────────────────┼────────────────────────┐
               ▼                        ▼                        ▼
     ┌───────────────────┐    ┌───────────────────┐    ┌───────────────────┐
     │  GeminiProvider   │    │  OpenAIProvider   │    │  ClaudeProvider   │
     │     [ACTIVE]      │    │     [PLANNED]     │    │     [PLANNED]     │
     └─────────┬─────────┘    └─────────┬─────────┘    └─────────┬─────────┘
               │                        │                        │
               └────────────────────────┴────────────────────────┘
                                        │
                                        ▼
                             ┌───────────────────────┐
                             │  BaseAIProvider (ESM) │
                             │  + fixGrammar(text)   │
                             │  + validateKey(key)   │
                             └───────────────────────┘
```

### The Provider Interface
Every provider implements a common interface:

```javascript
export class BaseAIProvider {
    /**
     * Corrects grammar of the given input text.
     * @param {string} text - User prompt to fix.
     * @param {object} options - Optional parameters (tone, temperature, etc.)
     * @returns {Promise<string>} Corrected text.
     */
    async fixGrammar(text, options = {}) {
        throw new Error('fixGrammar() must be implemented by provider');
    }

    /**
     * Validates if the stored or provided API key is valid.
     * @param {string} apiKey
     * @returns {Promise<boolean>}
     */
    async validateApiKey(apiKey) {
        throw new Error('validateApiKey() must be implemented by provider');
    }
}
```

### Adding New Providers Later
To add a new provider (e.g. `DeepSeekProvider` or `ClaudeProvider`):
1. Create `providers/deepseek.js` extending `BaseAIProvider`.
2. Implement `fixGrammar` and the corresponding REST payload.
3. Register the provider in `providers/index.js`.
4. Add the provider option in the `prefs.js` dropdown menu.

---

## 5. Local Chat History Design

The history manager operates strictly offline on the user's machine to respect privacy.

### Storage Location
```text
~/.local/share/grammar-assistant/history.json
```

### Data Schema
```json
[
  {
    "id": "c1f7a049-51c3-4d43-85cb-cbba1a8d052d",
    "timestamp": 1741968000,
    "provider": "gemini",
    "model": "gemini-1.5-flash",
    "originalText": "She dont have no time for doing that work.",
    "correctedText": "She doesn't have time to do that work.",
    "notes": ""
  }
]
```

### Operations
- **Append**: Saves a new correction pair.
- **Fetch Recent**: Returns the last $N$ entries for display in the dropdown.
- **Delete Single**: Remove a specific record.
- **Clear All**: Purges the history file safely.

---

## 6. Development & Implementation Phases

1. **Phase 1: Project Scaffolding & Documentation** *(Current)*
   - Initialize extension directory structure and documentation.
   - Establish `metadata.json` for GNOME 46.
2. **Phase 2: Preferences & Secure Secret Storage**
   - Build `prefs.js` with Libadwaita.
   - Implement `SecretService` helper for encrypted keyring storage of the Gemini API key.
3. **Phase 3: Gemini API Integration (Libsoup 3.0)**
   - Implement `GeminiProvider` with asynchronous HTTP requests.
   - Craft tailored system prompt for grammar, spelling, and phrasing correction.
4. **Phase 4: Top Panel UI & Chat Interface**
   - Build `PanelMenu.Button` and expandable popup.
   - Add prompt input field, loading spinner, and copy-to-clipboard button.
   - Add history view tab/section.
5. **Phase 5: Packaging & Installation Script**
   - Provide automated build and install commands (`gnome-extensions pack`, `gnome-extensions install`).
