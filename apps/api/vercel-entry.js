// Vercel entrypoint for the "api" service (see vercel.json).
// Vercel checks that a service's entrypoint exists before it builds, but the server is compiled by `tsc` into
// dist/ during the build, so this committed file only loads the compiled bootstrap. Keeping tsc as the compiler
// preserves the decorator metadata NestJS needs for dependency injection.
require('./dist/main.js');
