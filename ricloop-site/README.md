# Ricloop Company Website (`ricloop.site`)

Standalone dark-mode marketing site for **Ricloop**, showcasing its flagship product **AttendLoop** (`attend.ricloop.site`).

## Local Preview

```bash
npm install
npm run dev
```

Open the local URL printed by Vite (usually `http://localhost:5173`). The contact form still needs the Vercel `/api/contact` function and its environment variables to send inquiries.

## Deploying to Vercel (`ricloop.site`)

1. Create a new Vercel project pointing to this repository (or move this folder into its own repository).
2. Set **Root Directory** to `ricloop-site`. The included `vercel.json` builds the Motion bundle and serves the generated `dist` directory.
3. Add these **Environment Variables** in Vercel (**Project Settings → Environment Variables**) for the private contact form (`/api/contact`):
   - `RESEND_API_KEY` — domain-scoped sending-only Resend API key (`mail.ricloop.site`)
   - `CONTACT_TO_EMAIL` — your private destination inbox (never shown on the site)
   - `RESEND_FROM_EMAIL` — sender address (default: `Ricloop <inquiries@mail.ricloop.site>`)
   - `RESEND_TEMPLATE_ID` — published Resend template ID or alias (default: `ricloop-contact-inquiry`)
4. Attach your custom domain `ricloop.site` (and `www.ricloop.site`).
5. In your AttendLoop Vercel project, attach the subdomain `attend.ricloop.site`.

## Build Script
- `npm run build` compiles the Motion bundle via Vite and copies static HTML/CSS/asset files into `dist/`.
