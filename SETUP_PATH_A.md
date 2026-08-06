# Leviathan Path A — Vercel bridge (shared drafts + login)

Production remains **on-site Windows server**. This is the interim so the three writers can work now.

## 1. Database (Neon — 5 minutes)

1. Go to https://neon.tech → create free project
2. Copy the connection string
3. Vercel → Project → Settings → Environment Variables:
   - `DATABASE_URL` = that string (Production + Preview)

## 2. Auth env vars (Vercel)

```
NEXTAUTH_SECRET=<run: openssl rand -base64 32>
NEXTAUTH_URL=https://leviathan-smoky.vercel.app
LEVIATHAN_USERS=person1@motorcontrols.com:TempPass11,person2@motorcontrols.com:TempPass22,person3@motorcontrols.com:TempPass33
```

Rules:
- Email **must** end with `@motorcontrols.com`
- Password min 8 characters
- Exactly the three people who should have access

## 3. Push schema

From the repo (or Vercel build with `prisma db push` in a one-off):

```bash
npx prisma db push
```

Or add to Vercel build command temporarily:
`prisma generate && prisma db push && next build`

After first successful push, build can be:
`prisma generate && next build`

## 4. Deploy

Push to `feat/nextjs-scaffold` (or merge to the branch Vercel deploys). Hard-refresh.

You should see **Sign in** → then generator + **Saved drafts** list.

## 5. Domain (optional)

Point your domain DNS to Vercel. Set `NEXTAUTH_URL` to that domain.

## 6. Windows later (Phase B)

Same app:

```bash
next build && next start
```

Point `DATABASE_URL` at on-site Postgres or SQL Server (Prisma). Auth can stay env users or move to Entra.

## Draft behavior

- **Save Draft** writes to Postgres (shared across the three users + any browser)
- PDF pack binaries are still stripped (re-attach after reload) — same as before
- If `DATABASE_URL` is missing, Save falls back to this-browser localStorage and shows a warning
