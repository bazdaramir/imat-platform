// Vercel entrypoint for the "api" service (see vercel.json).
// Vercel checks that a service's entrypoint exists before it builds, but the server is compiled by `tsc` into
// dist/ during the build, so this committed file only loads the compiled bootstrap. Keeping tsc as the compiler
// preserves the decorator metadata NestJS needs for dependency injection.
//
// A Vercel function is a request handler, not a long-running server: instead of `app.listen()` (dist/main.js),
// the Nest app is built once per instance and each request is handed to Fastify's own HTTP server.
let serverPromise;
let lastCrash;

// Anything that escapes a request (a lost Redis connection, a worker error) is logged and kept for the next
// failed startup report instead of silently taking the instance down.
process.on('uncaughtException', (err) => {
  lastCrash = err;
  console.error('Uncaught exception', err);
});
process.on('unhandledRejection', (err) => {
  lastCrash = err;
  console.error('Unhandled rejection', err);
});

function getServer() {
  if (!serverPromise) {
    serverPromise = (async () => {
      // Loaded here, not at the top, so a missing file or native module is reported instead of crashing the function.
      const { createApp } = require('./dist/bootstrap');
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
    const why = (e) => (e && e.message ? e.message : String(e));
    const earlier = lastCrash ? `\nEarlier crash: ${why(lastCrash)}` : '';
    res.end(`API startup failed: ${why(err)}${earlier}`);
    return;
  }
  // Keep the invocation open until Fastify has finished writing the response.
  await new Promise((resolve) => {
    res.once('finish', resolve);
    res.once('close', resolve);
    server.emit('request', req, res);
  });
};
