# ADR 0002 — Database triggers fill the sync outbox

**Status:** accepted. **Decision:** a PostgreSQL trigger writes each change into `sync_outbox` inside the same transaction; the sync worker is the only reader.
**Why:** application code cannot forget to record a change, seeds and raw SQL are covered, and a rolled-back write leaves no trace. **Trade-off:** attempts and answers are _not_ in the outbox
(too hot, 100k+ rows per exam); they are read through an `updated_at` change feed instead.
