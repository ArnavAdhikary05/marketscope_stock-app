<div align="center">
  <img src="public/assets/images/logo.png" alt="Market Scope Logo" width="220" />

  <h3>AI-Powered Stock Market Tracking, ARIMA Forecasting &amp; Financial Research</h3>

  <p>
    <img src="https://img.shields.io/badge/Next.js-15.5-black?style=for-the-badge&logo=next.js&logoColor=white" alt="Next.js" />
    <img src="https://img.shields.io/badge/React-19-20232A?style=for-the-badge&logo=react&logoColor=61DAFB" alt="React 19" />
    <img src="https://img.shields.io/badge/TypeScript-5-3178C6?style=for-the-badge&logo=typescript&logoColor=white" alt="TypeScript" />
    <img src="https://img.shields.io/badge/TailwindCSS-v4-38B2AC?style=for-the-badge&logo=tailwind-css&logoColor=white" alt="Tailwind CSS" />
    <img src="https://img.shields.io/badge/MongoDB-Atlas-00A35C?style=for-the-badge&logo=mongodb&logoColor=white" alt="MongoDB" />
    <img src="https://img.shields.io/badge/Gemini-AI-4285F4?style=for-the-badge&logo=googlegemini&logoColor=white" alt="Google Gemini" />
    <img src="https://img.shields.io/badge/Docker-Ready-2496ED?style=for-the-badge&logo=docker&logoColor=white" alt="Docker" />
  </p>

  <br />
  <img src="public/assets/images/dashboard.png" alt="Market Scope Dashboard Preview" width="90%" style="border-radius: 12px;" />
</div>

---

## Overview

**Market Scope** (**MarketScope AI**) is a full-stack stock market intelligence, time-series forecasting, and conversational financial research platform built with **Next.js 15**, **TypeScript**, **MongoDB**, **Better Auth**, **Finnhub**, **Yahoo Finance**, **Inngest**, and **Google Gemini**.

It unifies live market screening, technical and fundamental analytics, a 30-day **ARIMA** stock price prediction engine, persistent watchlists with automated price alerts, and **Buddy**—an interactive AI financial research assistant.

---

## Key Features

- **Real-Time Market Dashboard (`/`)**
  - Interactive TradingView **Market Overview**, **Stock Heatmap**, **Top Stories Timeline**, and **Market Quotes** widgets in a dark financial UI.
- **Fast Global Stock Search (`Ctrl/Cmd + K`)**
  - Debounced Finnhub symbol/company search with rate-limit-resilient TTL caching and one-click **Watchlist** star toggles.
- **Stock Screening & Details (`/stocks/[symbol]`)**
  - Live TradingView symbol header, Candlestick & Baseline charts, Company Profile, and Financials.
  - Native **Technical & Analyst Summary** powered by Finnhub (analyst consensus bar, 52-week range, `5D / 13W / 52W / YTD` returns, Day Range, Beta, and 10D Avg Volume).
- **30-Day ARIMA Price Prediction (`lib/prediction/arima.ts`)**
  - Pure-TypeScript two-stage Hannan–Rissanen **ARIMA(p, d, q)** engine with 7-day rolling mean smoothing, Augmented Dickey–Fuller (ADF) stationarity differencing, `StandardScaler` normalization, and **95% confidence intervals**.
  - Evaluates **Price RMSE**, **Scaled RMSE**, **MAE**, **MAPE %**, and **Directional Accuracy %** on a 30-day holdout split.
  - Interactive **Line, Candlestick, Bar, and Area** visualizations, `1M / 3M / 6M / All` history ranges, hover crosshairs, and a 30-day forecast data table.
- **Buddy AI Financial Research Assistant (`/buddy` & Floating Widget)**
  - Powered by **Google Gemini** (`gemini-flash-lite-latest`) with SSE streaming and 7 live backend tools (`lib/buddy/tools.ts`).
  - Supports stock research, ARIMA forecasting with **SHAP/LIME-style** local feature attributions, lexicon-based news sentiment analysis, multi-stock comparisons, portfolio risk analysis (`volatility`, `max drawdown`, `Sharpe-like ratio`), and 1-year `SMA-20` / `Buy & Hold` backtesting.
  - Persistent MongoDB conversation history, inline interactive charts, source/timestamp citations, and downloadable Markdown (`.md`) research reports.
- **Watchlist & Automated Price Alerts (`/watchlist`)**
  - MongoDB-backed watchlist enriched with live prices, market cap, P/E ratio, and curated company news.
  - Custom upper/lower price threshold alerts monitored every 15 minutes by **Inngest** (`checkPriceAlerts`) with HTML email notifications via **Nodemailer**.
- **Automated Email Workflows**
  - Personalized AI welcome emails on sign-up (`sendSignUpEmail` with direct Nodemailer fallback) and daily AI-summarized market news digests (`sendDailyNewsSummary`).

---

## Project Structure

```text
market-scope-app-v2/
├── app/
│   ├── (auth)/                 # Sign-in & Sign-up pages with Better Auth
│   ├── (root)/                 # Protected Dashboard, Watchlist, Buddy AI, Stock Details
│   └── api/
│       ├── buddy/              # SSE chat endpoint & session history CRUD
│       └── inngest/            # Inngest webhook handler
├── components/
│   ├── buddy/                  # BuddyChatInterface, BuddyFloatingWidget, BuddyChart, BuddyMarkdown
│   ├── forms/                  # Reusable form fields & country selector
│   └── ui/                     # Radix-based UI primitives
├── database/
│   ├── mongoose.ts             # Cached MongoDB connection
│   └── models/                 # Watchlist, Alert, ChatSession schemas
├── lib/
│   ├── actions/                # Server Actions (auth, finnhub, prediction, watchlist, alert, user)
│   ├── better-auth/            # Better Auth + MongoDB adapter config
│   ├── buddy/                  # Gemini tool declarations & execution handlers
│   ├── inngest/                # Background workflows & AI prompts
│   ├── nodemailer/             # Gmail SMTP transport & Market Scope HTML templates
│   └── prediction/             # Pure-TS ARIMA engine & Yahoo Finance OHLC fetcher
├── public/assets/              # Branded Market Scope logos & dashboard previews
├── scripts/                    # test-db.mjs & test-arima.ts unit tests
├── Dockerfile & docker-compose.yml
└── Explanation.pdf             # Full technical documentation
```

---

## Getting Started (Local Development)

### 1. Prerequisites
- **Node.js 20+** and **npm**
- Accounts / keys for **MongoDB Atlas**, **Finnhub**, **Google AI Studio (Gemini)**, and **Gmail** (App Password for SMTP)

### 2. Install Dependencies
```bash
npm install
```

### 3. Configure Environment Variables
Create a `.env` file in the project root:

```env
NODE_ENV=development
NEXT_PUBLIC_BASE_URL=http://localhost:3000

# FINNHUB
NEXT_PUBLIC_FINNHUB_API_KEY=your_finnhub_api_key
FINNHUB_API_KEY=your_finnhub_api_key
FINNHUB_BASE_URL=https://finnhub.io/api/v1

# MONGODB
MONGODB_URI=mongodb+srv://<user>:<password>@cluster0.mongodb.net/

# BETTER AUTH
BETTER_AUTH_SECRET=your_64_char_random_hex_secret
BETTER_AUTH_URL=http://localhost:3000

# GEMINI
GEMINI_API_KEY=your_gemini_api_key

# NODEMAILER (Gmail App Password)
NODEMAILER_EMAIL=your_email@gmail.com
NODEMAILER_PASSWORD=your_16_char_app_password
```

### 4. Run Verification & Start the App
```powershell
# Verify MongoDB connection & ARIMA unit tests
npm run test:db
npm test

# Run lint & type checks
npm run lint
npx tsc --noEmit

# Start Next.js (Terminal 1)
npm run dev

# Start Inngest dev server (Terminal 2, optional for background emails/alerts)
npx inngest-cli@latest dev --no-discovery -u http://localhost:3000/api/inngest
```

Open [http://localhost:3000](http://localhost:3000) in your browser.

---

## Docker Deployment

Run **Market Scope** and **Inngest** together with Docker Compose:

```powershell
docker compose --env-file .env up --build -d
```

- **Market Scope App**: `http://localhost:3000`
- **Inngest Dashboard**: `http://localhost:8288`

---

<div align="center">
  <img src="public/assets/images/dashboard-preview.png" alt="Market Scope Preview" width="80%" style="border-radius: 10px;" />
  <p><em>Disclaimer: Market Scope and Buddy AI are financial research and educational tools, not autonomous trading bots or financial advisors.</em></p>
</div>
