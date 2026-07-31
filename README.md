# Leviathan – MCI Document Control & O&M SaaS

Production-grade Document Number Generator and O&M Manual Builder for Motor Controls Inc.

**Live prototype (static):** https://leviathan-smoky.vercel.app  
**Target:** Vercel SaaS → later SharePoint Online / SPFx with zero business-logic rewrite.

---

## Current Status (July 2026)

| Layer | Status |
|-------|--------|
| Static prototype (index.html + om-builder.html) | Live on Vercel |
| Next.js 15 App Router scaffold | **In progress** (`feat/nextjs-scaffold`) |
| Domain models + repository interfaces | Done |
| Dual branding (Flowtronex / WET) | Architecture ready |
| Prisma schema | Skeleton present |
| NextAuth | Pending |
| Full O&M template extraction | Pending |

---

## Project Types (corrected)

| Code | Name | Division | O&M Branding |
|------|------|----------|--------------|
| PS | Pump Station | Flowtronex | Flowtronex |
| CP | Control Panel | Flowtronex family | Flowtronex |
| TRT | Treatment | WET | WET |
| FB | FloBoy | FloBoy | Flowtronex family |

Document number format (non-negotiable):

```
MCI–[TYPE]-[PROJ NO.]–[CLIENT]–[DESCRIPTION]–[DOC TYPE]–[REVISION]
```

---

## Architecture Principles

- **Repository pattern is mandatory.** UI never talks to localStorage, Prisma, or Microsoft Graph directly.
- All data models are plain TypeScript interfaces that map to both Postgres and SharePoint lists.
- Configuration (project types, taxonomies, O&M templates) lives in data.
- Clear `// SHAREPOINT ADAPTER POINT` comments mark every future Graph / list boundary.
- Document Register and O&M drafts are completely separate concerns.

---

## Local Development (once scaffold is merged)

```bash
npm install
npm run dev
```

Legacy static pages remain in the root during migration and can still be served.

---

## Roadmap

1. ✅ Scaffold Next.js + domain + repositories
2. Port Document Number Generator (exact UX + superseding)
3. Port / rebuild O&M Builder as template-driven form (Flowtronex + WET)
4. Wire Prisma + Vercel Postgres
5. Add NextAuth (credentials → later Entra ID)
6. Ship working multi-user prototype on Vercel
7. SharePoint adapter (Phase 3)

---

Built for MCI Document Control workflows.
