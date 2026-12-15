# HANDOFF.md — Backend Gaps & Contract Notes

Generated after adapting `frontend/` to the implemented backend foundation and `SPEC.md` Section 9. Per `AGENTS.md`, `backend/` and `sample-data/` were not edited.

## 1. Missing Endpoints (SPEC Section 9)

In `backend/src/routes/rest.js` (line 63), the following routes still return `404 NOT_FOUND` (`"This endpoint is outside the implemented backend foundation."`):

- `GET /api/dashboard?spec=<json>`
  - Expected response: `{ spec, data: [{ label, value }] }` validated via Zod against the SPEC §11 chart spec; requires `dashboard:build`.
- `POST /api/prompt` (`{ message, conversationId? }`)
  - Expected response: `{ reply, actions: [...], pendingConfirmation?: { token, summary }, dashboard?: { spec, data }, download?: { url }, action?: "open_upload" }`.
  - Must run with the logged-in human's permissions, rate-limit via `PROMPT_RATE_LIMIT_PER_HOUR`, and require confirmation for `delete_product` and bulk writes affecting > 5 rows.
- `POST /api/prompt/confirm` (`{ token }`)
  - Expected response: `{ reply, actions: [...] }` after executing the pending action under the actor's permissions and writing `audit_log`.

(Note: `POST /api/import/inventory`, `POST /api/import/sales`, `GET /api/export/inventory`, and `GET /api/export/sales` are now implemented in `backend/src/routes/rest.js` and `backend/src/services/importExport.js`.)

## 2. Static Hosting & Sample Data Path

- `backend/src/app.js`: does not yet serve `frontend/dist` statically (with SPA fallback for non-`/api` routes) as specified in SPEC §2.
- `sample-data/`: directory at repo root is currently empty; sample spreadsheets (`inventory_sample.csv`, `inventory_sample.xlsx`, `sales_sample.csv`) were placed under `backend/sample-data/` instead of root `sample-data/` (SPEC §3).
- `GET /api/export/inventory`: `SPEC.md` §9 lists `GET /api/export/inventory?format=xlsx|csv` (`exportInventory` in `importExport.js` requires `format` to be `csv` or `xlsx`; omitting `format` throws 422 validation error, and frontend always passes `format`).

## 3. Contract Mismatches on Implemented Endpoints (Frontend Adapted)

- `GET /api/products` (`backend/src/services/products.js`):
  - Returns `{ data, meta: { page, limit, total } }` with flat product rows only (no `variants` array, no `total_stock`, and no `categories` array; `q` searches `title`, `handle`, `description` only, not `sku`).
  - Frontend adapted: shows `—` for `Variants / SKUs` and `Total Stock` in the list table when omitted, adds a `View` button using `GET /api/products/:id` to inspect variants, and accumulates seen `category` values across loaded pages.
- `POST /api/products` (`backend/src/services/products.js`):
  - Requires `handle` (`z.string().trim().min(1)`) instead of auto-generating a slug when omitted, and `createSchema` strips/ignores `variants`.
  - Frontend adapted: auto-slugifies `handle` from `title` when left blank and omits `variants` from the create payload.
- `GET /api/inventory` (`backend/src/services/inventory.js`):
  - Returns `{ data, meta }` without a global `low_stock_count` field, and `q` searches `sku`, `title`, `size`, `color` (not `category`).
  - Frontend adapted: issues a lightweight `GET /api/inventory?low_stock=true&page=1&limit=1` request to display the accurate global low-stock count badge when `low_stock_count` is omitted.
- `GET /api/sales` (`backend/src/services/sales.js`):
  - Returns `{ data, meta }` without `total_revenue` or `total_units` aggregates for the filtered range.
  - Frontend adapted: labels the KPI cards `Units Sold (this page)` and `Revenue (this page)` when server aggregates are omitted.
- `GET /api/audit` (`backend/src/services/admin.js`):
  - Returns `actor_id` without joining `users.email` (`actor_email`). Frontend falls back to `actor_id`.
- `POST /api/auth/login` & `GET /api/me` (`backend/src/auth/human.js`):
  - `publicUser` returns `{ id, email, name, role }` without `permissions`. Frontend derives permissions from `ROLE_PERMISSIONS[user.role]` matching `backend/src/auth/rbac.js`.

## 4. Runtime / Environment Note

- `backend/node_modules/better-sqlite3/build/Release/better_sqlite3.node` was compiled for Node 20 (`NODE_MODULE_VERSION 115`), whereas default system `node` in PATH is `v26.15.0` (`.nvmrc` specifies `20`). Run with Node 20 or run `npm rebuild better-sqlite3` in `backend/` under the active Node version before starting the server.

## 5. Prompt Layer (SPEC Section 11)

The prompt layer is implemented in `backend/src/prompt/`. It supports Gemini, Anthropic, and OpenAI through a shared adapter interface, routes the SPEC tools through the existing services under the logged-in user's permissions, keeps conversation history in memory per user and conversation ID, and limits each message to five tool calls. Product and tool result text is enclosed in `<UNTRUSTED_DATA>` blocks with instructions to treat the content as data only.

`delete_product` and stock bulk updates affecting more than five rows return a user-bound confirmation token that expires after five minutes. Upload prompts return `action: "open_upload"`; inventory and sales export prompts return an authenticated export endpoint URL. Dashboard specs are Zod-validated and metrics and dimensions map through whitelists to parameterized SQL. Prompt requests are rate limited by `PROMPT_RATE_LIMIT_PER_HOUR`, and prompt actions are recorded with `actor_type=prompt`.

Ten prompt examples are in `docs/example-prompts.txt`:

1. List the first 10 products in the FOOTWEAR AND ACCESSORIES category.
2. Show product ID 1 and its variants.
3. Show me the low-stock inventory items.
4. Set the stock for SKU 8909520548714 to 25.
5. Add 5 units to SKU 8909520548714.
6. Summarize sales by month from 2026-06-18 to 2026-12-15.
7. Build a bar chart of revenue by month from 2026-06-18 to 2026-12-15.
8. Export low-stock inventory as a CSV file.
9. Upload an inventory spreadsheet.
10. Delete product ID 1. This returns a confirmation token; submit it to `POST /api/prompt/confirm` to execute.

Run the mocked prompt tests with `cd backend && npm test`. The full test suite passes with Node 20.


### Browser Smoke Status

The prompt page and dashboard page call the prompt, confirmation, and dashboard APIs. Upload prompts navigate to Import / Export, and the prompt examples are linked as suggestion chips. Mocked service tests pass. Browser verification against the live LLM provider is pending because this checkout has no backend `.env` or provider API key; do not treat mock-mode results as a live LLM/backend smoke test.

### Step 4 Browser Run Details

The in-browser check used `VITE_MOCK=true`, so it verified frontend behavior only and did not call the backend prompt endpoint or an LLM provider.

- Examples 1–3 passed after fixing mock routing for category product lists, product ID lookups, and low-stock inventory.
- Examples 6–7 rendered the requested monthly revenue chart.
- Example 8 returned a download button for the filtered CSV endpoint.
- Example 9 navigated to Import / Export and displayed the upload guidance.
- Example 10 showed the confirmation card; Cancel dismissed it and left the product unchanged.
- Examples 4–5 could not complete in mock mode because the example SKU (`8909520548714`) exists in the backend seed but not the separate frontend mock fixture. The mock uses `BLK-*` SKUs. They need a run against a configured backend to verify.

No backend failure appeared in the 12 automated Node tests. A live browser run of the 10 prompts remains blocked by the absence of `backend/.env` and an LLM provider key in this checkout.

### Current Status Note

The original sections 1–3 above describe the earlier backend gap assessment and are superseded by the current code: `/api/dashboard`, `/api/prompt`, and `/api/prompt/confirm` are implemented; the backend serves the built frontend; root build/start scripts are present; and sample files are present at the repository root. Import/export and prompt services are implemented under `backend/src/services/` and `backend/src/prompt/` respectively.
