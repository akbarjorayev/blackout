<p align="center"><img src="public/icons/icon-128.png" width="88" alt="Blackout logo"></p>

<h1 align="center">Blackout</h1>

<p align="center"><b>Ask AI anything. Keep the details to yourself.</b><br>
A Chrome extension that masks your private details before a prompt reaches Gemini, ChatGPT or Claude, checks them on your own device with Gemini Nano, and puts them back in the answer, only on your screen.</p>

<p align="center">Built for <b>#BuildHybridAI 2026</b> · Platform: <b>Web (Chrome)</b> · Firebase AI Logic + Gemini Nano · Apache-2.0</p>

---

## Why

People paste everything into AI chatbots: *"here's my info, write me a cover letter"*, followed by a passport number, a phone number, a home address, a salary, sometimes a client's data from work. Once it's sent, it sits on someone else's servers, in logs and possibly in training data.

Tools that stop this (DLP products) are built for companies, cost money, and most of them **send your text to their own cloud to check it**. That's the problem they claim to solve.

**Checking a prompt for private data has to happen on the device.** You can't ask a cloud model "is this a passport number?" without sending it the passport number. That's what Gemini Nano in Chrome makes possible, and it's why Blackout exists.

## What it does

1. You type or paste into Gemini, ChatGPT or Claude as usual.
2. While you type, Blackout checks the prompt **on your computer**: an instant pattern layer plus Gemini Nano.
3. When you press Send and something private is in the prompt, a small panel lists it. You choose what to hide (everything is ticked by default) and pick:
   - **Mask & send**: each value becomes a placeholder such as `[PHONE_1]` or `[PASSPORT_1]`. The chatbot never sees the real value.
   - **Rewrite safely**: the *already masked* prompt is reworded by a cloud Gemini model so it gives away less (age, employer, city), then you send that.
   - **Send original**: two clicks, on purpose.
4. When the answer comes back ("Dear [PERSON_NAME_1], …"), Blackout **puts the real values back locally** and highlights them, so the reply reads normally. The mapping lives only in that tab's memory.
5. A clean prompt is sent without any panel at all.

> Try it: open the extension's setup page and click Gemini, ChatGPT or Claude at the bottom. Blackout opens the chatbot with a demo prompt full of fake details typed in (not sent). Press Enter.

## How Firebase AI Logic is used (hybrid inference)

The routing decision is driven by **how sensitive the data is**, not only by whether Nano is available.

| What | Model | Inference mode | Sees raw text? | Code |
|---|---|---|---|---|
| Find names, addresses, health, money and other context-dependent details | Gemini Nano | `InferenceMode.ONLY_ON_DEVICE` | Yes, and it never leaves Chrome | [`src/ai/detector.ts`](src/ai/detector.ts) |
| "Rewrite safely" | Gemini (cloud), falls back to Nano | `InferenceMode.PREFER_IN_CLOUD` | **No**: only the masked prompt | [`src/ai/rewriter.ts`](src/ai/rewriter.ts) |

- **Raw prompts never go to the cloud.** The detector is `ONLY_ON_DEVICE`. If Nano isn't available, Blackout says so and runs the pattern layer only. There is no silent cloud fallback for raw text.
- The detector uses Nano with **structured output** (`responseConstraint`, a JSON schema). Nano returns the exact substrings, and Blackout locates them itself, which is more reliable than asking a small model for character offsets.
- Every cloud result carries the SDK's `inferenceSource`, which the panel shows ("Rewritten in the cloud from the masked prompt" vs "Rewritten on this device").
- Firebase is initialised in [`src/ai/firebase.ts`](src/ai/firebase.ts): `initializeApp`, **App Check**, `getAI(app, { backend: new GoogleAIBackend() })`.

### App Check

App Check protects the Gemini API. A Chrome extension has no web domain for reCAPTCHA, and Manifest V3 forbids loading reCAPTCHA's remote script, so Blackout uses an **App Check debug token** (explicitly allowed by the hackathon rules) with a `CustomProvider` that is never asked for an attestation.

## Architecture

```mermaid
flowchart LR
  subgraph Page["Chatbot tab (gemini.google.com, chatgpt.com, claude.ai)"]
    CS["Content script<br/>PromptGuard · ReplyUnmasker<br/>regex layer · placeholder vault"]
  end
  subgraph Ext["Extension"]
    BG["Service worker<br/>message router"]
    OFF["Offscreen document<br/>Firebase AI Logic"]
  end
  NANO[("Gemini Nano<br/>on this device")]
  CLOUD[("Gemini API<br/>cloud")]

  CS -- "raw prompt" --> BG --> OFF
  OFF -- "ONLY_ON_DEVICE" --> NANO
  CS -- "masked prompt only" --> BG
  OFF -- "PREFER_IN_CLOUD + App Check" --> CLOUD
  CS -- "masked prompt" --> SITE[("Chatbot's servers")]
```

- **Content script** (`src/content/`): one `ChatPage` adapter driven by per-site selector profiles (`chat-sites.ts`), the send guard, the review panel, and the reply unmasker (a `MutationObserver` that only rewrites text node values and highlights restored values with the CSS Custom Highlight API).
- **Pattern layer** (`src/detect/regex-detector.ts`): instant and offline. Cards (Luhn check), IBANs (mod 97), SSNs, passports, national IDs, emails, international phones, street addresses, API keys for a dozen providers, JWTs, private keys, connection strings, URL credentials, crypto wallets, IP/MAC addresses, and keyword-anchored values (password, PIN, CVV, account number, date of birth, salary, …) that mask only the value.
- **Offscreen document** (`src/offscreen/`): hosts Firebase AI Logic. The SDK's on-device path needs a `window` with the Prompt API, which a service worker doesn't have.
- **Placeholder vault** (`src/detect/placeholder-vault.ts`): placeholder ↔ value, in the tab's memory only. Never stored, never synced, gone when the tab closes.

## Install (for judges)

1. Download `blackout-extension.zip` from the [latest release](../../releases/latest) and unzip it.
2. Open `chrome://extensions`, turn on **Developer mode**, click **Load unpacked** and choose the unzipped folder.
3. The setup page opens. Click **Turn on on-device detection**.
4. Click Gemini, ChatGPT or Claude at the bottom of the setup page to open it with a demo prompt, then press Enter.

### Gemini Nano

Nano runs in **Chrome 139 or later** on desktop, on hardware Chrome supports: a GPU with **more than 4 GB of VRAM**, or a CPU with **16 GB of RAM and 4+ cores**, plus about 22 GB of free disk space. If the setup page says Nano isn't available:

- Open `chrome://flags/#prompt-api-for-gemini-nano`, set it to **Enabled**, and relaunch Chrome.
- Check `chrome://on-device-internals` for the model status and the device performance class.

On machines Chrome considers too weak, Blackout still works with the pattern layer and says so in the panel.

## Build from source

```bash
npm ci
cp .env.example .env   # fill in your Firebase web app config and App Check debug token
npm run build          # outputs dist/, load it with "Load unpacked"
```

Firebase setup: create a project (the free Spark plan is enough; don't link billing), register a web app, enable **AI Logic** with the **Gemini Developer API**, and add an App Check **debug token** for the web app.

## Privacy

- Raw prompts are checked only on your device. The only text sent to a cloud model is a prompt that has already been masked, and only when you click Rewrite safely.
- Real values are kept in memory in the tab where you typed them, and nowhere else.
- No analytics, no accounts, no remote code.
- Everything in the demo prompt and the setup page's background is fake: test-range card numbers, never-issued SSNs, 555-01xx phone numbers, `example.com` emails.

## Limitations

- Names and health details need Gemini Nano. The pattern layer can't catch them.
- Chat sites change their markup. The selectors live in one file (`src/content/chat-sites.ts`) so they're quick to fix.
- Placeholders in a conversation are restored only in the tab where the prompt was masked. Reloading the tab forgets the mapping.
- File uploads and images aren't checked.

## How this was built

Built during the hackathon from scratch, without a starter template. Code written with **Claude Code** (Anthropic) as the coding agent; the logo was generated with Gemini. Stack: TypeScript, Vite with `@crxjs/vite-plugin`, Chrome Manifest V3, Firebase JS SDK (`firebase/ai`, `firebase/app-check`).

## License

[Apache-2.0](LICENSE)
