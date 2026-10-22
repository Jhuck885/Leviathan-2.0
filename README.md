# Leviathan – MCI Document Control & O&M SaaS

Internal Document Number Generator and O&M Manual Builder for Motor Controls Inc.

**Prototype (dev):** https://leviathan-smoky.vercel.app  
**Production target:** private on-site SaaS on a **Windows server** (intranet only — not public internet).

---

## Platform (locked)

| Environment | Role |
|-------------|------|
| **Vercel** | Development / prototype only |
| **Windows server (on-site)** | Production — Node.js (`next start`), network-local access only |

SharePoint Online / SPFx is **not** on the roadmap.

---

## Division branding (locked)

| Doc # prefix | Division | Branding |
|--------------|----------|----------|
| `MCI–PS–…` | Pump Station | **Flowtronex** |
| `MCI–FB–…` | FloBoy | **FloBoy** |
| `MCI–CP–…` | Control Panel | **MCI** |
| `MCI–TRT–…` | Treatment | **WET** |

Document number format (non-negotiable):

```
MCI–[TYPE]-[PROJ NO.]–[CLIENT]–[DESCRIPTION]–[DOC TYPE]–[REVISION]
```

Revision segment: `REV` + value with **no spaces** (e.g. `REV0.1`, `REVA`).

---

## Current status

| Area | Status |
|------|--------|
| Next.js 15 App Router (`feat/nextjs-scaffold`) | Active build |
| Document Number Generator | Working |
| O&M Builder (Flowtronex TOC 1–11) | Active — settle FTX first |
| PDF export + section PDF packs (6–11) | Working |
| Multi-user auth + shared SQL | **Deferred** (not required for Thursday Vercel ship) |

Near-term focus: finish **Flowtronex (PS)** O&M quality on Vercel. Other divisions are copy/paste rebrands after FTX is locked.

---

## Local development

```bash
npm install
npm run dev
```

Open http://localhost:3000

```bash
npm run build
npm start
```

---

## Windows server deployment (production)

IT target: internal host only. High-level steps for the Windows box:

1. Install **Node.js 20 LTS** (or newer).
2. Clone this repo (or copy a release build artifact).
3. On the server:

```bash
npm ci
npm run build
npm start
```

4. Bind to an internal port (default `3000`). Put **IIS** (or another reverse proxy) in front if you need a stable hostname / HTTPS on the LAN.
5. Restrict firewall to **site network only** — do not expose to the public internet.

Optional later: run `node` as a Windows Service (e.g. node-windows / NSSM) so the app starts on boot.

Database and login for multi-user use are **not** required for the single-workstation / browser `localStorage` prototype. Add SQL + auth only when IT is ready for shared concurrent users.

---

## Multi-user auth + SQL (later — not this week)

When multiple people need shared registers and drafts on the Windows host:

- **SQL:** SQL Server on the same network (natural fit) or Postgres  
- **Auth:** simple credentials first, or domain/Entra if IT provides it  
- **Storage:** register + O&M drafts move from browser `localStorage` into the database  

None of that blocks finishing Flowtronex O&M on Vercel by Thursday.

---

## Scripts

| Command | Purpose |
|---------|---------|
| `npm run dev` | Local development |
| `npm run build` | Production build |
| `npm start` | Run production build |
| `npm run lint` | Lint |

---

## Third-party

- DejaVu Sans 2.37 (`public/fonts/dejavu/DejaVuSans.ttf`), unmodified, under the DejaVu fonts license in `public/fonts/dejavu/LICENSE`. The backup text PDF embeds a subset of it for Symbol-menu arrows and the check mark.

## One-time Lev1 register import (CLI)

`scripts/import-lev1-register.ts` copies Lev1's `DocumentRegisterEntry` rows into Lev2. It is a CLI only (no app route), insert-only, and keeps ids, timestamps, status and `supersededBy` chains.

- Dry run (default): `LEV1_DATABASE_URL=… LEV2_RO_DATABASE_URL=… npm run register:import -- --dry-run --out=/abs/dir/outside/repo`. Writes `plan.json`, `plan.sha256`, `report.md` and `report.json`. Both reads run in READ ONLY transactions.
- Rulings for CONFLICT/INVALID rows: `--rulings=file.json` with `{"<lev1 id>": "skip" | "insert"}`. Clashes and twins can only be skipped.
- Apply needs a quiet Lev2 window: nobody saving, numbering or issuing revisions in Leviathan 2.0 from the pg_dump until `--verify` passes.
  - Back up the register table first (Supabase free has no backups): `pg_dump "$LEV2_ADMIN_DATABASE_URL" -Fc -t '"DocumentRegisterEntry"' --file=<dump>`.
  - Then run `LEV1_DATABASE_URL=… LEV2_ADMIN_DATABASE_URL=… npm run register:import -- --apply --plan=<dir>/plan.json --plan-sha=<sha256 from the approved report.md> --backup=<dump>`.
  - The backup must pass `pg_restore --list` with a `TABLE DATA public DocumentRegisterEntry` entry from the same database name. Its register rows must also match the Lev2 rows the reviewed plan read, by count and sha256, because every Supabase database is named `postgres`.
  - A read-only re-plan runs first; a stale plan is refused before anything is written. Then the write transaction runs at READ COMMITTED with `LOCK TABLE "DocumentRegisterEntry" IN SHARE ROW EXCLUSIVE MODE` as its first statement, so the app's writes wait and every later statement sees all rows committed before the lock. It refuses unless the fresh plan is byte-equal to the reviewed plan, then inserts. After commit it re-checks the touched documents read-only and exits 5 on a twin or a second Current.
  - A write already queued behind the lock still lands after commit. Only the post-commit check catches that, hence the quiet window. `npm run register:import -- --verify --plan=<dir>/plan.json` (read-only, `LEV2_RO_DATABASE_URL`) re-runs those checks on demand.
  - The apply role needs SELECT and INSERT on "DocumentRegisterEntry", SELECT ("documentNumber") on "OmManualDraft", and MAINTAIN (PG17) or UPDATE (PG15/16) on "DocumentRegisterEntry" to take the lock. It has no DELETE.
  - Rollback after commit: run as the table owner (`postgres`, for example in the Supabase SQL editor) with the ids from the apply manifest: `DELETE FROM "DocumentRegisterEntry" WHERE id = ANY(ARRAY[<manifest ids>]::text[])`.
  - The structural fix for twins and double Currents is a unique index on `lower(translate("documentNumber", <dashes>, '-'))` plus a partial unique index allowing one Current per baseKey. That is a later, separate schema PR and is not in scope here.
- Protected ids and numbers are hard-coded in `src/lib/register-import/plan.ts` and are never written.

---

Built for MCI Document Control workflows.
