# Order Splitter API

A REST API for robo-advisor partners. A partner sends a **model portfolio** (stocks and their weights) and a **total amount**. The API returns, for each stock, the **dollar amount** and the **number of shares** to BUY or SELL, plus **when the order will execute** (markets open Monday–Friday). It also keeps the partner's **order history**.

Built with Node.js 22, TypeScript (strict) and Express 5. Data is held in memory and does not survive a restart, as the brief requires.

> Design decisions, assumptions and trade-offs are explained in [ANSWERS.md](ANSWERS.md).

---

## Quick start

Requires **Node.js ≥ 22.12** and npm.

```bash
npm install
cp .env.example .env        # then replace the placeholder API keys
npm run dev                 # watch mode with readable logs, http://localhost:3000
```

Then open **http://localhost:3000/api-docs** to try every endpoint in Swagger UI (see [Swagger](#swagger-try-the-api-in-the-browser)).

Production build:

```bash
npm run build
npm start                   # runs dist/server.js; set LOG_PRETTY=false in production
```

Quality gate (type-check, lint, tests with coverage thresholds, build):

```bash
npm run verify
```

| Script | What it does |
|---|---|
| `npm run dev` | Starts the server from source with reload on change (`tsx watch`) |
| `npm run build` / `npm start` | Compiles to `dist/` / runs the compiled server |
| `npm test` | Runs all unit and HTTP tests once (Vitest) |
| `npm run test:coverage` | Tests plus a coverage report; fails below 90% lines / 85% branches |
| `npm run lint` / `npm run typecheck` | ESLint with type-aware rules / `tsc --noEmit` |
| `npm run verify` | All of the above, in order |

---

## Configuration

Everything is read from environment variables (or a `.env` file) and **validated at startup**. A bad value stops the server with a message naming the variable; values are never printed. See [.env.example](.env.example).

| Variable | Default | Purpose |
|---|---|---|
| `API_KEYS` | — (required) | Comma-separated `partnerId:apiKey` pairs; keys ≥ 16 chars, unique |
| `QUANTITY_DECIMAL_PLACES` | `3` | Decimal places allowed for share quantities (0–10). Change to `7` without a code change |
| `DEFAULT_STOCK_PRICE` | `100` | Price used when the partner does not send `marketPrice` |
| `MARKET_TIMEZONE` | `America/New_York` | IANA time zone of the market |
| `MARKET_OPEN_TIME` / `MARKET_CLOSE_TIME` | `09:30` / `16:00` | Session hours in the market time zone |
| `MARKET_TRADING_DAYS` | `1,2,3,4,5` | ISO weekdays the market trades (1 = Monday) |
| `MARKET_HOLIDAYS` | *(none)* | Comma-separated `YYYY-MM-DD` closed dates |
| `MAX_ORDERS_PER_PARTNER` | `10000` | Cap on each partner's in-memory history (that partner's oldest order is evicted), so one partner can never push out another's orders |
| `RATE_LIMIT_WINDOW_MS` / `RATE_LIMIT_MAX_REQUESTS` | `60000` / `100` | Per-IP rate limit |
| `PORT`, `LOG_LEVEL`, `LOG_PRETTY`, `TRUST_PROXY_HOPS`, `NODE_ENV` | `3000`, `info`, `false`, `0`, `development` | Server settings |

---

## Swagger: try the API in the browser

With the server running, open **http://localhost:3000/api-docs**.

1. Click **Authorize** (top right), enter one of the API keys from `API_KEYS` in your `.env` (the part after `partnerId:`), and click **Authorize**, then **Close**.
2. Open an endpoint, e.g. **POST /api/v1/orders**, and click **Try it out**.
3. Pick a ready-made request from **Examples**: the brief's 60/40 example, a SELL with market prices, or a fractional split. Edit it if you like and click **Execute**.
4. Swagger shows the response, the status code, the time taken, and the equivalent `curl` command.

The raw OpenAPI 3.1 document is at **http://localhost:3000/api-docs/openapi.json** and can be imported into Postman or Insomnia.

The document is **generated from the same zod schemas the API uses for validation and for its responses**, so the docs cannot drift from the real rules. A test sends every documented example to the API and checks that each one is accepted and returns the documented response shape.

---

## API

Base path: `/api/v1`. All `/api` routes require the header `X-API-Key: <partner key>`. Request and response bodies are JSON.

| Method | Path | Purpose | Success |
|---|---|---|---|
| `POST` | `/api/v1/orders` | Split a portfolio amount into per-stock orders and schedule them | `201 Created` + `Location` |
| `GET` | `/api/v1/orders` | The caller's order history, newest first, paginated | `200 OK` |
| `GET` | `/api/v1/orders/{id}` | One of the caller's orders | `200 OK` |
| `GET` | `/health` | Liveness check (no auth) | `200 OK` |
| `GET` | `/api-docs` | Swagger UI (no auth); spec at `/api-docs/openapi.json` | `200 OK` |

### `POST /api/v1/orders`: request

| Field | Type | Rules |
|---|---|---|
| `orderType` | `"BUY"` \| `"SELL"` | Required |
| `totalAmount` | number or decimal string | Required; > 0, ≤ 1,000,000,000, at most 2 decimals (USD) |
| `portfolio.allocations` | array | 1–100 items; symbols unique; weights must add up to exactly 100 |
| `allocations[].symbol` | string | Ticker, e.g. `AAPL`, `BRK.B`; trimmed and upper-cased |
| `allocations[].weight` | number or decimal string | Percentage, > 0, ≤ 100, at most 4 decimals |
| `allocations[].marketPrice` | number or decimal string | Optional; > 0, at most 4 decimals. **Overrides the default price** |

Decimals can be sent as JSON numbers (`100.5`) or plain decimal strings (`"100.50"`). Unknown fields are rejected.

### Response shape

Every decimal in a response is a **string**, so no precision is lost in JSON (e.g. a 7-decimal quantity on a large order).

```json
{
  "data": {
    "id": "b6e8a345-7753-4b60-9d90-50755c1b8377",
    "orderType": "BUY",
    "status": "SCHEDULED",
    "totalAmount": "100.00",
    "executeAt": "2026-12-09T14:30:00.000Z",
    "lines": [
      { "symbol": "AAPL", "weight": "60", "price": "100",   "priceSource": "DEFAULT", "amount": "60.00", "quantity": "0.6" },
      { "symbol": "TSLA", "weight": "40", "price": "250.5", "priceSource": "MARKET",  "amount": "40.00", "quantity": "0.159" }
    ],
    "createdAt": "2026-12-09T07:38:10.098Z",
    "updatedAt": "2026-12-09T07:38:10.098Z",
    "createdBy": "partner-a"
  }
}
```

- `amount`: the share of `totalAmount` for that stock. Lines always add up exactly to the total.
- `quantity`: `amount / price`, **rounded down** to `QUANTITY_DECIMAL_PLACES`, so an order never spends more than its amount.
- `priceSource`: `MARKET` when the partner sent `marketPrice`, otherwise `DEFAULT`.
- `executeAt` (UTC): *now* if the market is open, otherwise the open of the next trading session. Weekends and configured holidays are skipped.

### `GET /api/v1/orders`: query

| Param | Default | Rules |
|---|---|---|
| `page` | `1` | Integer ≥ 1 |
| `limit` | `20` | Integer ≥ 1; values above 100 are clamped to 100 |
| `orderType` | — | Optional filter: `BUY` or `SELL` |

```json
{ "data": [ /* orders, newest first */ ], "meta": { "page": 1, "limit": 20, "total": 25, "totalPages": 2 } }
```

### Errors

Every error uses one shape:

```json
{
  "error": {
    "code": "VALIDATION_FAILED",
    "message": "Request validation failed",
    "details": [{ "field": "portfolio.allocations", "message": "weights must add up to 100, received 70" }],
    "requestId": "46be4c78-a6d0-40ad-b4ba-ae0940a2a860"
  }
}
```

| Status | `code` | When |
|---|---|---|
| 400 | `MALFORMED_JSON` | Body is not valid JSON |
| 400 | `BAD_REQUEST` | Request cannot be read, e.g. a malformed percent-encoded URL |
| 401 | `UNAUTHORIZED` | Missing or unknown `X-API-Key` |
| 404 | `NOT_FOUND` | Unknown route, or an order that does not exist **or belongs to another partner** |
| 413 | `PAYLOAD_TOO_LARGE` | Body over 100 kB |
| 415 | `UNSUPPORTED_MEDIA_TYPE` | `POST` without `Content-Type: application/json` |
| 422 | `VALIDATION_FAILED` | Any field breaks a rule above; `details` lists each problem |
| 422 | `QUANTITY_BELOW_MINIMUM` | A stock's amount buys less than the smallest tradable quantity (e.g. $0.05 at $100 with 3 decimals) |
| 429 | `RATE_LIMITED` | Too many requests from this IP |
| 500 | `INTERNAL_ERROR` | Unexpected fault; details are logged, never returned |

---

## Request examples

```bash
KEY=replace-with-a-long-random-key-a      # one of the keys in your .env
BASE=http://localhost:3000/api/v1
```

**The brief's example**: $100 into AAPL 60% / TSLA 40% at the default $100 price:

```bash
curl -s -X POST "$BASE/orders" \
  -H "X-API-Key: $KEY" -H "Content-Type: application/json" \
  -d '{
        "orderType": "BUY",
        "totalAmount": 100,
        "portfolio": { "allocations": [
          { "symbol": "AAPL", "weight": 60 },
          { "symbol": "TSLA", "weight": 40 }
        ] }
      }'
# → AAPL amount "60.00" quantity "0.6"; TSLA amount "40.00" quantity "0.4"
```

**SELL with partner market prices**, which take priority over the $100 default:

```bash
curl -s -X POST "$BASE/orders" \
  -H "X-API-Key: $KEY" -H "Content-Type: application/json" \
  -d '{
        "orderType": "SELL",
        "totalAmount": "2500.00",
        "portfolio": { "allocations": [
          { "symbol": "MSFT",  "weight": 50,   "marketPrice": "415.30" },
          { "symbol": "GOOGL", "weight": 30,   "marketPrice": 172.5 },
          { "symbol": "VOO",   "weight": 20 }
        ] }
      }'
```

**History**: newest first, page 1 of 10, SELL orders only:

```bash
curl -s "$BASE/orders?page=1&limit=10&orderType=SELL" -H "X-API-Key: $KEY"
```

**One order**:

```bash
curl -s "$BASE/orders/<order-id>" -H "X-API-Key: $KEY"
```

**Validation error**: weights add up to 90:

```bash
curl -s -X POST "$BASE/orders" -H "X-API-Key: $KEY" -H "Content-Type: application/json" \
  -d '{"orderType":"BUY","totalAmount":100,"portfolio":{"allocations":[{"symbol":"AAPL","weight":90}]}}'
# → 422 VALIDATION_FAILED, details: weights must add up to 100, received 90
```

### Response times in the console

Every request is logged once it finishes, with its duration in milliseconds (measured with `process.hrtime`) and a request id. The id is also returned in the `X-Request-Id` header and in error bodies:

```text
POST /api/v1/orders 201 37.374 ms
GET /api/v1/orders?limit=5 200 5.391 ms
GET /api/v1/orders 401 3.615 ms
```

With `LOG_PRETTY=false` the same line is structured JSON (`"durationMs": 37.374`), ready for a log pipeline.

---

## Design

```text
HTTP ─► request timer ─► helmet ─► rate limit ─► API-key auth ─► JSON parser ─► orders router ─► 404 ─► error handler
                                                                                     │
                                         OrdersController (validate with zod, map to response)
                                                                                     │
                                         OrdersService (create / list / get, scoped to the partner)
                                          ├── OrderSplitter ──► allocateByWeight (largest remainder, cents)
                                          │        └── PriceProvider ◄── FixedPriceProvider ($100, configurable)
                                          ├── ExecutionScheduler ◄── MarketCalendar (zone, hours, weekdays, holidays)
                                          ├── OrderRepository ◄── InMemoryOrderRepository (bounded)
                                          └── Clock, IdGenerator (injected for deterministic tests)
```

- **Layers point one way**: routes → controller → service → repository. The controller is the only part that knows HTTP; the service never sees `req`/`res`; only the repository holds data.
- **One composition root** ([src/container.ts](src/container.ts)) creates every object once and injects its dependencies. Nothing else calls `new` on infrastructure.
- **SOLID in practice**
  - *Single responsibility*: splitting money ([allocate-by-weight.ts](src/modules/orders/allocate-by-weight.ts)), pricing, scheduling, storage and HTTP each live in their own unit.
  - *Open/closed*: a live market-data feed is a new `PriceProvider`; a holiday-calendar API is a new `ExecutionScheduler`; a database is a new `OrderRepository`. None of them changes the service.
  - *Liskov*: every implementation keeps its interface's promise (e.g. repositories always scope reads to the partner).
  - *Interface segregation*: interfaces are one or three methods, shaped by their caller.
  - *Dependency inversion*: interfaces sit at the boundaries that will change or that tests replace. `OrdersService` depends on `OrderRepository`, `ExecutionScheduler`, `Clock` and `IdGenerator`; `OrderSplitter` depends on `PriceProvider`. `OrderSplitter` itself is pure, deterministic domain logic, so it is a concrete class; adding an interface with only one implementation would be ceremony.
- **Money is never a float**: amounts, weights, prices and quantities use `decimal.js` (40 significant digits) and are returned as strings.
- **Validation at the boundary**: zod schemas for body, query, params and environment. Strict objects reject unknown fields (including unknown query parameters).
- **Cheap rejection first**: rate limiting and authentication run before the JSON body is parsed, so unauthenticated traffic costs almost nothing.

### Project structure

```text
src/
  server.ts                   startup, graceful shutdown (SIGTERM/SIGINT)
  app.ts                      Express app: middleware order, routes, 404, error handler
  container.ts                composition root
  config/                     environment parsed and validated with zod
  docs/                       OpenAPI document (built from the zod schemas) + Swagger UI router
  modules/
    orders/                   routes, controller, service, splitter, allocation, repository, schema, presenter, tests
    pricing/                  PriceProvider + FixedPriceProvider
    market/                   ExecutionScheduler + MarketCalendar
  shared/
    auth/                     API-key → partner lookup (SHA-256 digests)
    errors/                   AppError hierarchy and error codes
    http/                     named HTTP status codes
    lib/                      logger, clock, decimal, pagination
    middleware/               request timer, auth, rate limit, JSON guard, 404, error handler
    validation/               request parsing and decimal schemas
  test-support/               helpers to build the app with a fixed clock and test keys
```

---

## Testing

92 tests across 8 files (Vitest + supertest), with about 98% line coverage. `npm run test:coverage` fails if lines drop below 90% or branches below 85%.

- **Unit**: allocation and rounding, splitting and price priority, market calendar (weekends, holidays, time zones, daylight saving), repository scoping, pagination and bounds, config validation.
- **HTTP end-to-end**: the brief's example, BUY/SELL, every validation rule, 400/401/404/413/415/422/429/500, cross-partner isolation, pagination, history lost on restart, and the response-time log line.
- Tests never read the real clock: the app is built with a fixed `Clock`, so execution times are deterministic.

Test names start with a requirement id, e.g. `IONIXX-OS AC-3: …`, so each requirement in the brief can be traced to the tests that prove it:

| Id | Requirement | Id | Requirement |
|---|---|---|---|
| AC-1 | Accept portfolio + amount | S-1 | RESTful resource design |
| AC-2 | Amount per stock by weight | S-2 | Response time (ms) in the console |
| AC-3 | Shares per stock at purchase price | S-3 | No persistence across restart |
| AC-4 | When to execute (Mon–Fri) | S-4 | Input validation and error shape |
| AC-5 | Historic orders | S-5 | API-key authentication |
| AC-6 | Configurable quantity decimals | S-6 | Partner data isolation |
| AC-7 | $100 default price | S-7 | Pagination |
| AC-8 | Partner price overrides default | S-8 | Rate limiting |
| AC-9 | BUY and SELL | S-9 | Audit fields |
| AC-10 | Any model portfolio | S-12 | Config validation / compiles |
| | | S-13 | Swagger / OpenAPI docs |
| X-1…X-5 | Assumptions (see ANSWERS.md §2) | | |

Mutation-checked: breaking the key rules on purpose makes tests fail. Examples: rounding quantities up instead of down, removing the partner check on reads, skipping the leftover-cent distribution, ignoring `marketPrice`, treating Saturday as a trading day, dropping holidays, accepting weights that add up to more than 100.

---

## Dependencies

| Package | Why |
|---|---|
| **express** 5 | HTTP framework; v5 forwards rejected async handlers to the error middleware |
| **zod** 4 | Schema validation for requests and environment; types are inferred from the schemas |
| **decimal.js** | Exact decimal arithmetic for money and quantities |
| **luxon** | Time zone and daylight-saving-aware market calendar |
| **pino** | Fast structured logging (response times, errors) with secret redaction |
| **helmet** | Secure HTTP response headers |
| **express-rate-limit** | Per-IP rate limiting (in-memory store) |
| **swagger-ui-express** | Serves the Swagger UI page at `/api-docs`; bundles swagger-ui-dist (about 13 MB on disk, static assets only) |

Development: **typescript** 6 (strict), **tsx** (dev runner), **vitest** + **@vitest/coverage-v8** (tests and coverage), **supertest** (HTTP tests), **eslint** + **typescript-eslint** (type-aware linting), **pino-pretty** (readable dev logs), `@types/*`.
