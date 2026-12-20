# Winter Bot · Personal AI for Winter on AWS

**Winter Bot** is a native desktop Personal AI companion built by **Ritesh Ganapati Moger** for **WeMakeDevs Winter Hacks (Bharat Builds Tour) × AWS Builder Center**.

Instead of a single-purpose web form, Winter Bot combines a **Tauri 2 Rust desktop companion**, **live multi-tab desktop diagrams**, **local NVIDIA Parakeet speech**, and a **5-page native workspace** with **Amazon Bedrock**, **AWS Strands Agents**, **AWS Cedar** policy guardrails, and **AWS SAM**.

| I want to… | Command / File |
| --- | --- |
| Launch the **Winter Bot** desktop app preview | `./preview` (after `./build.sh dev` in `showcase/tauri`) |
| Open the **Winter Bot Download & Demo Website** | `node website/serve.mjs` (`http://127.0.0.1:4173`) |
| Run the local **AWS Strands + AWS Cedar** helper | `.venv/bin/python aws/winter_helper.py --status` |
| Deploy the serverless **AWS SAM** backend | `sam build -t aws/template.yaml && sam deploy --guided` |
| Run all automated tests (Node + AWS Cedar + Rust) | `cd showcase/tauri/sidecar && npm test` |

---

## Six Indian Winter Missions — Drawn Live on Your Desktop

Open **Home → Winter Missions** (or type any mission in **Chat**) to solve all six winter & festive problems and draw multi-tab visual maps, flowcharts, bar charts, tables, and interactive checklists directly onto your desktop — **even offline**:

1. **Fog Mode · Rail Connection Rescue (`winter_fog_rescue`)** — Models unseen winter fog delay drift during 35-minute GPS blackouts + foot-overbridge luggage walk time across `CNB`, `NDLS`, `PRYJ`, and `UMB`, then draws the **North India Fog Corridor Map** and **Backup Train Flowchart** on your desktop.
2. **Clear Air · Campus Smog Window (`winter_clear_air`)** — Weights nearby fresh sensors against 3-hour-stale distant AQI readings (`inverse-distance × freshness decay`) and plots the **Campus PM2.5 Bar Chart** and **Winter Thermal-Inversion Curve**.
3. **Blanket Run · Night-Shelter Dispatch (`winter_blanket_run`)** — Coordinates 2°C night-shelter wool blanket & jacket pickups using **atomic versioned Compare-And-Swap locks** (zero double-claims) guarded by **AWS Cedar** (`aws/policies/winter_bot.cedar`).
4. **Shaadi Seating Solver (`winter_shaadi_seating`)** — Seats 400 winter wedding guests across heated Bukhari zones (grandparents away from cold tent draughts), 2.4 m wheelchair ramps, and separated rival uncles while absorbing last-minute RSVPs.
5. **Andaaz Se · Dadi's Gajar Ka Halwa (`winter_andaaz_recipe`)** — Converts Hinglish kitchen commentary (*"thoda sa desi ghee"*) into sensory visual cues and an interactive desktop cooking checklist.
6. **Secret Santa, Sorted (`winter_secret_santa`)** — Runs a constraint-safe multi-city Christmas gift draw (₹ budget cap, off-limit pairs, late-dropout repair without revealing assignments) and draws the **India Parcel Route Map**.

---

## Where AWS Fits

- **Amazon Bedrock (`showcase/tauri/sidecar/aws-bedrock.mjs`)** — Native Bedrock Converse API client (Bearer `ABSK…` API keys, IAM SigV4 `AKIA…` signing, and automatic regional inference-profile fallback) built directly into **Settings → Models → Accounts → AWS Bedrock & Strands** (`Amazon Nova Lite`, `Amazon Nova Pro`, `Claude Sonnet on Bedrock`), alongside **DeepSeek** (`deepseek-chat` & `deepseek-reasoner`), Claude, ChatGPT, Gemini, and local **Ollama**.
- **AWS Strands Agents (`aws/winter_helper.py` · `strands-agents`)** — Official AWS open-source Python agent SDK running `@tool` winter solvers locally or against Amazon Bedrock / DeepSeek.
- **AWS Cedar (`aws/policies/winter_bot.cedar` · `cedarpy`)** — Official AWS open-source policy-as-code engine evaluating shelter stock mutations through Rust FFI (verified volunteer checks, 60-blanket anti-hoarding cap, coordinator-only target edits, explicit `forbid` on destructive ledger wipes).
- **AWS SAM Serverless Stack (`aws/template.yaml` + `aws/lambda_handler.py`)** — Optional AWS Free Tier deployment template for **AWS Lambda**, **Amazon DynamoDB** (`winter-bot-shelter-ledger`), **API Gateway**, and an **Amazon EventBridge** 15-minute winter fog/smog check.

### What Runs Locally vs. In AWS Cloud

- **Runs 100% locally with zero cloud keys:** All 6 deterministic winter solvers (`showcase/tauri/sidecar/winter-aws.mjs`), live desktop canvas diagrams (`showcase/pai/ink.js`), local **AWS Cedar** (`cedarpy`) policy checks, **AWS Strands** local tool execution (`aws/winter_helper.py`), local Parakeet speech recognition, and 2D/3D memory.
- **Uses cloud APIs when configured:** Live LLM chat and vision when you connect **AWS Bedrock** (`ABSK…` or `AKIA…:SECRET@region`), **DeepSeek**, or another provider in **Settings → Models → Accounts**; optional serverless multi-volunteer sync if you deploy `aws/template.yaml` via AWS SAM.

---

## Build & Run From Source

```bash
# 1. Install sidecar dependencies & run all tests
cd showcase/tauri/sidecar
npm ci
npm test

# 2. Build the native desktop app + web bundle
cd ..
./build.sh dev

# 3. Launch Winter Bot with an isolated profile
cd ../..
./preview
```

---

## License & Credits

Distributed under the [AGPL-3.0](LICENSE). Built by **Ritesh Ganapati Moger** on open-source foundations documented in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md), integrating official AWS open-source libraries (`strands-agents`, `cedarpy`, `boto3`) and native Amazon Bedrock Converse API routing.

**AI Assistance Disclosure:** Built with assistance from an AI coding assistant (pair-programming help on the Bedrock Converse SigV4/Bearer client, AWS Strands & Cedar policy integration, desktop canvas diagrams, provider cleanup, and automated test suites), with architecture, problem design, verification, and final engineering led by Ritesh Ganapati Moger.
