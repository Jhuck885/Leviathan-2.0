# Leviathan Path A — Vercel bridge (shared drafts + self-register)

Production remains **on-site Windows server**. This is the interim so writers can work now.

**Domain:** `https://mcidocs.xyz` (Namecheap → Vercel project **leviathan**)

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
NEXTAUTH_URL=https://mcidocs.xyz
LEVIATHAN_ALLOWED_EMAILS=jhuckabee@motorcontrols.com,ysantos@motorcontrols.com,hbowden@motorcontrols.com
```

(Emails are matched case-insensitively.)

## 3. Push schema

```bash
npx prisma db push
```

Or one-time Vercel build: `prisma generate && prisma db push && next build`

## 4. Domain: Namecheap → Vercel

### A. Add domain in Vercel
1. https://vercel.com → project **leviathan** → **Settings** → **Domains**
2. Add `mcidocs.xyz` and `www.mcidocs.xyz`
3. Vercel will show the DNS records it expects (usually A + CNAME)

### B. Namecheap DNS (Advanced DNS)
For apex `mcidocs.xyz`:
| Type | Host | Value |
|------|------|-------|
| **A** | `@` | `76.76.21.21` |
| **CNAME** | `www` | `cname.vercel-dns.com` |

(If Vercel shows different values on the Domains page, use those.)

Remove any old A/AAAA/CNAME/URL Redirect records that conflict.

DNS can take 5–60 minutes. Vercel marks the domain **Valid** when SSL is ready.

### C. Env after domain works
Set `NEXTAUTH_URL=https://mcidocs.xyz` and redeploy so login cookies work on the custom domain.

## 5. Deploy & register

1. Redeploy production after env + domain
2. Open `https://mcidocs.xyz/register`
3. Each writer creates their own password
4. Sign in → Save Draft → shared on **Saved drafts**

## 6. Windows later

Same app: `next build && next start` on the intranet host. Same DB or migrate to on-site Postgres/SQL Server.
