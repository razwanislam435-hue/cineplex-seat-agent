# Cloudflare Worker deployment

This worker replaces the GitHub Actions 5-minute monitor with a Cloudflare Cron Trigger that runs every minute.

## One-time setup

1. Install Wrangler:
   powershell
   npx wrangler login

2. Create the KV namespace:
   powershell
   npx wrangler kv namespace create STATE_KV

3. Put the returned namespace id into wrangler.jsonc:
   "id": "YOUR_KV_NAMESPACE_ID"

4. Add the ntfy topic as a Worker secret:
   powershell
   npx wrangler secret put NTFY_TOPIC

   Enter:
   cineplex-rw7k2p9x4m7q

5. Deploy:
   powershell
   npx wrangler deploy

6. Test the live Worker:
   powershell
   curl.exe https://YOUR-WORKER-SUBDOMAIN.workers.dev/health
   curl.exe https://YOUR-WORKER-SUBDOMAIN.workers.dev/run

The scheduled monitor then runs every minute automatically.

## Important

Do not commit the ntfy topic into source code. It is configured as a Cloudflare Worker secret.

The Worker reads request.txt directly from the public GitHub repository, so changing the natural-language request changes monitoring preferences without editing JSON.
