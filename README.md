# Transit Connector: Kaneo

Build-time Kaneo adapter for Transit. Verifies signed task webhooks, filters bot-authored comments, and posts settled replies back to the task with a bot marker.

## Configuration

- `api_base` — Kaneo origin.
- `bot_key` — API key used as `x-api-key`; secret.
- `webhook_secret` — HMAC-SHA256 webhook secret; secret.
- `workspace_id` — optional workspace allowlist.
- `bot_actor` — optional bot actor ID or name for loop prevention.
- `instructions` — optional text appended to `read_message` results.

Point the Kaneo webhook at:

```text
https://transit.orangecountyai.com/hooks/kaneo/<integration_id>
```

Kaneo must send the lowercase hex HMAC-SHA256 of the exact raw body in `x-kaneo-signature`. Replies use `POST /api/activity/comment` and are prefixed with `🤖`; incoming marked comments are ignored.

```bash
bun install
bun run typecheck
bun run test
```

MIT licensed.
