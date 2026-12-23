# Railway preparation

This is a reviewable deployment blueprint, not an executed deployment or an automatically applied Railway IaC file. The repository has no origin, Railway project link or deployment credentials. No public URL or successful container build is claimed.

The root Dockerfile builds the React/JavaScript frontend and serves its static output through the Express API. `/api` and `/ws` stay on the same public origin. Separate services use the same image for the simulator and publisher. The AI worker will be added only when implemented and verified.

Create three always-on Railway services using the settings in `infra/railway/service-settings.json`, repository-root build context and the root Dockerfile. Add persistent PostgreSQL. Configure its values through Railway's secret variables under the existing `DB_*` names; Upstash must provide a TCP `rediss://` connection URL for `REDIS_URL`, not its REST URL. Keep secret values out of configuration files and logs. Apply the web pre-deploy migration/seed command before starting the workers on the shared database. Set `ALLOWED_ORIGINS` to the generated HTTPS web domain and use a randomly generated `JWT_SECRET`. Keep sleeping/serverless mode disabled.

The JSON is a settings checklist, not Railway's legacy `railway.json` schema. Railway's current documentation deprecates legacy config-as-code for new services; it must not be represented as a working new-project configuration. The app remains JavaScript. Project-specific IaC generation and provider validation require the actual linked project/repository. See [Railway infrastructure configuration](https://docs.railway.com/infrastructure-as-code).

For external local checks, supply `REDIS_TEST_URL`, `LLM_API_KEY` and `LLM_MODEL` exclusively through ignored `backend/.env`. `npm --prefix backend run test:external` fails with redacted diagnostics when these are absent and checks connectivity when supplied. It does not establish moderation, 100-ball commentary or factual Q&A acceptance. The Redis integration test supports Upstash TLS using a local interruption proxy; it never flushes or stops the supplied service.

Before marking deployment verified: build/run the image, verify HTTPS/WSS and origin settings, observe workers without viewers, execute the full 50-client/100-new-ball load run with latency/replay measurements, pass real Gemini feature checks, and run the full fan browser flow. Phases 4–6 and their UI are still pending.
