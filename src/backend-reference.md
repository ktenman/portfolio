# Backend Reference

Caddy (reverse proxy, SSL, routing) → auth service (OAuth 2.0, different in dev and prod), Vue SPA (Tailwind CSS 4) and Spring Boot REST API → PostgreSQL and Redis (multi-level cache, ~70% less DB load).

- **Patterns**: Spring Data JPA repositories; `@Transactional` boundaries in services; `@Cacheable`/`@CacheEvict` on Redis; `@Scheduled` jobs for prices and XIRR; `@Loggable` aspect for method logging
- **Diagrams**: PlantUML in `docs/architecture/` (system context, containers, components, database ERD, price update and XIRR sequences, frontend) and its `architecture.puml` (full deployment with auth flow). Edit the `.puml` sources, not the `.svg` outputs, and run `./scripts/generate-diagrams.py`
- **Inventory**: counts drift, so grep `@RestController`, `@Service`, `@Scheduled` or `@Entity` in `src/main/kotlin`. `HomeController` is a plain `@Controller` that serves the SPA. Services are grouped by domain (calculation, currency, diversification, etf, instrument, logo, poff, pricing, radio, split, summary, transaction, vehicle), infrastructure (cache, image, job, minio) and integration (country and industry classification); jobs live in the `job` package and cover prices (Binance, FT, Trading212, Lightyear), XIRR and analytics, ETF holdings classification, logos and TER, exchange rates, splits, radio, PÖFF and monitoring
- **Market phase**: `MarketPhaseDetectionService` classifies the time into a `MarketPhase` (main hours, pre/post, off-hours, weekend). Its only consumer is `PriceUpdateProcessor`, whose `isWeekendPhase()` check skips persisting daily prices on weekends; `FtDataRetrievalJob` runs on a plain cron and does not read it
- **Performance**: summary caches evict on mutation, with configurable TTL; summaries are processed in batches of 30; XIRR runs in parallel with Kotlin coroutines and may slow with 1000+ transactions; scheduled price updates are idempotent upserts; GIN indexes on text search, B-tree on FKs, composite on `(instrument_id, entry_date, provider_name)`; optimistic locking

## Database

Key entities; grep `@Entity` for the rest:

- `Instrument` - Stocks, ETFs, crypto; one-to-many → transactions, prices, ETF positions
- `PortfolioTransaction` - Buys and sells with realized and unrealized profit
- `DailyPrice` - Historical OHLCV; UNIQUE(instrument_id, entry_date, provider_name)
- `PriceSnapshot` - Intraday latest price per provider; UNIQUE(instrument_id, provider_name, snapshot_hour)
- `PortfolioDailySummary` - Daily performance; UNIQUE(entry_date)
- `EtfHolding` - Holdings within ETFs, with sector; `EtfPosition` links instruments to them
- `DiversificationConfig` - Saved diversification calculator configuration
- `JobExecution` - Job runs with status and errors

Migrations live in `src/main/resources/db/migration/` as `VYYYYMMDDHHMM__description.sql` (e.g. `V202609141300__earnings_per_day_from_trailing_profit.sql`), applied in timestamp order and named with the current date and time, not a sequential number. Migrations that write `portfolio_transaction` live in the private `ktenman/portfolio-trades`, cloned into the gitignored `trades/`, which the backend reads as a second Flyway location relative to its working directory; the deploy copies it to the server. Never commit trades here.

## External Integrations

- **Market data:** FT (stocks/ETFs, HTML scraping), Binance (crypto, JSON API), OpenFIGI (instrument identifiers), ECB (exchange rates), Tuleva (pension fund prices and holdings), Vanguard and BlackRock (ETF holdings)
- **Trading platforms:** Trading212, Lightyear (through the Cloudflare Bypass Proxy: Node.js/TypeScript, curl-impersonate for TLS fingerprint spoofing)
- **AI:** OpenRouter (ETF sector and country classification; models and fallback order are in `AiModel`), Google Cloud Vision (OCR)
- **Vehicle:** Auto24 (Estonian car marketplace valuation), Veego (tax reporting)
- **Radio:** Kuku (schedule API, live HLS), aripaev.ee (Äripäev Raadio schedule via its RSC payload, MP3 stream through `radio-bridge`), Elmar (schedule from Kuku's AMS API, MP3 through `radio-bridge-elmar`), sky.ee (Sky Plus shows airing today, MP3 through `radio-bridge-skyplus`), ERR (Raadio 2 and Vikerraadio schedules from the eestiraadio.err.ee API, AAC HLS from live.err.ee, no bridge)
- **Film festival:** poff.ee (PÖFF programme, HTML scraping), IMDb (title suggestions for matching, non-commercial ratings dataset)
- **Other:** Telegram (notifications), MinIO (S3-compatible logo storage)
