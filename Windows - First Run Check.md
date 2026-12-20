# PAI on a real Windows PC

Use a test folder and a blank note. Write down **Pass**, **Fail** or **Skipped**, the PC’s Windows version, and the selected model. The included evidence covers the build and compatibility checks that were possible before handoff. A Windows PC is needed for this sheet.

## Pass 1 · No account

| Action | What should happen |
| --- | --- |
| Extract the ZIP and double-click `Install PAI.cmd` | Setup uses the included WebView2 installer if needed, opens PAI and adds it to Start. |
| Finish setup with microphone access off, skip model sign-in, and choose Text only for replies | Home opens and the model label shows no model connected. A fresh profile starts empty. |
| Home → Showcase → Workflow diagram | A prepared drawing appears on the desktop. No provider prompt is needed. |
| Home → Drawing studio → Table or Timeline | Edit the example, then choose Draw on desktop. Check the headings and rows in the table or the labels in the timeline. |
| Memory → Facts, then Map | Add a test fact. Switch between Memory and System, and 2D and 3D. Select the test fact to inspect or edit it. |
| Try Route map, Charts, Interactive lesson and Stop or Clear demo | Map, chart and quiz appear. Clearing removes the demo marks. A future concept opens a labelled sample scene. |
| Home → Ask on desktop, then Esc | The floating box opens and hides. Try the other available shortcuts from Settings → Shortcuts. |
| Change workspace theme, companion look and size | The choices take effect. Open PAI again and check they persisted. |
| Try close, tray icon and Quit, then open PAI again | Close hides the workspace. Tray reopens it. Quit stops it. |

## Pass 2 · With a connected model

| Action | What should happen |
| --- | --- |
| Connect the provider that matches your API key in Settings → Models → Accounts | A compatible model appears in Models. Choose it for Chat. |
| Ask “Explain binary search in two short sentences” | Text appears. Copy it. Try Stop with a longer question. Start a new conversation and reopen the old one. |
| Try “Draw a flowchart: Input → Sort → Output” | If the overlay is visible, the drawing has three steps. Check the text and arrows. |
| Ask “Remember that I prefer short answers” | A capable model can save the fact. Check Memory → Facts. Edit it and then confirm Forget. |
| Ask for a reminder in ten minutes | Check the time and text in Memory → Commitments. Keep PAI running to test the reminder. Remove the test. |
| Open a harmless sample note. Enable Screen access and use a vision model | Ask for the code on screen and compare the text. Try Attach with a copied image if available. |
| Turn screen capture off and repeat the screen question | Check for an access message or a request to enable capture. No capture should be sent. |
| Enable microphone, then tap Talk | Say a short line. Check the text. Finish or cancel. Configure a separate speaking service to hear a reply. The offline Windows handoff includes the transcription model. |
| Try Hands-free and wake word if offered | Check when the mic opens. Turn off the feature when done. |
| Enable actions and keep Skip approval prompts off. Ask for a new text file in a practice folder | Open the file yourself and read it. Ask to overwrite it and decline if prompted. Check its contents again. |
| Ask to open Notepad and type a short sentence in a blank document, using a model that can control apps | Verify Notepad, the window title and the exact words. Try a second monitor separately if you use one. |
| Ask for a read-only web task, then check the cited link | The selected model and the tool produce a result or a clear failure. Open a source to confirm. |
| Add an app connection you own, or start a small agent task | Check the connection, approval, activity and returned output. If configured, try a scheduled job, pause it and remove it. |
| Reopen PAI and inspect Settings, history, memory, Activity and diagnostics | Check the expected records. Inspect diagnostics locally before sharing. |

No-account examples start with prepared data. Custom AI actions still depend on model and permissions. A missing control may be specific to the desktop, build or model. Review warnings and errors through Help & diagnostics. For distribution, use this package’s installer and corresponding source together.
