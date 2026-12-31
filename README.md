# MessMate

**Smart Hostel Meal Demand Forecasting & Surplus Food Management**

Built by **Team Squad** for **OpenVerse '26**, MessMate connects hostel students and kitchen staff in one web app so mess kitchens can plan meals from live student responses instead of rough headcount estimates—reducing avoidable overcooking, handling weekend/holiday absences, and making surplus food easier to share with local NGOs.

---

## Live Links & Judge Access

* **Live Demo:** [https://messmate-5088.ai.studio/](https://messmate-5088.ai.studio/)
* **GitHub Repository:** [https://github.com/dakshkalaria17/MessMate](https://github.com/dakshkalaria17/MessMate)
* **Kitchen Admin PIN:** `1234`

> **Note:** The hosted demo runs on free-tier managed hosting, so the first visit after an idle period may take a few seconds to wake up.

---

## Problem & Solution

* **Problem:** Hostel kitchens often cook from rough estimates, leading to food waste when students skip meals or leave campus for weekends/holidays, and occasional shortages when turnout spikes unexpectedly.
* **Solution:** Students confirm meal plans or bulk-skip leave dates in advance in just a few taps, while kitchen managers view live headcounts, Gemini AI summaries of skip patterns, and a surplus alert workflow for NGOs.

---

## Key Features

* **1-Tap Student Meal Polling:** Students mark **Eating** or **Skipping** for upcoming meals so staff get clearer pre-cooking counts.
* **Going Home / Bulk-Skip Leave Management:** Students traveling home for weekends or holidays log their absence once, automatically updating kitchen demand across multiple days.
* **Kitchen Admin Dashboard (PIN-Protected):** Unlocked with PIN `1234`, providing live pre-cooking headcounts, turnout buffer views, and skip insights.
* **AI-Powered Menu Insights:** Uses the **Google Gemini API** (`@google/genai`) to summarize skip reasons and turnout trends into practical kitchen takeaways.
* **NGO Surplus Food Alerts:** Helps staff trigger surplus food notifications via WhatsApp deep-links when leftover food is available for donation.
* **Impact Tracking:** Converts live turnout differences into estimated meal-to-waste impact visibility.

---

## How to Test in 30 Seconds

1. Open the [live demo](https://messmate-5088.ai.studio/).
2. Submit a **Meal Poll** vote (**Eating** or **Skipping**) from the student view.
3. Try the **Going Home** feature to mark a multi-day leave.
4. Open the **Kitchen Admin Dashboard**, enter PIN **`1234`**, and review live counts and the Gemini AI insights panel.

---

## Tech Stack

| Layer | Technologies |
| :--- | :--- |
| **Frontend** | React 19, Vite 8, Tailwind CSS v4, Lucide React |
| **Backend** | Node.js, Express 4, TypeScript (`server.ts`), `dotenv` |
| **AI Integration** | Google Gemini API (`@google/genai`) |
| **Database Rules** | Cloud Firestore security rules (`firestore.rules`) |
| **Hosting & VCS** | Google AI Studio (managed Cloud Run), GitHub |

---

## Architecture Flow

**Student Inputs** (Meal Poll & Going Home Leave) → **Express Backend (`server.ts`) + Gemini API** → **Kitchen Admin Dashboard & NGO Surplus Alerts**

---

## Running Locally

### 1. Clone the repository
```bash
git clone [https://github.com/dakshkalaria17/MessMate.git](https://github.com/dakshkalaria17/MessMate.git)
cd MessMate
```

### 2. Install dependencies
Use `--legacy-peer-deps` to avoid the peer-dependency conflict between `esbuild` `^0.25.0` and `vite` `8.4.x`:
```bash
npm install --legacy-peer-deps
```

### 3. Configure environment variables
Create a `.env` file in the project root (do **not** commit real keys to GitHub):
```env
GEMINI_API_KEY=your_gemini_api_key
ADMIN_PIN=1234
```

### 4. Build and start the server
```bash
npm run build
npm start
```
*(If your local Node.js version does not execute TypeScript files directly via `node server.ts`, run `npx tsx server.ts` instead of `npm start`.)*

---

## Current Limitations & Roadmap

* **Current Limits:** Demo hosting scales to zero when idle (causing a brief wake-up pause), free-tier Gemini API requests share per-project rate limits, and admin access uses a shared demo PIN (`1234`).
* **Planned Improvements:** Student roll-number authentication with meal cut-off reminders, weekly turnout/waste trend charts, and two-way NGO pickup confirmation tracking.

---

## Team Squad (OpenVerse '26)

* **Shikha Parekh** — Team Leader
* **Daksh Kalaria** — UI/UX Design
* **Binit Kumar Singh** — Core Functionality
* **Anjali Somani** — Research & Testing
