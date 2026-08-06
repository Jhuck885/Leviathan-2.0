# HMI Section 3.5 — Official PDF page plates

Drop `page-01.jpg` … `page-29.jpg` here (from the locked **SECTION 3.5 HMI SCREENSHOT.pdf**).

These are full official pages — title bars, screenshots, and descriptions are already correctly paired.

```powershell
# From repo root (feat/nextjs-scaffold):
New-Item -ItemType Directory -Force -Path "public\om-presets\hmi-doc"
Expand-Archive -Path "$env:USERPROFILE\Downloads\hmi-doc-pages.zip" -DestinationPath "public\om-presets\hmi-doc" -Force
# Or if unzipped already:
# Copy-Item -Path "C:\path\to\hmi-doc-pages\*" -Destination "public\om-presets\hmi-doc\" -Force
git add public/om-presets/hmi-doc/
git commit -m "feat: official HMI Section 3.5 PDF page plates"
git push origin feat/nextjs-scaffold
```
