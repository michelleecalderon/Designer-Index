import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function parseCliArg(flag: string): string | undefined {
  const index = process.argv.indexOf(flag);
  if (index !== -1 && process.argv[index + 1]) {
    return process.argv[index + 1];
  }
  const prefixed = process.argv.find((arg) => arg.startsWith(`${flag}=`));
  return prefixed ? prefixed.slice(flag.length + 1) : undefined;
}

const isProduction = process.env.NODE_ENV === 'production';
const cliPort = parseCliArg('--port');
const nginxPort = process.env.NGINX_PORT || '8080';
const envPort =
  !isProduction && process.env.PORT === nginxPort
    ? undefined
    : process.env.PORT;
const PORT = Number(cliPort || envPort) || 3000;
const HOST = parseCliArg('--host') || process.env.HOST || '0.0.0.0';

type RequestHandler = (
  req: http.IncomingMessage,
  res: http.ServerResponse
) => void;

interface ClosableServer {
  close: () => Promise<void>;
}

async function buildAppHandler(
  httpServer: http.Server
): Promise<{
  handler: RequestHandler;
  viteServer: ClosableServer | null;
}> {
  await import('dotenv/config');

  const vitePromise = !isProduction
    ? import('vite').then(({ createServer: createViteServer }) =>
        createViteServer({
          server: {
            middlewareMode: true,
            hmr: false,
            ws: { server: httpServer },
          },
          plugins: [
            {
              name: 'attach-vite-ws-to-http',
              config() {
                return {
                  server: {
                    hmr: false,
                    ws: { server: httpServer },
                  },
                };
              },
            },
          ],
          appType: 'spa',
        })
      )
    : Promise.resolve(null);

  const [
    { default: express },
    { createApiApp },
    { assertAdminConfigAtStartup },
    vite,
  ] = await Promise.all([
    import('express'),
    import('./src/api-app.ts'),
    import('./src/middleware/auth.ts'),
    vitePromise,
  ]);

  assertAdminConfigAtStartup();
  const app = createApiApp();

  if (vite) {
    // In development, mount Vite as Express middleware so one server on port 3000
    // handles both /api/* routes and the React frontend without CORS friction.
    app.use(vite.middlewares);
  } else {
    // In production, serve hashed assets with immutable caching and index.html with no-cache.
    const distPath = path.resolve(__dirname, 'dist');
    app.use(
      '/assets',
      express.static(path.join(distPath, 'assets'), {
        maxAge: '1y',
        immutable: true,
      })
    );
    app.use(
      express.static(distPath, {
        maxAge: '1h',
      })
    );
    app.get('*', (_req, res) => {
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  return { handler: app, viteServer: vite };
}

function startServer() {
  const httpServer = http.createServer();
  let readyHandler: RequestHandler | null = null;
  let activeViteServer: ClosableServer | null = null;
  let handlerPromise: Promise<RequestHandler> | null = null;

  const ensureHandlerPromise = () => {
    if (!handlerPromise) {
      handlerPromise = buildAppHandler(httpServer)
        .then(({ handler, viteServer }) => {
          readyHandler = handler;
          activeViteServer = viteServer;
          return handler;
        })
        .catch((error) => {
          console.error('Failed to initialize application server:', error);
          process.exit(1);
        });
    }
    return handlerPromise;
  };

  httpServer.on('request', (req, res) => {
    if (readyHandler) {
      readyHandler(req, res);
      return;
    }

    ensureHandlerPromise()
      .then((handler) => handler(req, res))
      .catch((error) => {
        console.error('Request failed during startup:', error);
        if (!res.headersSent) {
          res.statusCode = 500;
          res.end('Internal Server Error');
        }
      });
  });

  httpServer.on('error', (error) => {
    console.error('HTTP server failed to bind:', error);
    process.exit(1);
  });

  httpServer.listen(PORT, HOST, () => {
    console.log(`Server listening on http://localhost:${PORT}`);
    setImmediate(() => {
      void ensureHandlerPromise();
    });
  });

  let shuttingDown = false;
  const shutdown = (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`Received ${signal}, shutting down gracefully...`);

    const forceTimer = setTimeout(() => {
      console.error('Forced shutdown after timeout.');
      process.exit(1);
    }, 5_000);
    forceTimer.unref();

    httpServer.close(async () => {
      try {
        await Promise.allSettled([
          activeViteServer?.close(),
          import('./src/db/index.ts').then(({ closeDatabasePool }) =>
            closeDatabasePool()
          ),
        ]);
      } catch (err) {
        console.error('Error during graceful shutdown:', err);
      } finally {
        clearTimeout(forceTimer);
        process.exit(0);
      }
    });

    // Immediately release idle keep-alive sockets (e.g., from nginx proxy) so restarts bind port 3000 without delay.
    httpServer.closeAllConnections?.();
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

startServer();
