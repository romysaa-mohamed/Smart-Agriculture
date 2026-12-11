[README (1).md](https://github.com/user-attachments/files/36212467/README.1.md)
<div align="center">

# 🌱 غرس | Ghars

### Smart Agriculture & Crop Disease Management

*Snap a sick leaf. Get a diagnosis. Know when to water. Warn the whole region.*

<br>

![React](https://img.shields.io/badge/React_19-20232A?style=for-the-badge&logo=react&logoColor=61DAFB)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=for-the-badge&logo=typescript&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-646CFF?style=for-the-badge&logo=vite&logoColor=white)
![Tailwind](https://img.shields.io/badge/Tailwind_4-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white)
![Firebase](https://img.shields.io/badge/Firebase-FFCA28?style=for-the-badge&logo=firebase&logoColor=black)
![Gemini](https://img.shields.io/badge/Google_Gemini-8E75B2?style=for-the-badge&logo=googlegemini&logoColor=white)
![PWA](https://img.shields.io/badge/PWA-5A0FC8?style=for-the-badge&logo=pwa&logoColor=white)
![Vercel](https://img.shields.io/badge/Vercel-000000?style=for-the-badge&logo=vercel&logoColor=white)

![Vibe Coded](https://img.shields.io/badge/built_with-vibe_coding-ff69b4?style=flat-square)
![Roles](https://img.shields.io/badge/roles-4-2ea44f?style=flat-square)
![Regions](https://img.shields.io/badge/Egyptian_regions-16-orange?style=flat-square)
![Offline](https://img.shields.io/badge/works-offline-blue?style=flat-square)

</div>

---

## 🌾 What is it?

**Ghars** is an Arabic (RTL) progressive web app for Egyptian agriculture. A farmer photographs a sick plant and gets an AI diagnosis; the app tells them when to irrigate, how risky each plot is, and what yield to expect. Serious cases are escalated to an agricultural engineer, and engineers and authorities turn clusters of cases into official, region-wide outbreak warnings that reach every farmer.

## 🧭 The big picture

```mermaid
flowchart LR
    F(["🧑‍🌾 Farmer"]) -->|"photo of sick leaf"| D["🤖 AI diagnosis"]
    D -->|"confident and mild"| G["✅ Preventive guidance"]
    D -->|"confidence under 75% or severity high"| T["💬 Consultation ticket"]
    T --> E(["👨‍🔬 Engineer"])
    E -->|"confirm, correct or ask for more info"| F
    E -->|"AI scans all cases for clusters"| A["📝 Draft outbreak alert"]
    A --> U(["🏛️ Authority"])
    U -->|"approve"| P["📢 Warning shown to every farmer in the region"]
    U -.->|"send back"| E

    classDef farmer fill:#dcfce7,stroke:#16a34a,color:#14532d,stroke-width:2px;
    classDef ai fill:#ede9fe,stroke:#7c3aed,color:#4c1d95,stroke-width:2px;
    classDef eng fill:#dbeafe,stroke:#2563eb,color:#1e3a8a,stroke-width:2px;
    classDef auth fill:#fef3c7,stroke:#d97706,color:#78350f,stroke-width:2px;
    classDef out fill:#fee2e2,stroke:#dc2626,color:#7f1d1d,stroke-width:2px;
    class F,G farmer;
    class D,A ai;
    class E,T eng;
    class U auth;
    class P out;
```

## 👥 Roles at a glance

| | Role | What they do |
|---|------|--------------|
| 🟢 | **Farmer** | Manage farms and plots, diagnose, irrigate, forecast, voice assistant, expenses, harvests, open consultations, see approved alerts |
| 🔵 | **Engineer** | Review referred cases, answer tickets, correct diagnoses, run anomaly detection, draft and confirm alerts |
| 🟠 | **Authority** | See anonymized regional reports, approve or return outbreak alerts, run anomaly detection |
| 🟣 | **Admin** | Manage roles, invites, the crop catalog and the activity log |

---

## ✨ What the app does

### 📸 1. Diagnoses crop diseases from a photo

- **Photo quality check on the device** before anything is sent: average brightness plus a Laplacian sharpness test on a 128×128 sample. A dark, over-exposed or blurry photo is flagged with a tip such as "hold the phone steady and move closer to the leaf".
- The photo is resized to 1024 px for the model, and a small thumbnail is stored with the diagnosis.
- The server sends the photo, crop, region and the farmer's notes to Gemini Vision and gets a structured result: **disease name**, **severity**, **confidence** (0–100) and **guidance**.
- **Automatic escalation:** a case is referred to an engineer when the model says so, when confidence is below 75%, or when severity is `high` or `critical`.
- **Follow-up comparison:** upload a new photo of the same plant and the AI compares it with the previous one: 📈 improved, ➖ stable, or 📉 worsened, with next steps.

| Severity | Meaning |
|----------|---------|
| ⚪ `none` | Healthy plant |
| 🟢 `low` | Mild symptoms |
| 🟡 `medium` | Needs monitoring, referred to an engineer |
| 🟠 `high` | Serious, referred to an engineer |
| 🔴 `critical` | Urgent, referred to an engineer |

> [!IMPORTANT]
> **Built-in safety rules.** The AI is forbidden from naming any pesticide (commercial or chemical) or suggesting any dose. Advice is limited to general preventive practice: remove infected leaves, adjust irrigation, improve ventilation, consult an engineer. Every result carries a disclaimer that it is indicative and does not replace an engineer.

### 💧 2. Tells the farmer when and how much to irrigate

`agronomyEngine.ts` decides from the plot's soil moisture, the crop's optimal moisture range (from the crop catalog) and the 48-hour forecast:

| | Condition | Decision |
|---|-----------|----------|
| 🛑 | Soil moisture ≥ crop's maximum | **Delay**: soil is wet enough |
| 🌧️ | Rain probability ≥ 55% or ≥ 4 mm expected in 2 days | **Delay**: rain is coming |
| 💦 | Soil moisture < crop's minimum | **Irrigate**: depth is the moisture deficit, clamped to 12–45 mm |
| ✅ | Otherwise | **No irrigation needed**: soil is in range |

Each decision lists its reasons (for example evapotranspiration and max temperature). If the plot's valve is marked online and the phone is online, the plot is eligible for **automatic irrigation**; otherwise it stays manual. An AI-written recommendation (best time of day, depth, reasons) is also available.

### ⚠️ 3. Scores the risk of each plot

Each plot gets a 0–100 risk score built from:

- 🌱 soil moisture far outside the crop's range
- 🔥 heat wave (max temperature ≥ 37 °C)
- 💨 high air humidity (≥ 78%), which favors fungal disease
- 🦠 recent `high` / `critical` diagnoses on the plot (or `medium` ones at a lower weight)
- 📢 an **officially approved outbreak alert** in the plot's region for the same crop

| Score | Level |
|-------|-------|
| 🟢 under 35 | Low |
| 🟡 35 – 59 | Medium |
| 🔴 60 and above | High |

The farmer sees the factors behind the score and can ask the AI for a written risk prediction with preventive actions.

### 📈 4. Forecasts the yield

From the crop, area (feddans), region, season, soil moisture, planting date, weather and the farmer's **past harvests of the same crop**, the AI predicts the yield in kg, an estimated harvest window and an explanation. When the farmer records the real harvest, the app stores actual vs. predicted yield and computes the **cost per kg** from the plot's expenses.

### 📅 5. Plans the season

Creating a plot with a crop and planting date generates a **crop calendar** automatically:

```mermaid
timeline
    title Auto-generated calendar for each plot
    Day 0 : 🌱 Planting
    Day 14 : 💧 First irrigation
    Day 25 : 🧪 First fertilization
    40% of growth period : 🔍 Leaf inspection
    Growth days : 🌾 Expected harvest
```

The farmer can add and complete activities: irrigation, fertilization, inspection, planting and harvest.

### 💰 6. Tracks money and harvests

An expense ledger by category (seeds, fertilizer, labor, irrigation, equipment, other) in EGP, linked to plots, plus a season history of harvests.

### 🎙️ 7. Talks to the farmer in Egyptian Arabic

The voice assistant takes a typed question or a recorded voice message:

`🎤 speech` ➜ `📝 transcription` ➜ `🧠 answer` ➜ `🔊 spoken reply`

- Spoken reply uses Gemini TTS and falls back to the browser's speech synthesis.
- Answers in simple Egyptian dialect, 3–6 sentences, using the last 8 messages plus the farmer's region and crops as context.
- Never names pesticides or doses. For serious problems it tells the farmer to open a consultation ticket with an engineer.

### 🌦️ 8. Shows the weather for the farmer's region

A 7-day forecast (temperature, rain amount and probability, evapotranspiration, humidity, wind) for **16 Egyptian regions**, from the Delta governorates to Aswan and the New Valley, fetched from Open-Meteo. The last forecast is cached so the irrigation and risk logic keeps working offline.

### 💬 9. Escalates to engineers and handles consultations

Farmers open consultation tickets, optionally linked to a diagnosis. Engineers see them **sorted by priority** (🔴 critical ➜ 🟠 high ➜ 🟡 medium ➜ 🟢 low) with the AI's summary and can:

- ✅ **Answer and confirm** the AI diagnosis, or ✏️ **correct** the disease name
- ❓ **Ask for more info**: the ticket goes to *awaiting farmer*, the farmer is notified and can attach a follow-up photo
- 🔒 **Close** the ticket

The diagnosis record is updated with the engineer's verdict (`confirmed`, `corrected`, `more_info`) and the farmer is notified.

### 🚨 10. Detects outbreaks and publishes official warnings

This is the part that connects individual farms to the national picture.

```mermaid
stateDiagram-v2
    direction LR
    [*] --> draft: AI anomaly detection + engineer
    draft --> engineer_confirmed: engineer confirms
    draft --> rejected: engineer rejects
    engineer_confirmed --> approved: authority approves
    engineer_confirmed --> revision_requested: authority sends back
    revision_requested --> draft: engineer revises
    approved --> [*]

    classDef pending fill:#fef3c7,stroke:#d97706,color:#78350f
    classDef good fill:#dcfce7,stroke:#16a34a,color:#14532d
    classDef bad fill:#fee2e2,stroke:#dc2626,color:#7f1d1d
    class draft,engineer_confirmed,revision_requested pending
    class approved good
    class rejected bad
```

1. 🔎 Engineers and authorities run **AI anomaly detection** over all diagnoses grouped by region, crop and disease. It returns suspicious clusters (case count, severity, confidence, evidence) and a draft of public guidance.
2. 🧑‍🔬 An engineer turns an anomaly into a **draft alert** and confirms or rejects it.
3. 🏛️ An authority **approves and publishes** it with guidance, or **sends it back** for revision.
4. 📢 Once `approved`, the alert shows up for every farmer, a notification goes out, and it raises the risk score of matching plots in that region and crop.

> [!NOTE]
> Authorities only ever see **anonymized regional data**: no farmer names, emails or phone numbers.

### 🛠️ 11. Administration

- 🔁 Change a user's role
- 📨 **Pre-register engineers and authorities** by email (role invite). When that person signs in they receive the invited role automatically; everyone else starts as a farmer
- 🌽 Manage the **crop catalog** (Arabic/English name, season, growth days, water need, optimal soil moisture range, guidelines) that the irrigation, risk and calendar logic depend on
- 📜 Review the **activity log** of admin actions

### 📶 12. Works with poor connectivity

- Installable PWA (RTL) with a service worker for cached assets.
- Farms, plots, activities, expenses, consultations and harvests created offline go into a **local queue** and sync to Firestore when the connection returns. Queued items are de-duplicated per document, and failed items are kept with their error.
- A warning appears when local storage nears its budget, and an indicator shows online/offline status.

---

## 🔐 Privacy & security

- 🙈 Farmer email and phone are stored only in the user's own profile; diagnoses and alerts shared with engineers and authorities are anonymized.
- 🧱 Firestore rules enforce ownership (`ownerId`), forbid users from changing their own role, require parent documents to exist and belong to the caller, require server timestamps, and let farmers read only `approved` alerts.
- 🔑 The Gemini key is used only on the server.
- 🧪 See `security_spec.md` and `firestore.rules.test.ts` for the 12 adversarial cases the rules must reject.

> [!WARNING]
> In this version **soil moisture is a value stored on the plot** (entered or simulated), not read from a physical sensor, and the "irrigation valve" is a status flag.

## 🧰 Tech stack

| Layer | Technology |
|-------|------------|
| 🎨 Frontend | React 19, TypeScript, Vite, Tailwind CSS 4, Motion, Lucide icons |
| 📲 PWA | `vite-plugin-pwa` (Workbox) |
| ⚙️ Backend | Express (local server) and Vercel serverless functions |
| 🤖 AI | Google Gemini via `@google/genai` (vision, transcription, TTS, text) |
| 🔥 Auth and data | Firebase Authentication and Cloud Firestore |
| ☁️ Weather | Open-Meteo |

## 🗂️ Project structure

```
api/                     Serverless endpoints (diagnose, diagnose-compare, assistant, tts,
                         weather, yield-forecast, irrigation-advice, risk-predict, anomaly-detect)
server/
  geminiService.ts       All AI calls and their prompts/schemas
  weatherService.ts      Open-Meteo client + 16 Egyptian regions
src/
  App.tsx                Auth, live Firestore listeners, routing by role
  components/            Farmer / Engineer / Authority / Admin workspaces,
                         landing + sign-in, voice assistant, PWA + offline UI
  lib/
    agronomyEngine.ts    Irrigation decision, risk score, crop calendar
    imageQuality.ts      Photo quality check + compression
    offlineQueue.ts      Offline write queue + sync
server.ts                Express: mounts /api/* and serves Vite (dev) or dist (prod)
firestore.rules          Security rules
firebase-blueprint.json  Firestore entity schemas
```

## 🚀 Run it

```bash
npm install
cp .env.example .env        # set GEMINI_API_KEY
npm run dev                 # http://localhost:3000
```

You also need a Firebase project (Authentication and Firestore): put its web config in `firebase-applet-config.json` and deploy `firestore.rules`.

> [!TIP]
> The bootstrap admin email is set inside `firestore.rules`. Change it to your own before deploying.

| Script | Purpose |
|--------|---------|
| `npm run dev` / `npm start` | Start the server |
| `npm run build` | Production build to `dist/` |
| `npm run lint` | Type-check |

Deploys to **Vercel** out of the box (`vercel.json`). Set `GEMINI_API_KEY` in the project's environment variables.

## 🎧 How it was built

This project was built with **vibe coding**: the application was developed by describing the requirements, use cases and workflows (from the SAD documents below) to an AI coding assistant in natural language and iterating on the generated code, rather than writing every line by hand. The analysis and design documents, the requirements, and the review and testing of the result are the team's own work.

## 📚 Project documents

`public/assets/aistudio/` contains the course documents: the final SAD report, use cases, and activity diagrams for the 8 core processes.

<div align="center">

---

🌱 **غرس | Ghars** 🌱

</div>
