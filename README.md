# Leviathan: MCI Document Control and O&M Manual Builder

Leviathan is Motor Controls Inc.'s web app for issuing document numbers, keeping the document
register, and building O&M manuals, written specifications and product change notices for each
division (Flowtronex pump stations, WET treatment, FloBoy, control panels and engineering). It
prints manuals to PDF, including attached cut-sheet PDFs.

## Stack

- Next.js 15 (App Router), React 19, TypeScript, Tailwind CSS
- PostgreSQL through Prisma (`prisma/schema.prisma`)
- NextAuth (email and password sign-in)
- Vercel hosting, with Vercel Blob for stored PDFs
- PDF output: headless Chrome (`puppeteer-core`, `@sparticuz/chromium` on Vercel) and `pdf-lib`
- Tests: Vitest (some tests use jsdom, some print in a local Google Chrome)

## Requirements

- Node.js 20 or newer and npm
- A PostgreSQL database
- Google Chrome installed locally, for the print tests and local server-side PDF printing

## Setup

```bash
npm ci                       # installs packages and generates the Prisma client
cp .env.example .env.local   # then fill in the values; see the comments in .env.example
npx prisma db push           # creates the tables in the database DATABASE_URL points at
```

Never commit real environment values. `.env` and `.env.*` files are git-ignored (except `.env.example`).

## Run

```bash
npm run dev      # development server on http://localhost:3000
npm run build    # production build (prisma generate + next build)
npm start        # serve the production build
```

## Check and test

```bash
npx tsc --noEmit # type check
npm run lint     # ESLint
npm test         # all Vitest tests
```

- Tests whose file names end in `-chrome.test.ts` print in a real Chrome. They look for
  `CHROME_BIN`, then `/usr/bin/google-chrome`, `google-chrome-stable`, `chromium` or `chromium-browser`.
- `src/__tests__/builder-print-freeze.test.ts` pins the printed output of every builder and template.
  If it fails, the printed book changed. Set `PRINT_FREEZE_RAW=<dir>` to write the printed HTML, CSS and
  text PDF for each case to `<dir>` for a diff.
- Tests that need a database are skipped unless their environment variable points at a local,
  disposable Postgres (see the comment at the top of each `*-db.test.ts` file).

## Deploy

The app is deployed on Vercel (see `vercel.json`).

- Every push to `main` builds and deploys production.
- Other branches build a preview only when the newest commit message contains `[preview]`
  (`scripts/vercel-ignore.sh`).
- A daily scheduled job runs the stored-PDF sweep in dry-run mode (`/api/pdf-blobs/sweep?dry=1`).
- CI (`.github/workflows/ci.yml`) runs the type check, lint, tests and build on every pull request.

## Project layout

| Path | What it holds |
|------|---------------|
| `src/app` | Pages and API routes |
| `src/components` | React components (the O&M builder, register, dashboard) |
| `src/lib` | Document numbering, templates, print and PDF code, storage and auth helpers |
| `src/domain` | Document number rules and division configuration |
| `src/repositories` | Database access for the register and O&M manuals |
| `src/__tests__` | Vitest tests and fixtures |
| `prisma` | Database schema and one-off SQL |
| `public` | Logos, fonts, HMI page images and the pdf.js worker used in print |
| `scripts` | Command-line tools (below) and the Vercel build filter |

## One-time import tools

`scripts/import-lev1-register.ts` (`npm run register:import`) and `scripts/import-lev1-drafts.ts`
(`npm run drafts:import`) copied the document register and saved O&M books from the previous version
of the app. They are command-line only, insert-only and refuse to run without a reviewed plan and a
fresh backup. Usage, environment variables and exit codes are in the comment at the top of each script.

## Third-party

- DejaVu Sans 2.37 (`public/fonts/dejavu/DejaVuSans.ttf`), unmodified, under the DejaVu fonts license in
  `public/fonts/dejavu/LICENSE`. The backup text PDF embeds a subset of it for symbols.
- TeX Gyre Adventor (`public/fonts/adventor/`), under the GUST Font License in that folder.
- pdf.js worker (`public/pdfjs/`), Apache License 2.0, version in `public/pdfjs/PDFJS_VERSION`.
