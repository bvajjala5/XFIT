# Uttar Fitness AI proxy

Holds your Gemini key on the server so it never ships in the app. The app sends the
signed-in user's Firebase ID token; the Worker verifies it, then calls Gemini.

## Deploy (Cloudflare Workers, free tier is fine)

```bash
cd worker
npx wrangler login
npx wrangler secret put GEMINI_API_KEY      # paste your NEW Gemini key (see SECURITY note below)
# edit wrangler.toml → ALLOWED_ORIGINS = your real site URL(s)
npx wrangler deploy
```

Wrangler prints a URL like `https://xfit-ai-proxy.<you>.workers.dev`. Put that in the app:

- locally: `VITE_AI_PROXY_URL=<that url>` in `.env`
- production: same variable in your Cloudflare Pages project → Settings → Environment variables, then redeploy

## Availability

Uttar AI runs on the paid Gemini API tier (Gemini 3.5 Flash by default, with
Gemini 3.1 Flash Lite as fallback). Limits:
- per-user best-effort abuse guard: 10 requests/min
- per-user daily allowance: 50 calls Standard, 500 calls Uttar Pro
- global daily cost guard: `AI_GLOBAL_DAILY_LIMIT` in `wrangler.toml` (300/day,
  Pro gets +25%), stored at `aiGlobalUsage/{yyyy-mm-dd}`

Billing setup (manual, one time):
1. Enable Cloud Billing on the Google Cloud project that owns `GEMINI_API_KEY`
   (AI Studio → paid tier).
2. In Google Cloud → Billing → Budgets & alerts, create a monthly budget (for
   example $5) with email alerts at 50/90/100%. Budgets alert; they do not stop
   spending, so the global cap is the hard application-side brake.
3. Restrict the API key to the Generative Language API. If you rotate it, run
   `npx wrangler secret put GEMINI_API_KEY` and redeploy.
4. Deploy with `npx wrangler deploy` from `worker/`.

## Test

```bash
node --test worker/auth.test.mjs
```

## Notes

- The built-in rate limit is best-effort per Worker instance. For hard limits add a
  Cloudflare Rate Limiting rule on the Worker route in the dashboard.
- Also set a daily quota / budget alert on the key in Google AI Studio / Cloud Console.
  That is the real cost control while the app is growing.
- Admin analytics uses count-only product telemetry in user-owned `analyticsDays` docs.
  Exact Gemini billing remains in the Google Cloud dashboard.
- Bringing the AI chat feature back later: add a chat page that calls `callAI()` from `src/lib/ai.js`
  with a system prompt — no new server work needed.
