# AI Grammar Checker for GNOME

Corrects your English and explains your mistakes, from the top bar of your Ubuntu or GNOME desktop.

![A corrected sentence with marks, reasons, another way to say it and a tip](docs/images/result.png)

- **See every change:** old words are crossed out, new words are bold.
- **Learn from it:** short, simple reasons, another way to say it, and a tip.
- **Works next to any app:** select text anywhere, open the popup and click **Use selected text**.
- **Free to use:** with a free key from Google Gemini, or free models from OpenRouter.
- **Private history:** saved only on your computer. You can delete it at any time.

## Install

You need GNOME 46 to 50, for example Ubuntu 24.04, 25.10 or 26.04. To check yours, run `gnome-shell --version`.

```bash
git clone https://github.com/bhupinder1151/gnome-ai-grammar-checker.git
cd gnome-ai-grammar-checker/ubuntu-extension
./install.sh
```

Then log out and log in again. If the icon does not show, run `gnome-extensions enable ai-grammar-checker@bhupinder1151.github.io`.

## Set up once (about 2 minutes)

<img src="docs/images/setup.png" alt="The first-time setup in the popup" width="400">

1. Click the icon in the top bar, or press `Super+Alt+G`.
2. Click **Get free key**, sign in and create a key.
3. Paste the key in the popup and click **Save and start**.

An API key is like a password that lets this extension use the AI service with your account. It is stored encrypted in your GNOME Keyring.

## Use it

1. Select text in any app and press `Super+Alt+G`.
2. Click **Use selected text**, or type or paste your text.
3. Press `Ctrl+Enter`.
4. Click **Copy** and paste the result back.

In **Settings** (the gear) you can change the shortcut, the AI service and model, the writing style, and whether mistakes are explained.

## Privacy

- Your text is sent only to the service you chose, and only when you click **Correct** or press `Ctrl+Enter`.
- With a free Gemini key, Google may use your text to improve its products. Most free OpenRouter models may store, train on or publish it. **Do not use free keys or free models for private or confidential text.**
- There is no tracking.

## For developers

```bash
cd ubuntu-extension
./tests/run.sh    # all tests in Docker; nothing is installed on your computer
./tests/app.sh    # try the extension in a window
./pack.sh         # build the package for extensions.gnome.org
```

See the [Developer Guide](ubuntu-extension/DEVELOPER_GUIDE.md) for where to change what, and [GNOME extension basics](ubuntu-extension/BASICS.md) if this is your first extension. Problems and ideas are welcome in [Issues](https://github.com/bhupinder1151/gnome-ai-grammar-checker/issues).

Made by Bhupinder Singh with the help of AI.

## Licence

[GPL-2.0-or-later](LICENSE)
