# Market Scope (MarketScope AI)

An AI-powered stock market tracking, forecasting, and financial research platform built with **Next.js 15**, **TypeScript**, **Tailwind CSS**, **Better Auth**, **MongoDB**, **Inngest**, **Finnhub**, **Yahoo Finance**, and **Google Gemini**.

## Core Features

- **Real-Time Market Dashboard**: Interactive TradingView Market Overview, Stock Heatmap, Top Stories, and Market Quotes widgets.
- **Intelligent Stock Search & Screening**: Fast symbol/company search (`Ctrl/Cmd + K`) with one-click Watchlist toggling.
- **Stock Details & Technical Summary (`/stocks/[symbol]`)**:
  - Live TradingView symbol info, candlestick & baseline charts, company profile, and financials.
  - Native **Technical & Analyst Summary** powered by Finnhub (consensus ratings, 52W range, 5D/13W/52W/YTD returns, Beta, 10D Avg Vol).
- **30-Day ARIMA Price Prediction**:
  - Pure-TypeScript ARIMA forecasting engine (`lib/prediction/arima.ts`) with 7-day rolling mean smoothing, ADF stationarity differencing, `StandardScaler` normalization, and **95% confidence intervals**.
  - Evaluates **RMSE**, **MAE**, **MAPE %**, and **Directional Accuracy %**.
  - Interactive **Line, Candlestick, Bar, and Area** visualizations + 30-day forecast table.
- **Buddy AI Financial Research Assistant (`/buddy` & Floating Widget)**:
  - Powered by **Google Gemini** (`gemini-flash-lite-latest`) with multi-step function calling.
  - Live stock research, ARIMA forecast + **SHAP/LIME-style** local feature attributions, financial news sentiment analysis, multi-stock comparisons, portfolio risk analysis & 1-year SMA-20 / Buy-and-Hold backtesting.
  - Persistent MongoDB conversation history, inline interactive charts, source/timestamp citations, and downloadable Markdown (`.md`) research reports.
- **Watchlist & Price Alerts (`/watchlist`)**:
  - MongoDB-persisted watchlists enriched with live Finnhub quotes, Market Cap, P/E Ratio, and watchlist news.
  - Custom upper/lower price alerts with automated Inngest cron checks (`checkPriceAlerts`) and email notifications via Nodemailer.
- **Automated Emails (Inngest + Nodemailer)**:
  - Personalized AI welcome emails on sign-up (`sendSignUpEmail`), daily AI-summarized market news digests (`sendDailyNewsSummary`), and price alert emails (`sendPriceAlertEmail`).

## Quick Start

1. **Install dependencies**:
   ```bash
   npm install
   ```

2. **Configure `.env`**:
   ```env
   NODE_ENV=development
   NEXT_PUBLIC_BASE_URL=http://localhost:3000

   NEXT_PUBLIC_FINNHUB_API_KEY=your_finnhub_key
   FINNHUB_API_KEY=your_finnhub_key
   FINNHUB_BASE_URL=https://finnhub.io/api/v1

   MONGODB_URI=your_mongodb_uri

   BETTER_AUTH_SECRET=your_random_hex_secret
   BETTER_AUTH_URL=http://localhost:3000

   GEMINI_API_KEY=your_gemini_api_key

   NODEMAILER_EMAIL=your_gmail_address
   NODEMAILER_PASSWORD=your_gmail_app_password
   ```

3. **Run checks & tests**:
   ```bash
   npm run test:db
   npm test
   npm run lint
   npx tsc --noEmit
   ```

4. **Start the development server & Inngest**:
   ```bash
   npm run dev
   npx inngest-cli@latest dev --no-discovery -u http://localhost:3000/api/inngest
   ```
