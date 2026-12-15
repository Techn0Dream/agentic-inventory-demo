# Authentication and RBAC

## Human roles

| Role | Product read | Product write | Product delete | Inventory read | Inventory write | Sales read | Import | Export | Dashboard |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Admin | Yes | Yes | Yes | Yes | Yes | Yes | Yes | Yes | Yes |
| Inventory Manager | Yes | Yes | No | Yes | Yes | Yes | Yes | Yes | Yes |
| Analyst | Yes | No | No | Yes | No | Yes | No | Yes | Yes |

Human login is `POST /api/auth/login`. The backend verifies the bcrypt password hash and returns a short-lived signed human JWT. Send it as `Authorization: Bearer <token>`; middleware reloads the user record and attaches the current role permissions. `GET /api/me` returns the current user profile.

## Agent client credentials

Exchange an agent `client_id` and secret at `POST /agent/token`. Secrets are bcrypt-hashed in `agents`; only a signed short-lived JWT is returned. The JWT embeds the client ID and scopes and expires after `AGENT_TOKEN_TTL_SECONDS` (default 900 seconds). Protected paths live under `/agent/v1`; responses use `{ data, meta?, error }`. `/openapi.json` documents the JSON API and `/agent/v1/validate` is used by MCP to verify tokens.

| Client | Scopes |
| --- | --- |
| `agent-readonly` | `products:read inventory:read sales:read` |
| `agent-writer` | `products:read products:write inventory:read inventory:write sales:read` |

`agentAuth` verifies the JWT and active database client. Each service still calls `can(actor, permission)`, so endpoint middleware alone cannot bypass scopes. Requests and denied writes are written to `audit_log` with `actor_type=agent`.

## MCP auth

The MCP server at `/mcp` requires the same agent JWT in its Bearer header. It validates that token against backend `/agent/v1/validate`, then calls the JSON API with the caller's token. It never substitutes a service token, so the backend remains the authority for each requested scope. Missing scopes become MCP tool errors. Run locally with `npm start --prefix mcp-server`; see the MCP README for client config.

## Audit records

`audit_log` records actor type and ID, action, entity, payload, status (`ok`, `denied`, or `error`), and timestamp. Human service operations, prompt operations, and agent requests are audited. Login failures and agent token exchange failures are recorded as denied where credentials identify an actor.
