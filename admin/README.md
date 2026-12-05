# Veko Admin Portal

Standalone Next.js App Router admin portal for managing Veko users, plans, RevenueCat subscriptions, Gemini Live voice costs, and live `app_config` paywall settings.

## Local Development

```bash
cd admin
cp .env.example .env.local
npm install
npm run dev
```

Open [http://localhost:3001](http://localhost:3001).

## Deploy to Vercel

1. Import the `veko-learningagent` repository in Vercel.
2. Set **Root Directory** to `admin`.
3. Add environment variable:
   - `VEKO_BACKEND_URL` = `https://veko-backend.onrender.com`
4. Ensure your Render backend (`veko-backend`) has:
   - `ADMIN_EMAIL` (default: `admin@veko.app`)
   - `ADMIN_PASSWORD` (your chosen strong admin password)
5. Deploy!
