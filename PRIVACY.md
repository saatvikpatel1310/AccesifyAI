# Privacy

Accesify is built so that nothing you read leaves your computer.

- **No servers.** Accesify has no backend, no account, and no analytics or telemetry.
- **AI runs on your device.** Summaries, rewrites, explanations, answers and image descriptions use Chrome's built-in model (Gemini Nano). Page text and images go to that local model and nowhere else. Chrome downloads the model once, directly from Google, the first time you use an AI feature.
- **Settings stay in your browser.** Preferences, including which sites you've tuned, are kept in `chrome.storage.local` on this device.
- **Voice control uses Chrome's speech recognition.** When you turn voice control on, Chrome's Web Speech API handles the microphone. Depending on your Chrome version and settings, Chrome may send audio to Google's speech service to transcribe it. Accesify never receives or stores audio, and voice control is off until you switch it on for a page.
- **Read aloud uses your system's voices.** Voices marked "online" in the voice picker are provided by Chrome and may use a network service. Local voices don't.

## Permissions, and why

| Permission | Why |
| --- | --- |
| Access to all sites | To restyle, read aloud and audit whatever page you're on. Accesify only acts on a page when you've turned something on or asked it to. |
| `storage` | Remember your settings. |
| `sidePanel` | Show the Accesify panel next to the page. |
| `scripting` | Add Accesify to tabs that were already open when you installed it. |
| `contextMenus` | "Read aloud", "Explain in plain language" and "Open in reader view" on right-click. |
