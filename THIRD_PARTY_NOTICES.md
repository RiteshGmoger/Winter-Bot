# Third-party notices

The original desktop shell and agent foundation are adapted from [Roamies v0.1.59](https://github.com/KenKaiii/Roamies/tree/v0.1.59) by Ken Kai and upstream contributors. Ritesh Ganapati Moger maintains the **Winter Bot** edition (Winter frost theme, 6 Indian winter desktop diagram engines, AWS Bedrock model routing, AWS Strands Agents helper, AWS Cedar policy guardrails, and AWS SAM serverless stack). The source is distributed under the [AGPL-3.0](LICENSE). The components below have their own licenses.

| Component | How it's used | License |
| --------- | ------------- | ------- |
| [Tauri](https://tauri.app) 2 (`tauri`, `tauri-build`) and plugins `tauri-plugin-single-instance`, `tauri-plugin-updater` | desktop shell, see `showcase/tauri/src-tauri/Cargo.toml` | MIT OR Apache-2.0 |
| [Node.js](https://nodejs.org) v24.22.2 | bundled runtime for the sidecar (version in `showcase/tauri/sidecar/fetch-node.sh`) | MIT |
| [@kenkaiiii/gg-agent](https://github.com/KenKaiii/gg-framework), gg-ai, gg-core 5.109.0 | agent framework in the sidecar | AGPL-3.0-only |
| [zod](https://zod.dev) 4.6.7 | schema validation in the sidecar | MIT |
| [D3 Hierarchy](https://github.com/d3/d3-hierarchy/tree/v3.1.2) 3.1.2 | local layout for the Memory and System maps | ISC, notice in `showcase/panel/d3-hierarchy-LICENSE` |
| [@anthropic-ai/claude-agent-sdk](https://www.npmjs.com/package/@anthropic-ai/claude-agent-sdk) 0.3.321 | Claude sign-in support in the sidecar | Proprietary: "© Anthropic PBC. All rights reserved. Use is subject to the Legal Agreements outlined here: https://code.claude.com/docs/en/legal-and-compliance." (not open source) |
| Claude Code | downloaded at sign-in with Claude, not bundled | Anthropic's terms |
| [Doto](https://github.com/oliverlalan/Doto), [Martian Mono](https://github.com/evilmartians/mono) and [Readex Pro](https://github.com/ThomasJockin/readexpro) (its Arabic letters, for replies in Arabic) fonts | text in the app | SIL Open Font License 1.1, texts in `showcase/onboarding/fonts/` |
| [Natural Earth](https://www.naturalearthdata.com) 1:110m countries | country outlines for map cards (`showcase/pai/world.js`) and their names (`showcase/tauri/sidecar/countries.mjs`) | Public domain |
| [NVIDIA Parakeet TDT 0.6B v3](https://huggingface.co/nvidia/parakeet-tdt-0.6b-v3), [ONNX export by istupakov](https://huggingface.co/istupakov/parakeet-tdt-0.6b-v3-onnx) | Local speech model, included in the offline Windows handoff and downloaded as needed in other builds | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| [AWS Strands Agents](https://github.com/strands-agents/sdk-python) (`strands-agents`) & [AWS Cedar](https://www.cedarpolicy.com) (`cedarpy`) | Local AWS open-source agent runtime and policy-as-code authorization engine in `aws/` | Apache-2.0 |
| Microsoft Visual C++ runtime (`msvcp140.dll`, `msvcp140_1.dll`, `vcruntime140.dll`, `vcruntime140_1.dll`) | installed beside the Windows helpers, which need it | Microsoft Visual Studio redistributable code terms |
| [parakeet-rs](https://github.com/altunenes/parakeet-rs) 0.4.3 | runs the speech model in the Windows voice helper | MIT OR Apache-2.0 |
| [ONNX Runtime](https://onnxruntime.ai) 1.31.0, Microsoft's build (`onnxruntime.dll`, `libonnxruntime.so`, from the `Microsoft.ML.OnnxRuntime` NuGet package; version in `showcase/tauri/fetch-onnxruntime.sh`) | bundled on Windows and Linux; the voice helper loads it to run the speech model | MIT, © Microsoft Corporation |

## Full dependency list

These are the main components. To see every dependency, including indirect ones:

```bash
cd showcase/tauri/sidecar && npm ls --all
cd showcase/tauri/src-tauri && cargo tree
cd showcase/tauri/src-tauri/voice-win && cargo tree
```
