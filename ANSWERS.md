# Answers

## 1. What was your approach (thought process) to tackling this project?

**Start from the requirements.** I turned every statement in the brief into a numbered, testable requirement: the 60/40 example, the configurable quantity decimals, the $100 default price overridden by a partner price, Monday–Friday execution, history, BUY/SELL, response times in ms, no persistence. I added the "unwritten" standards any partner-facing API needs: authentication, partner isolation, pagination, rate limiting, one error shape and audit fields. Each ambiguity became an explicit assumption (section 2). Every test is named after the requirement it proves, so coverage of the brief can be traced.

**Find the real problem inside the simple one.** On the surface this is `amount × weight / price`. The hard parts are:

1. **Money must not be a float.** `0.1 + 0.2 ≠ 0.3` is unacceptable for orders, so every amount, weight, price and quantity is a `decimal.js` value. Responses return decimals as strings.
2. **Rounding has to be deliberate.** There are two separate rounding steps:
   - *Dollars → cents*: the largest-remainder method, so lines always add up exactly to the requested total. $100 split three ways becomes 33.33 / 33.33 / 33.34, never 99.99.
   - *Amount → shares*: rounded **down** to the configured decimals, so an order never spends or sells more than its allocated amount.
3. **"When to execute" is a time-zone problem.** "Monday–Friday" only means something in the market's own time zone. Friday 23:00 in New York is already Saturday in UTC. I used Luxon to evaluate sessions in `America/New_York`, including daylight saving.

**Design for change, without over-engineering.** The brief says the POC will grow (7 decimals later, real prices instead of $100). I put interfaces only at the boundaries that will actually change and that tests need to substitute:

- `PriceProvider`: today a fixed price; tomorrow a market-data feed.
- `ExecutionScheduler`: today weekdays plus configured holidays; tomorrow an exchange-calendar service.
- `OrderRepository`: today in memory; tomorrow a database.
- `Clock` and `IdGenerator`: so time-based behaviour is testable.

Everything is wired in one composition root ([src/container.ts](src/container.ts)). The service depends only on abstractions (dependency inversion). Each unit has one job (single responsibility). A new price source or calendar is a new class, not an edit (open/closed).

**Layering.** routes → controller (HTTP only) → service (business rules) → repository (storage), each in its own file under a feature folder (`modules/orders`, `modules/pricing`, `modules/market`). Cross-cutting concerns live in `shared/`: errors, middleware, logging, validation.

**Verification.** Strict TypeScript, type-aware ESLint (no `any`, complexity ≤ 10, functions ≤ 50 lines), Swagger UI generated from the validation schemas, 92 tests with about 98% line coverage, a manual run of the compiled server with `curl`, and an independent review that deliberately broke the key rules to prove the tests catch it.

## 2. What assumptions did you make?

| Topic | Assumption |
|---|---|
| Portfolio format | Weights are **percentages** (> 0, up to 4 decimals) that must add up to **exactly 100**. Anything else is a 422, because silently rescaling a wrong portfolio could invest money the wrong way. Symbols must be unique (case-insensitive) |
| Currency | USD with 2 decimals. `totalAmount` is capped at $1,000,000,000 and up to 100 stocks per portfolio, as sanity limits |
| Amount split | Largest-remainder method on cents; ties go to the stock listed first |
| Quantity rounding | Rounded **down** to `QUANTITY_DECIMAL_PLACES` (default 3) for both BUY and SELL, so an order never exceeds its allocated amount. A small cash residue is accepted |
| Tiny amounts | If a stock's amount buys less than the minimum quantity (e.g. $0.05 at $100 with 3 decimals gives 0.000), the whole order is **rejected** (422 `QUANTITY_BELOW_MINIMUM`, naming each stock) rather than returning a zero-share line |
| Market price | `marketPrice` is per stock and optional. When present it overrides the default for that stock only. The response says which source was used (`MARKET` / `DEFAULT`) |
| Execution time | Market sessions run 09:30–16:00 America/New_York, Monday–Friday. **During a session** the order executes now; otherwise at the **next session's open**. Exchange holidays and half-days are not built in, but holidays can be configured (`MARKET_HOLIDAYS`). Hours, zone and trading days are configurable too |
| Order lifecycle | The API *calculates and schedules*; it does not route orders to a broker. Every order is returned with `status: "SCHEDULED"` |
| SELL | The split maths is identical to BUY. Holdings are not checked, because the API has no positions data; the partner owns that check |
| Partners & auth | Partners are server-to-server clients identified by an API key (`X-API-Key`). Each partner sees only its own orders; another partner's order is a 404, so the API doesn't reveal that the order exists |
| History | Newest first, paginated (default 20, max 100), filterable by `orderType`. Stored in memory as required, capped **per partner** at `MAX_ORDERS_PER_PARTNER` (that partner's oldest order is evicted), so memory stays bounded and one partner can never push out another's history |
| Number format | Requests accept JSON numbers or decimal strings. Responses always return decimals as strings to preserve precision |

## 3. What challenges did you face when creating your solution?

- **Exact cents.** Rounding each line independently ($100 at 33.3333/33.3333/33.3334) gives lines that add up to $99.99. Distributing leftover cents by largest remainder fixes this. A test checks the total on awkward amounts such as $999,999.99 split four ways.
- **Precision at the edges.** With 7–10 quantity decimals and large amounts (e.g. $1bn at a $0.0001 price), quantities need more than the default 20 significant digits, and more than a JavaScript number can carry through JSON. I configured `decimal.js` for 40 digits and return strings.
- **Time zones and daylight saving.** "Is the market open?" changes meaning across UTC midnight and DST. Tests pin Friday-night-NY (Saturday UTC), summer vs winter open times, the exact closing instant, weekends and holidays, all with an injected clock so they are deterministic.
- **Validation ordering.** Testing the empty-portfolio case exposed a real bug: the weights-add-up-to-100 check still ran after "at least one stock" had already failed, and crashed with a 500. I made the earlier check abort further validation and kept the test as a regression guard.
- **Strict response contracts.** The HTTP tests parse every response with a strict schema. That caught the pagination metadata leaking the `orderType` filter into `meta`, which I then fixed.
- **Review findings.** An independent review of the finished code found three more issues, each now fixed with a regression test:
  - A malformed percent-encoded URL returned 500 instead of 400.
  - A single global history cap let one partner evict another's orders. The cap is now per partner.
  - The JSON body was parsed before authentication. Auth now runs first, so unauthenticated junk is rejected with 401 before any parsing.

  The review also confirmed that breaking each key rule on purpose makes a test fail. One such break survived (accepting weights over 100), so a test for it was added.
- **Tooling compatibility.** The newest TypeScript (7.x) is not yet supported by `typescript-eslint`, so I pinned TypeScript 6.0 to keep type-aware linting.

## 4. If you were to migrate your code from its current standalone format to a fully functional production environment, what are some changes and controls you would put in place?

**Data and correctness**
- Replace `InMemoryOrderRepository` with PostgreSQL behind the same `OrderRepository` interface. Use `NUMERIC` columns for money, versioned migrations, an index on `(partner_id, created_at DESC)`, and cursor pagination for deep history.
- Add an **`Idempotency-Key`** header on `POST /orders` so a retry after a timeout never creates a duplicate order.
- Model the full order lifecycle (`SCHEDULED → SUBMITTED → FILLED / PARTIALLY_FILLED / REJECTED / CANCELLED`) with an append-only audit trail. Add a scheduler or queue that submits orders at `executeAt`, and outbox-based events or webhooks to tell partners about fills.
- Replace `FixedPriceProvider` with a real market-data client (timeouts, circuit breaker, short cache) and a real exchange calendar (holidays, half-days). Record the price snapshot and timestamp used for each line.
- Validate symbols against a security master, and check holdings for SELL orders.

**Security controls**
- Use OAuth2 client-credentials or mTLS for partners instead of static keys. Keep secrets in a secrets manager (AWS Secrets Manager / Vault) with rotation and per-partner scopes, e.g. `orders:write`, `orders:read`.
- TLS everywhere; a WAF or API gateway in front.
- Move rate limiting to a shared store (Redis) and key it per partner as well as per IP, so it works across instances and fails closed.
- Request signing (HMAC) for high-value endpoints; an IP allow-list per partner if required.
- Security headers (helmet), strict CORS if a browser client ever appears, and the existing body-size limits and strict schemas.
- Dependency and container scanning in CI (`npm audit`, Snyk/Trivy), SAST, and a pinned lockfile.
- PII minimisation: the API stores no end-user personal data. If a partner user reference is added, it should be an opaque id.

**Operations**
- Publish the OpenAPI spec (already generated from the zod schemas) as a versioned contract on a developer portal. In production, serve Swagger UI only in the sandbox environment, or behind auth. Add a partner sandbox.
- Observability: ship the existing pino JSON logs to a central store; OpenTelemetry traces; RED metrics (rate, errors, duration p95/p99) per route with alerts; propagate the request id across services.
- Separate `/health/live` and `/health/ready` probes (readiness checks the DB and price feed). Run in containers with resource limits, horizontal scaling and zero-downtime deploys. The app already drains on SIGTERM.
- A CI/CD pipeline running `npm run verify`, contract tests and load tests (k6) with latency budgets. Use staged rollouts.
- Compliance: immutable order records with retention matched to regulatory requirements, a reconciliation report against the broker, and maker-checker access controls for configuration changes (e.g. quantity decimals, default price).

## 5. If you've used LLMs to solve the challenge, describe how and where you've used it and how did it help you in tackling the challenge?

Yes. I used **Claude Code** (an AI coding assistant running in my editor) throughout, as a pair programmer. I directed it, reviewed its output and asked it to justify its decisions.

**Where it helped**
- **Requirements to checklist.** It turned the brief into a numbered list of requirements and assumptions before any code was written. That list became the test names (e.g. `AC-8: a partner market price takes priority over the default price`), so every line of the brief maps to a test.
- **Design and scaffolding.** It proposed the layered, feature-folder structure, the interfaces at the boundaries (`PriceProvider`, `ExecutionScheduler`, `OrderRepository`, `Clock`) and the composition root. It also set up strict `tsconfig` and type-aware ESLint.
- **Domain logic.** It suggested the largest-remainder method for cents, rounding quantities down, and `decimal.js` with raised precision. It also explained why 20 significant digits is not enough at 7–10 quantity decimals on large orders.
- **Edge-case tests.** It generated the table of validation cases (zero, negative, sub-cent, exponent-form strings, unknown fields, duplicate symbols in different case, more than 100 stocks) and the market-calendar cases (Friday night NY vs Saturday UTC, DST, exact close, holidays).

**Specific examples of where verification mattered**
- The test suite caught a **real bug** in the generated schema: an empty portfolio returned **500** instead of 422, because the weight-sum check ran after the "at least one stock" check had already failed. The fix was to abort validation at that point.
- The assistant's own **hand-calculated test expectation was wrong**: for $1000.01 split 33.3333/33.3333/33.3334 it expected `333.33 / 333.33 / 333.35`. The code correctly produced `333.34 / 333.33 / 333.34`, since the 2 leftover cents go to the two largest remainders. I checked the arithmetic and corrected the test, not the code. This is a good example of why LLM output needs review.
- Making the HTTP tests parse responses with **strict schemas**, instead of loosening the lint rule about untyped values, exposed a field leaking into the pagination metadata.
- It noticed that **TypeScript 7 is not yet supported by typescript-eslint** and pinned TypeScript 6.0, rather than silently disabling type-aware linting.

**What I owned:** the requirement interpretation and assumptions, the trade-offs (reject vs rescale weights, reject vs zero-quantity lines, round-down policy, 404 rather than 403 for other partners' orders), and reviewing every file and test result. I can walk through any part of the code and explain why it is written that way.
