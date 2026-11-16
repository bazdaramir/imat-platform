# ADR 0001 — Every row has exactly one writer region

**Status:** accepted. **Context:** IR must keep working when the international link is cut, and the reverse. Multi-master replication would need conflict resolution
for exam data where wrong merges are unacceptable. **Decision:** master data is written only on IR and copied to INTL; attempts are written only where the candidate lives
and copied to IR; rankings are computed only on IR. **Consequences:** admin edits cannot happen on INTL; exams must be shared before they open; no merge conflicts exist.
