# GNEX Grammar Assistant — Ubuntu (GNOME Shell) Extension

A native GNOME Shell 46 extension for Ubuntu 24.04 LTS that provides quick, AI-powered grammar and writing corrections with encrypted API key management and offline local history.

---

## Features

- 🚀 **Top Panel Quick Access**: Click the top panel icon or press your custom keyboard shortcut (default: `Super+Alt+G`) to open the chat interface.
- ⚡ **Gemini or OpenRouter**: Use your own Google Gemini key, or an OpenRouter key with free models. Each service has its own key and model.
- 🎓 **Explains Your Mistakes**: Shows why each change was made, more natural ways to say it and a short tip. You can turn this off.
- 💬 **Writing Style**: Simple, semi-formal workplace English, or keep your own tone.
- ⌨️ **Configurable Shortcut**: Change the global shortcut anytime in Preferences (e.g. `<Super><Alt>g`, `<Super>g`, `<Control><Alt>g`).
- 🔒 **Encrypted Keyring Storage**: API keys are securely encrypted using **GNOME Keyring** (`libsecret`) and never saved in plaintext.
- 📋 **One-Click Copy**: Extracted clean corrected text ready to paste with an instant "Copy" button.
- 📊 **Proofreader's Marks**: The correction replaces your text on the same sheet, with old words struck through and new words beside them. Hide the marks for a clean view.
- 🗄️ **Local & Private History**: Past queries and corrections are stored locally in `~/.local/share/grammar-assistant/history.json`.
- 🔌 **Extensible Multi-Provider Core**: Modular architecture that makes it easy to add another AI service.

---

## Quick Installation

Run the installation script:

```bash
cd ubuntu-extension
./install.sh
```

### Enable & Configure
1. Open the Preferences window:
   ```bash
   gnome-extensions prefs gnex-grammar-assistant@bhupinder1151.github.io
   ```
2. Choose a **Service**: Google Gemini or OpenRouter.
3. Paste your key from [Google AI Studio](https://aistudio.google.com/) or [OpenRouter](https://openrouter.ai/keys), then click **Save Key** (stored encrypted in GNOME Keyring).
4. Click **Test Key** to check that it works.

> **Privacy:** with free keys and free models, the AI company may keep your text and use it for training. Most free OpenRouter models may also publish it. Do not use them for private text.

---

## Usage

1. Click the text editor icon in the top right panel (or press `Super+Alt+G`).
2. Type or paste your unpolished text into the prompt field.
3. Press **`Ctrl+Enter`** or click **`Correct`**.
4. Review the marked changes and click **`Copy`** to copy the clean text, or **`Edit`** to go back to what you typed.
5. Click the **History** tab anytime to re-copy a past correction, or click one to see it with its marks.

---

## Try It and Test It in Docker

Nothing is installed on your computer.

```bash
./tests/app.sh    # open a small GNOME desktop in a window, with the extension running
./tests/run.sh    # run all tests; logs and screenshots go to tests/output
```

Put `OPENROUTER_API_KEY=...` in front of `./tests/app.sh` to start with OpenRouter set up.

---

## Documentation & Customization

For in-depth guides on editing components, testing locally, and packaging for release:
- 📘 **[Developer & Customization Guide](DEVELOPER_GUIDE.md)**: Visual breakdown of where and what to edit across every card, button, icon, and setting.
- 🔄 **Reloading**: Run `./reload.sh` to install your changes. Style changes show at once; JavaScript changes need a GNOME Shell restart.
- 📦 **Packaging**: Run `./pack.sh` to generate the `.shell-extension.zip` for the GNOME Extensions Store.
- 🛠️ **[Architecture & PRD](ARCHITECTURE_AND_PRD.md)**: System design and multi-provider architecture.
- 🧠 **[Gemini API Guide](GEMINI_API_GUIDE.md)**: Details on Gemini 3.x models, prompts, and credentials.

