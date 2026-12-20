# Windows build verification

**PAI 0.1.60 · Windows x64 · December 10, 2026**

The delivered `PAI-Windows.zip` includes the per-user PAI installer, Node 24.22.2, the Visual C++ runtime, ONNX Runtime, the Parakeet speech model, Microsoft's offline WebView2 installer, and the corresponding PAI source. The PAI installer is unsigned and automatic app updates are disabled for this handoff.

The PowerShell command in the guide was tested with the exact Downloads archive on offline Windows 10 and 11 VMs, under standard user accounts. [Windows setup guide](../Windows%20-%20Start%20Here.txt)

| Check | Observed result |
|---|---|
| Windows 10 clean install | On build 19044, the harness removed the existing PAI installation and used a fresh test profile. Setup installed 0.1.60, launched the app and registered it in Start. WebView2 158.0.4370.61 was already available. |
| Windows 11 upgrade | On build 26100, setup upgraded 0.1.52 to 0.1.60 and migrated a memory record, conversation, skill and agent artifact from `Roamies` to `PAI` byte-for-byte. The Start menu shortcut pointed to the current executable. |
| Windows 11 reopen and repair | Rerunning setup opened the current installation. Rerunning after deleting the speech model's `ready.json` restored the marker and preserved the test memory. A corrupted copy of the installer was rejected before execution. |
| Desktop and voice | Notepad smoke tests discovered the window, captured it, read and entered text, and found the text with OCR. The helper refused to type in a terminal. The packaged ONNX Runtime loaded and Parakeet correctly transcribed a prerecorded WAV. |
| Packaged runtime and source | Bundled Node and the helper self-test passed. The Downloads ZIP passed its CRC checks and all bundled source files matched the workspace. |

The final VMs already had WebView2. The bundled installer branch was exercised with WebView2 absent in the 0.1.59 Windows 10 run. The same WebView2 setup code and installer are in 0.1.60. Physical Windows hardware, conversational microphone input and live provider sign-in on Windows remain unverified. The GitHub workflow has yet to run remotely for this checkout.

The delivered ZIP is 1,035,001,710 bytes and its SHA-256 is `2b98c9913b8420d9f5b10c431a35c8de7ec5e7a7f4b461141a04a6636d388dd0`. [Installer checksums](SHA256.txt)

## Earlier verification

**PAI 0.1.59 · Windows x64 · December 9, 2026**

The offline handoff contains PAI, Node 24.22.2, the Visual C++ runtime, ONNX Runtime, the Parakeet transcription model, Microsoft's WebView2 standalone installer, and the corresponding PAI source. PAI's installer is unsigned. The handoff ships with automatic app updates disabled.

| Check | Observed result |
|---|---|
| Install from Downloads on Windows 10 | The same PowerShell line ran as a standard user on a clean Windows 10 Enterprise LTSC build 19044 VM with networking disabled. WebView2 was absent before setup. The package installed WebView2 158.0.4370.61, installed PAI, opened the welcome window, and added PAI to the Start menu. |
| Install from Downloads on Windows 11 | The PowerShell line in `Windows - Start Here.txt` installed PAI as a standard user on Windows 11 Enterprise LTSC build 26100 with networking disabled. A clean installation started with a fresh test profile and added PAI to the Start menu. The VM already had WebView2 122.0.2365.106. |
| Upgrade and retain app data | The same command upgraded PAI 0.1.52 to 0.1.59. A test memory record, saved chat, skill, and agent artifact migrated from `Roamies` to `PAI` with identical file contents. |
| Reopen and repair | A second run opened the installed app without replacing its executable. Rerunning after removing a speech-model file marker restored the marker and preserved the test memory. A deliberately corrupted installer was rejected before execution. |
| Use the app offline | First-run setup completed with text replies and no AI account. The Workflow diagram rendered on the desktop and End showcase returned to Home. Ask on desktop opened and closed with Esc. |
| Exercise packaged runtimes | The Notepad smoke test covered window discovery, screenshot dimensions, reading and typing text, and OCR. A WAV file was transcribed with the packaged Parakeet model. |
| Inspect the distribution | The ZIP passed its CRC checks. Both installer checksums and the Downloads copy matched. The source archive contains 311 files from this checkout. |
| Check the Linux build | The sidecar suite, 31 Rust shell tests, 29 voice tests, the portable Windows hands check, and seven Linux hands checks passed on Linux. The Linux preview started and accepted Quit with an isolated profile. The two existing profiles matched their pre-test file metadata. |

The installed app and Showcase were exercised without provider credentials. Physical microphone input and live provider sign-in were outside that run. The GitHub workflow was checked locally and has not run remotely for this checkout.

PowerShell wrapped the checksum error across two lines during the first corruption check. The original test harness reported a failure while the installer correctly stopped. The harness was corrected and the standalone integrity check passed on the same build.

The archived 0.1.59 `PAI-Windows.zip` has SHA-256 `63eb51261d4cc0af06a33c22c5f3847d07283be4bace1d09ff851a1c20799f4a`.

**PAI 0.1.52 · Windows x64 · Team CEC/CSE/2026-27/P-33**

`PAI_0.1.52_x64-setup.exe` was an unsigned installer built on Linux. Its SHA-256 was `04c99f3f2194039c28d41cdec16d600880582cb3952e779dfdfc6c2115883877`. This build disabled the upstream Roamies updater.

| Check | Observed result |
|---|---|
| Compile the Windows app and support programs | The desktop app, app-control helper and speech helper linked for Windows x64. |
| Read and extract the installer | The NSIS archive extracted successfully. It contains the app, Windows Node 24.22.2, the two helpers, the AI service, four Microsoft Visual C++ runtime files and ONNX Runtime 1.31.0. |
| Run Windows programs under Wine | The bundled Node runtime reported its version. The app-control helper passed its built-in logic tests. The speech helper loaded ONNX Runtime and ran its small test model. The permissions command responded. |
| Start the AI service with a new profile under Wine | The packaged service sent the setup event. It reported no AI model sign-in and listed seven prepared Showcase examples. Selecting Play highlights sent a desktop drawing event. |
| Run setup and open the graphical app under Wine | The installer returned code 2 before PAI files appeared in the install directory. The extracted graphical app did not produce a verified desktop session in this Wine environment. The installer expects Microsoft Edge WebView2 and downloads its installer if Windows does not have it. |
| Install and launch in a clean Windows 11 VM | Passed on Windows 11 Enterprise LTSC Evaluation build 26100, using a standard account with networking disabled. The Downloads PowerShell command extracted the ZIP, installed PAI and opened its welcome window. PAI appeared in Start. The bundled Node runtime, desktop helper self-test, ONNX Runtime test, sidecar startup and WebView2 renderer all passed. Windows already had WebView2 122.0.2365.106. |
| Verify the bundled WebView2 installer | The executable matches `SHA256.txt`. Its primary Authenticode signature and timestamp validate against Microsoft's published roots. |
| Check the PowerShell setup logic | With Windows process and registry responses simulated, a clean setup follows the order WebView2, PAI, launch. An existing setup goes straight to launch. Missing files, altered installers and failed installs produce errors. |

The Windows ZIP includes Microsoft's x64 Evergreen Standalone Installer, `MicrosoftEdgeWebView2RuntimeInstallerX64.exe`, from the official WebView2 download. `Install PAI.cmd` opens the built-in Windows PowerShell and runs `Windows/Install-PAI.ps1`. The script checks the installed WebView2 version and uses the local Microsoft installer when the runtime is missing. It verifies each installer it runs against `SHA256.txt`. [Microsoft WebView2 distribution instructions](https://learn.microsoft.com/en-us/microsoft-edge/webview2/concepts/distribution)

The prepared Showcase examples work offline. Cloud chat needs internet and a supported account. Speech input has a separate optional model download. Screen questions need an image-capable model, and desktop control needs an appropriate model and app settings.

The Windows VM test covered installation and the welcome window. Showcase drawing events were exercised with the packaged sidecar under Wine. The Windows first-run checklist covers graphical Showcase examples, live microphone input, app control and model-backed features. The offline WebView2 installer is supplied for PCs that lack the runtime. That installation branch was exercised with simulated Windows responses. The GitHub Windows workflow remains available for repeatable build and helper checks.
