# Leviathan Path A — Vercel bridge (shared drafts + self-register)

Production remains **on-site Windows server**. This is the interim so writers can work now.

**No Supabase.** Auth + drafts use the same Neon/Postgres database via Prisma.

## Approved writers

| Email |
|-------|
| jhuckabee@motorcontrols.com |
| YSantos@motorcontrols.com |
| hbowden@motorcontrols.com |

Each person registers at `/register` and chooses their own password.

## 1. Database (Neon — ~5 minutes)

1. https://neon.tech → free project → copy connection string  
2. Vercel → Settings → Environment Variables:  
   - `DATABASE_URL` = connection string (Production + Preview)

## 2. Auth env vars (Vercel)

```
NEXTAUTH_SECRET=<openssl rand -base64 32>
NEXTAUTH_URL=https://leviathan-smoky.vercel.app
LEVIATHAN_ALLOWED_EMAILS=jhuckabee@motorcontrols.com,ysantos@motorcontrols.com,hbowden@motorcontrols.com
```

(Emails are matched case-insensitively.)

## 3. Push schema

```bash
npx prisma db push
```

Or one-time Vercel build: `prisma generate && prisma db push && next build`

## 4. Deploy & register

1. Redeploy `feat/nextjs-scaffold`
2. Each writer opens `/register` → creates their own password
3. Sign in at `/login`
4. Save Draft → shared on the **Saved drafts** list for all three

## 5. Domain (optional)

Point DNS at Vercel. Set `NEXTAUTH_URL` to that domain.

## 6. Windows later

Same app: `next build && next start` on the intranet host. Same DB or migrate to on-site Postgres/SQL Server.
