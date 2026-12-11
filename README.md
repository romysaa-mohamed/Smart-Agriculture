[README (1).md](https://github.com/user-attachments/files/36212378/README.1.md)
# 🌱 Ghars: Smart Agriculture & Crop Disease Management

**Ghars** is an Arabic (RTL) progressive web app for Egyptian agriculture. A farmer photographs a sick plant and gets an AI diagnosis; the app tells them when to irrigate, how risky each plot is, and what yield to expect. Serious cases are escalated to an agricultural engineer, and engineers and authorities turn clusters of cases into official, region-wide outbreak warnings that reach every farmer.

---

## The big picture

```
 Farmer                       Engineer                      Authority
   │                             │                              │
   │ photo of sick leaf          │                              │
   ├──► AI diagnosis             │                              │
   │     (disease, severity,     │                              │
   │      confidence, advice)    │                              │
   │        │ low confidence / serious                          │
   │        └──► consultation ──►│ confirms / corrects /        │
   │             ticket          │ asks for more info           │
   │◄────────── notification ────┤                              │
   │                             │ AI scans all cases for       │
   │                             │ regional clusters            │
   │                             ├──► draft outbreak alert ────►│ approves or
   │                             │                              │ sends back
   │◄──────────── approved alert shown to every farmer in region┤
```

## What the app does

### 1. Diagnoses crop diseases from a photo
- **Photo quality check on the device** before anything is sent: average brightness and a Laplacian sharpness test on a 128×128 sample. A dark, over-exposed or blurry photo is flagged with a tip in Arabic ("hold the phone steady and move closer to the leaf").
- The photo is resized to 1024 px for the model, and a small thumbnail is stored with the diagnosis.
- The server sends the photo, crop, region and the farmer's notes to Gemini Vision and gets a structured result: **disease name, severity** (`none` / `low` / `medium` / `high` / `critical`), **confidence** (0–100) and **guidance in Arabic**.
- **Safety rules built into the prompt:** the model may never name a pesticide (commercial or chemical) or suggest a dose. Advice is limited to general preventive practice (remove infected leaves, adjust irrigation, improve ventilation, consult an engineer).
- **Automatic escalation:** a case is referred to an engineer when the model says so, or confidence is below 75%, or severity is `high` or `critical`.
- Every result carries a disclaimer that it is indicative and doesn't replace an engineer.
- **Follow-up comparison:** upload a new photo of the same plant and the AI compares it with the previous one, reporting whether it **improved, stayed stable, or worsened**, with next steps.

### 2. Tells the farmer when and how much to irrigate
`agronomyEngine.ts` makes the decision from the plot's soil moisture, the crop's optimal moisture range (from the crop catalog) and the 48-hour forecast:

| Condition | Decision |
|-----------|----------|
| Soil moisture ≥ crop's max | **Delay** — soil is wet enough |
| Rain probability ≥ 55% or ≥ 4 mm expected in 2 days | **Delay** — rain is coming |
| Soil moisture < crop's min | **Irrigate** — recommended depth is the deficit, clamped to 12–45 mm |
| Otherwise | **No irrigation needed** — soil is in range |

Each decision lists its reasons in Arabic (for example, evapotranspiration and max temperature). If the plot's valve is marked online and the phone is online, the plot is flagged as eligible for **automatic irrigation**; otherwise it stays manual. An AI-written irrigation recommendation (best time of day, depth, reasons) is also available.

### 3. Scores the risk of each plot
Each plot gets a 0–100 risk score, labeled low / medium / high (≥ 35 medium, ≥ 60 high), built from:

- soil moisture far outside the crop's range
- heat wave (max temperature ≥ 37 °C)
- high air humidity (≥ 78%), which favors fungal disease
- recent `high`/`critical` diagnoses on the plot (or `medium` ones, at a lower weight)
- an **officially approved outbreak alert** in the plot's region for the same crop

The farmer sees the list of factors behind the score, and can ask the AI for a written risk prediction with preventive actions.

### 4. Forecasts the yield
Given the crop, area (feddans), region, season, soil moisture, planting date, weather and the farmer's **past harvests of the same crop**, the AI predicts the yield in kg, an estimated harvest window, and an explanation. When the farmer records the real harvest, the app stores actual vs. predicted yield and computes **cost per kg** from the plot's expenses.

### 5. Plans the season
Creating a plot with a crop and planting date generates a **crop calendar** automatically: planting, first irrigation (day 14), first fertilization (day 25), a leaf inspection at 40% of the growth period, and the expected harvest date (from the crop's growth days). The farmer can add and complete activities (irrigation, fertilization, inspection, planting, harvest).

### 6. Tracks money and harvests
An expense ledger by category (seeds, fertilizer, labor, irrigation, equipment, other) in EGP, linked to plots, plus a season history of harvests.

### 7. Talks to the farmer in Egyptian Arabic
The voice assistant takes a typed question or a recorded voice message:
speech → text (transcription) → answer → spoken reply (Gemini TTS, falling back to the browser's speech synthesis).
- Answers in simple Egyptian dialect, 3–6 sentences, using the last 8 messages plus the farmer's region and crops as context.
- Never names pesticides or doses. For serious problems it tells the farmer to open a consultation ticket with an engineer.

### 8. Shows the weather for the farmer's region
A 7-day forecast (temperature, rain amount and probability, evapotranspiration, humidity, wind) for 16 Egyptian regions from Delta governorates to Aswan and the New Valley, fetched from Open-Meteo. The last forecast is cached so the irrigation and risk logic still works offline.

### 9. Escalates to engineers and handles consultations
Farmers open consultation tickets (optionally linked to a diagnosis). Engineers see tickets **sorted by priority** (critical → low) with the AI's summary and can:
- **Answer and confirm** the AI diagnosis, or **correct** the disease name;
- **Ask for more info** — the ticket goes to *awaiting farmer*, the farmer gets a notification and can attach a follow-up photo;
- **Close** the ticket.

The diagnosis record is updated with the engineer's verdict (`confirmed`, `corrected`, `more_info`), and the farmer is notified.

### 10. Detects outbreaks and publishes official warnings
This is the part that connects individual farms to the national picture:

1. Engineers (and authorities) run **AI anomaly detection** over all diagnoses grouped by region, crop and disease. It returns suspicious clusters (case count, severity, confidence, evidence) and a draft of public guidance.
2. An engineer turns an anomaly into a **draft outbreak alert** and confirms it (`draft → engineer_confirmed`) or rejects it.
3. An authority user reviews it and either **approves and publishes** it with guidance, or **sends it back** for revision (`revision_requested`).
4. Once `approved`, the alert shows up for every farmer, a notification goes out, and it raises the risk score of matching plots in that region and crop.

Authorities only ever see **anonymized regional data** — no farmer names, emails or phones.

### 11. Administration
Admins can:
- change a user's role;
- **pre-register engineers and authorities** by email (role invite) — when that person signs in, they get the invited role automatically; everyone else starts as a farmer;
- manage the **crop catalog** (Arabic/English name, season, growth days, water need, optimal soil moisture range, guidelines) that the irrigation, risk and calendar logic depend on;
- review the **activity log** of admin actions.

### 12. Works with poor connectivity
- Installable PWA (Arabic, RTL) with a service worker for cached assets.
- Farms, plots, activities, expenses, consultations and harvests created offline go into a **local queue** and sync to Firestore when the connection is back. Queued items are de-duplicated per document and failed items are kept with their error.
- A warning appears when local storage nears its budget; an indicator shows online/offline status.

## Roles at a glance

| Role | Can do |
|------|--------|
| **Farmer** | Manage farms/plots, diagnose, irrigate, forecast, voice assistant, expenses, harvests, open consultations, see approved alerts |
| **Engineer** | Review referred cases, answer tickets, correct diagnoses, run anomaly detection, draft and confirm alerts |
| **Authority** | See anonymized regional reports, approve or return outbreak alerts, run anomaly detection |
| **Admin** | Manage roles, invites, crop catalog, activity log |

## Privacy & security
- Farmer email and phone are stored only in the user's own profile; diagnoses and alerts shared with engineers/authorities are anonymized.
- Firestore rules enforce ownership (`ownerId`), forbid users from changing their own role, require parent documents to exist and belong to the caller, require server timestamps, and allow farmers to read only `approved` alerts.
- The Gemini key is used only on the server.
- See `security_spec.md` and `firestore.rules.test.ts` for the 12 adversarial cases the rules must reject.

> ⚠️ In this version, **soil moisture is a value stored on the plot** (entered or simulated), not read from a physical sensor, and the "irrigation valve" is a status flag.

## Tech stack

React 19 · TypeScript · Vite · Tailwind CSS 4 · Firebase Auth + Firestore · Google Gemini (`@google/genai`) · Open-Meteo · `vite-plugin-pwa` · Express (local server) · Vercel serverless functions

## Project structure

```
api/                   Serverless endpoints (diagnose, diagnose-compare, assistant, tts,
                       weather, yield-forecast, irrigation-advice, risk-predict, anomaly-detect)
server/
  geminiService.ts     All AI calls and their prompts/schemas
  weatherService.ts    Open-Meteo client + 16 Egyptian regions
src/
  App.tsx              Auth, live Firestore listeners, routing by role
  components/          Farmer / Engineer / Authority / Admin workspaces,
                       landing + sign-in, voice assistant, PWA + offline UI
  lib/
    agronomyEngine.ts  Irrigation decision, risk score, crop calendar
    imageQuality.ts    Photo quality check + compression
    offlineQueue.ts    Offline write queue + sync
server.ts              Express: mounts /api/* and serves Vite (dev) or dist (prod)
firestore.rules        Security rules
firebase-blueprint.json  Firestore entity schemas
```

## Run it

```bash
npm install
cp .env.example .env        # set GEMINI_API_KEY
npm run dev                 # http://localhost:3000
```

You also need a Firebase project (Authentication + Firestore): put its web config in `firebase-applet-config.json` and deploy `firestore.rules`. The bootstrap admin email is set inside `firestore.rules`; change it to yours.

| Script | Purpose |
|--------|---------|
| `npm run dev` / `npm start` | Start the server |
| `npm run build` | Production build to `dist/` |
| `npm run lint` | Type-check |

Deploys to **Vercel** out of the box (`vercel.json`); set `GEMINI_API_KEY` in the project's environment variables.

## How it was built

This project was built with **vibe coding**: the application was developed by describing the requirements, use cases and workflows (from the SAD documents below) to an AI coding assistant in natural language and iterating on the generated code, rather than writing every line by hand. The analysis and design documents, the requirements, and the review and testing of the result are the team's own work.

## Project documents

`public/assets/aistudio/` contains the course documents: the final SAD report, use cases, and activity diagrams for the 8 core processes.
