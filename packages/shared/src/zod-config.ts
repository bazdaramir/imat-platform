import { z } from 'zod';

// Zod 4 probes `new Function()` to compile validators; under our CSP (no unsafe-eval) the browser logs a violation
// for that probe. In a browser the plain interpreter is plenty fast for form validation, so skip the probe there.
// This module must be the FIRST import of the package (index.ts) so it runs before any schema is built.
if (typeof window !== 'undefined') z.config({ jitless: true });
