// Vercel entrypoint for the "api" service (see vercel.json).
// Vercel checks that a service's entrypoint exists before it builds, but the server is compiled by `tsc` into
// dist/ during the build, so this committed file only loads the compiled bootstrap. Keeping tsc as the compiler
// preserves the decorator metadata NestJS needs for dependency injection.
//
// A Vercel function is a request handler, not a long-running server: instead of `app.listen()` (dist/main.js),
// the Nest app is built once per instance and each request is handed to Fastify's own HTTP server.
const { createApp } = require('./dist/bootstrap');

let serverPromise;

function getServer() {
  if (!serverPromise) {
    serverPromise = (async () => {
      const app = await createApp();
      await app.init();
      const fastify = app.getHttpAdapter().getInstance();
      await fastify.ready();
      return fastify.server;
    })().catch((err) => {
      serverPromise = undefined; // let the next request try again
      throw err;
    });
  }
  return serverPromise;
}

module.exports = async function handler(req, res) {
  let server;
  try {
    server = await getServer();
  } catch (err) {
    console.error('API startup failed', err);
    res.statusCode = 503;
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    // Preview deployment only: show why startup failed (the message names settings, never their values).
    res.end(`API startup failed: ${err && err.message ? err.message : String(err)}`);
    return;
  }
  // Keep the invocation open until Fastify has finished writing the response.
  await new Promise((resolve) => {
    res.once('finish', resolve);
    res.once('close', resolve);
    server.emit('request', req, res);
  });
};
