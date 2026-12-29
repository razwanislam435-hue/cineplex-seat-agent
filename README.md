# cineplex-seat-agent

Cloud monitoring agent for STAR Cineplex ticket/show/seat availability.

## Current setup

- `request.txt` = natural-language ticket request
- `request-parser.js` = local/GitHub Actions parser
- `cloudflare-worker.js` = 1-minute cloud monitor
- `wrangler.jsonc` = Cloudflare deployment configuration

The Cloudflare Worker watches show release + preferred seat availability and sends ntfy notifications.

See `CLOUDFLARE-DEPLOY.md` for one-time setup.


<!-- ntfy demo trigger -->
