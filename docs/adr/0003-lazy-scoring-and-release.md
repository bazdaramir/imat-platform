# ADR 0003 — Scoring is lazy and idempotent; release is a pure rule

**Status:** accepted. **Decision:** scores are computed from immutable question versions the first time they are needed (candidate, admin, release job) and never on the submit path;
what a candidate may see is one pure function (`releaseState`) used by the API. **Consequences:** exam-peak load stays low; both regions compute identical scores; tests can prove no result leaks early.
