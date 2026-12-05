# Veko Admin Portal

Standalone Next.js App Router admin portal for managing Veko users, plans, RevenueCat subscriptions, Gemini Live voice costs, and live `app_config` paywall settings.

Authentication uses **Sign in with Google** (reusing Veko's existing Google OAuth credentials) locked to the `ADMIN_EMAILS` allowlist on the backend — zero passwords to manage.

## Local Development

```bash
cd admin
cp .env.example .env.local
npm install
npm run dev
```

Open [http://localhost:3001](http://localhost:3001) and click **Continue with Google**.

## Deploy to Vercel

1. Import the `veko-learningagent` repository in Vercel.
2. Set **Root Directory** to `admin`.
3. Add environment variable:
   - `VEKO_BACKEND_URL` = `https://veko-backend.onrender.com`
4. Deploy — then click **Continue with Google** using an allowlisted email (`ADMIN_EMAILS` on Render, default `winnerbrown9@gmail.com`).
5. *(Optional)* If you attach a custom domain to Vercel later, add `ADMIN_PORTAL_URL=https://admin.yourdomain.com` on Render.
