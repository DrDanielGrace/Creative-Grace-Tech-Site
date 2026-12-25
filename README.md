# Creative Grace — creativegrace.tech

![OSS Club · Winter ’27](./oss-club-light.svg)

Live site: <https://creativegrace.tech>

Personal portfolio and systems hub for Daniel Ayobamidele Grace / Creative
Grace. Showcases production aerospace and software work, grant material, and a
live registry of running services.

## Stack

- **Astro 5** — static site generation
- **Tailwind CSS 4** — styling (via `@tailwindcss/vite`)
- **TypeScript**
- **Cloudflare Pages** — hosting, plus a Pages Function at
  `functions/api/telemetry.ts` (`GET /api/telemetry`) that probes the health
  endpoints of the live creativegrace.tech subdomains and returns a small
  edge-cached JSON status payload.

## Key routes

| Route | Purpose |
| --- | --- |
| `/` | Home / portfolio |
| `/systems` | Live systems overview with edge telemetry |
| `/grants` | Grants page |
| `/contact` | Contact |
| `/work/[slug]` | Case-study pages per project |
| `/registry.json` | Machine-readable service registry |
| `/llms.txt` | LLM-oriented site summary |

## Commands

```bash
npm run dev             # local dev server (astro dev)
npm run build           # production build (astro build)
npm run check           # typecheck via astro check
npm run check:links     # link checker (scripts/check-links.mjs)
npm run test:telemetry  # telemetry function test (scripts/test-telemetry.mjs)
npm run verify          # full verification pass (scripts/verify.mjs)
```
