# Architecture

```mermaid
flowchart LR
  Browser[Admin UI: React] -->|Human JWT| API[Express API]
  Browser -->|Prompt + conversation ID| Prompt[Prompt orchestrator]
  Prompt --> LLM[Gemini / Anthropic / OpenAI adapter]
  Prompt --> Services[Products, inventory, sales, dashboard services]
  API --> Services
  Services --> DB[(SQLite)]
  Services --> Audit[Audit log in SQLite]
  Agent[Agent client] -->|client credentials| Token[Agent token endpoint]
  Token --> DB
  Agent -->|Scoped JWT| AgentAPI[Agent JSON API]
  AgentAPI --> Services
  MCPClient[MCP client] -->|Bearer agent JWT| MCP[MCP Streamable HTTP server]
  MCP -->|same caller token| AgentAPI
  AgentAPI --> Audit
  Prompt --> Audit
  Services --> Audit
```

The React frontend uses `/api` for human sessions and the prompt endpoint. Express serves the production `frontend/dist` bundle and routes `/api` and `/agent` separately from the SPA fallback. Service functions enforce permissions and write audit records, so prompt and agent calls use the same policy as direct human API requests. Dashboard chart metrics and dimensions are allowlisted and queried with bound SQL values.

The MCP service validates the caller's agent JWT by calling backend `/agent/v1/validate`, then forwards that exact token to agent endpoints. It does not hold a privileged database credential. See [`auth-rbac.md`](auth-rbac.md) for the auth flows.
