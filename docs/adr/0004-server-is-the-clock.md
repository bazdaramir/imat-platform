# ADR 0004 — The server is the only time authority

**Status:** accepted. **Decision:** deadlines are stored per attempt (`min(start + duration, window end)` plus any granted extra minutes) and enforced by the server that owns the attempt; the browser only displays a
synchronised countdown. Both servers run chrony and the sync status monitors the difference. **Consequences:** a cut link or a wrong device clock cannot change anyone's time.
