# Deploying AgriSense for free

This guide puts the whole app online at a public HTTPS URL using only free tiers:

| Piece | Service | Cost |
|---|---|---|
| App (FastAPI + built React site) | Render Web Service (Docker) | Free |
| Database (users, prediction history) | Neon Postgres | Free, no expiry |

The React site is built into the same image and served by FastAPI, so the browser
talks to **one origin**. That is what makes login cookies work without CORS or
third-party-cookie issues.

> Free managed MySQL is no longer available (Aiven retired its free MySQL plan in
> November 2026). The database layer is plain SQLAlchemy ORM, so it runs on
> Postgres without changes. If you must use MySQL, point `AGRISENSE_DATABASE_URL`
> at any MySQL server (`mysql+pymysql://...`) instead.

---

## 1. Push your code to GitHub

Render deploys from a Git repository, so commit and push first:

```powershell
cd D:\Clg_Project
git add -A
git commit -m "Prepare free deployment"
git push origin main
```

(`git status` showed many uncommitted changes — they must be pushed or Render
will build an old version.)

---

## 2. Create the free database (Neon)

1. Sign up at <https://neon.com> (free, no card).
2. Create a project and a database (the default `neondb` is fine).
3. Open **Connection details** and copy the **pooled** connection string. It looks like:
   ```
   postgresql://USER:PASSWORD@ep-xxxx-pooler.region.aws.neon.tech/neondb?sslmode=require
   ```
4. Keep it safe — you paste it into Render in the next step.

The app creates its own tables on first start (`Base.metadata.create_all`), so
there is no SQL to run.

---

## 3. Deploy on Render

### Option A — Blueprint (uses `render.yaml` in this repo)

1. In Render: **New → Blueprint**, pick your repo.
2. Render reads `render.yaml` and shows one web service.
3. When prompted for `AGRISENSE_DATABASE_URL`, paste the Neon connection string.
4. Click **Apply**. The first build takes a few minutes.
5. Your site is at `https://agrisense-xxxx.onrender.com`.

### Option B — manual dashboard

1. **New → Web Service**, pick your repo.
2. Settings:
   - **Runtime:** Docker
   - **Root Directory:** `agrisense`
   - **Dockerfile Path:** `backend/Dockerfile`
   - **Plan:** Free
3. Environment variables:
   - `AGRISENSE_ENVIRONMENT` = `production`
   - `AGRISENSE_DATABASE_URL` = your Neon connection string
   - `AGRISENSE_SESSION_SECRET` = a long random value (or let Render generate one)
4. **Create Web Service**.

`PORT` is set automatically by Render; the Dockerfile already honours it.
`AGRISENSE_ENVIRONMENT=production` makes session cookies `Secure` so login works
over HTTPS.

---

## 4. Verify

- Open the site URL — the dashboard should load.
- Register an account, log in, run a prediction, and open **My history**.
- `https://YOUR-APP.onrender.com/health` should return JSON with the model version.
- `https://YOUR-APP.onrender.com/docs` still serves the API docs.

---

## 5. Things to know about the free tier

- **Cold starts:** Render's free web service sleeps after ~15 minutes without
  traffic and takes about a minute to wake. Open the site a minute before a demo.
- **512 MB RAM:** enough for this model, but avoid heavy concurrent use.
- **Neon autosuspend:** the database sleeps after a few idle minutes and wakes on
  the next query; `pool_pre_ping` already handles stale connections.
- **Data:** Neon free has ~1 GB storage. Back up users/history if it matters:
  ```powershell
  # from a machine with psql, using your Neon URL
  pg_dump "postgresql://USER:PASSWORD@HOST/neondb?sslmode=require" > agrisense.sql
  ```

---

## 6. Optional: custom domain + HTTPS

Render provides HTTPS for `*.onrender.com` automatically. To use your own domain:
**Service → Settings → Custom Domains**, add the domain, and create the shown
`CNAME` at your DNS provider. Render issues the TLS certificate for free.

---

## 7. Re-deploying

Every `git push` to the connected branch triggers a rebuild (Blueprint sets
`autoDeploy: true`). Environment/service changes can be applied from the Render
dashboard.
