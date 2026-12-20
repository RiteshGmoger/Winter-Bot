# Privacy

Effective date: 10 November 2026

PAI is an open-source desktop app made by an individual developer. This page says, in plain words, what
data PAI handles and where it goes.

## The short version

- The developer runs no servers and collects nothing from you.
- There is no analytics or telemetry.
- Data leaves your computer only to services you choose to use, listed below.

## What leaves your computer, and where it goes

**The AI provider you sign in to** (Anthropic via Claude Code, OpenAI/ChatGPT, or a provider you add with an API
key) receives:

- your messages and the conversation so far
- a "live state" block: the date and time, your time zone, the name or title of the app and window in front,
  and the facts and commitments PAI has saved in memory
- window text or a screenshot when that provider handles your screen question

When you connect **AWS Bedrock** (`Amazon Nova Lite`, `Amazon Nova Pro`, or `Claude Sonnet on Bedrock`), Winter Bot sends requests directly to your configured AWS Bedrock runtime endpoint (`ap-south-1` by default). Local **AWS Cedar** (`cedarpy`) policy checks and the six built-in offline Winter Missions run locally on your computer without sending data over the network.

**Fish Audio** or **Google** (Gemini), whichever you pick as the voice, receives the text of each reply to speak it, only if spoken replies are on. It uses your own key for that service (for Gemini, the Gemini key you added for the AI is used unless you save a separate one for the voice).

**GitHub** is used to check for and download updates, and to download a skill when you ask PAI to install one
(the link you gave, or the page it found for it).

**Hugging Face** provides the speech model for Windows and Linux builds that need to download it. The offline Windows handoff includes the model.

**Wikipedia** is used to fetch photos for photo cards, and websites' `favicon.ico` is fetched for source cards.

**Websites** that you or the agent open or fetch (for example with its `web_fetch` tool) receive the usual
request a browser would send.

**Search engines**: when the agent searches the web (its `web_search` tool) on a model from Anthropic, Anthropic
runs the search. On other providers, or when that search fails, the search words go to DuckDuckGo and, if it
doesn't answer, to Brave, Bing or Google.

**Connected apps and services (MCP servers)**: only the ones you ask PAI to connect, and only after you say yes.
When the agent uses one, it receives what that call needs (for example the text of an issue to create, or the
words to search for), plus any key you gave it. A remote server is run by that service; one that runs on your
computer can reach the internet like any program. PAI itself never sends your conversation, memory or files
to them on its own.

Each provider's own privacy policy applies to what is sent to it.

## Speech, microphone and screen

- **macOS:** speech is turned into text on your Mac by Apple's on-device recognizer. On Macs where on-device
  recognition isn't available, Apple's recognizer may use Apple's servers, under Apple's terms.
- **Windows and Linux:** speech is turned into text on your computer (Parakeet).
- By default, the microphone opens when you use Talk. Turn off **Enable microphone** in Settings → General to close it and
  prevent new recordings. Hands-free options in Voice settings can reopen it after a reply or reminder when enabled.
- **Wake word (off by default):** when enabled on a supported platform, the microphone listens for the phrase shown under
  Voice → Listening → Hands-free. Wake phrase detection uses on-device speech recognition. On macOS it requires
  Apple's on-device recognizer. Logs describe detection and timing without recording the words heard before activation.
- **Memory sync (off by default):** if you choose a sync folder, PAI writes your reminders, commitments and
  remembered facts to `PAI Sync/<random id>.json` in it, so your other computer can read them. Everything in that
  folder is encrypted (AES-256-GCM) with a key made from a passphrase you type on each computer; the key is kept in
  your Keychain (macOS), with DPAPI (Windows) or in your keyring (Linux), and the passphrase itself isn't stored. Your
  sync service sees only encrypted files and random file names. Conversations, sign-ins and keys are never written
  there. Stop syncing in the panel to remove the key from this computer; the folder copy stays until you delete it.
- Screen access is off by default. In Settings → General, **Allow screen capture** enables screen sharing, and
  **Capture when I ask** takes one screenshot on an explicit request about what is visible. Turn that option off to
  share manually through Chat → Attach. On GNOME Wayland the desktop portal handles OS permission and can
  remember your choice. Attach can use a screen, window, area or clipboard image where supported.
  PAI captures the screen or reads the clipboard when you send the message.
  The screenshot goes to the selected screen model. A hosted model receives it over the network. In Automatic mode,
  PAI uses the image-capable default model when available, or a connected Ollama vision model on this computer.
  PAI removes the temporary image and saves the text of the question and answer in conversation history.

## What's stored on your computer

Everything lives in one **PAI** folder in your home folder (`~/PAI`, on Windows `%USERPROFILE%\PAI`)
and stays on your computer:

| File or folder           | What's in it                                                                        |
| ------------------------ | ----------------------------------------------------------------------------------- |
| `Data/settings.json`     | your settings                                                                       |
| `Data/memory.json`       | facts PAI learned and your commitments                                          |
| `Data/sessions/`         | conversations (the newest 60 are kept)                                              |
| `Data/logs/`             | activity logs: tool names, timings, errors and short snippets of tool results (such as a line of window or page text); text you type into apps or files is reduced to its length; kept 7 days. The app's own logs (`sidekick.log`, `sidekick-voice.log`, `sidekick-guide.log`) are here too |
| `Data/usage.jsonl`       | token counts and timings only, never content                                       |
| `Data/jobs.json`         | your scheduled jobs (never synced to another computer)                             |
| `Data/mcp.json`          | your connections; their keys and tokens are kept with your other keys, not here   |
| `Data/models/`           | the speech model, on Linux (on Windows it's in `%LOCALAPPDATA%\PAI\models`)    |
| `Skills/`                | the skills PAI learned or you installed, one folder each with its `SKILL.md`   |
| `Agents/`                | what background agents made                                                         |

Your AI sign-ins are in `~/.gg/auth.json` (on Windows, `%USERPROFILE%\.gg\auth.json`), shared with GG Coder.

Older versions kept PAI' data in `~/.gg/sidekick` and `~/.gg/sidekick.json`. The first launch after
updating copies it into `~/PAI/Data` and leaves the old copy where it was, with a `MOVED.txt` note. You can
delete the old copy once you're happy everything came across.

**Save Diagnostics** (the panel's About page, or the tray icon's menu) writes one `pai-diagnostics-….log` file to
your Downloads folder, only when you ask. It holds the logs above, your system and screen details, your microphones and
permission states, and your settings. Keys, tokens, email addresses, names, your home folder and user name are removed
first. Nothing is uploaded: it stays on your computer unless you choose to send it (for example by attaching it to a
GitHub issue).

Your Fish Audio key, your Gemini voice key and the keys for your connections are kept in the macOS Keychain, encrypted with DPAPI on Windows, or in your desktop's keyring
(through the Secret Service) on Linux.

You can see what PAI remembers on the panel's **Memory** page, and remove it with **Forget** or
**Forget Everything**. Learned skills, connections and scheduled jobs are on the **Workspace** page, under its
**Skills**, **Connections** and **Routines** tabs, each with **Remove**.

## Deleting everything

Quit PAI before removing it through your operating system. On Linux, the workstation launcher `REDESIGN/preview --quit` exits the personal preview. Its separate profile is normally `~/.local/share/pai-workstation-preview`.

The regular installation keeps settings, chats, memory and skills in the `PAI` folder in your home directory. Windows also stores the speech model under `%LOCALAPPDATA%\PAI\models`. Removing one of these directories deletes its local content. Voice and connection credentials can be cleared through the operating system’s credential store. Keep the shared `.gg/auth.json` if you still use GG Coder.

## Children

PAI isn't made for children under 13 (or the minimum age in their country), and it doesn't ask about age.
Parents should supervise any use by children.
