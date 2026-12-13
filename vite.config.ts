import type { IncomingMessage, ServerResponse } from 'node:http';
import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { handleQfRequest } from './server/qfHandler.mjs';

function qfDevProxyPlugin(): Plugin {
  let mergedEnv: Record<string, string | undefined> = {};

  const attachMiddleware = (
    middlewares: {
      use: (
        fn: (
          req: IncomingMessage,
          res: ServerResponse,
          next: (err?: unknown) => void
        ) => void
      ) => void;
    }
  ) => {
    middlewares.use((req, res, next) => {
      const rawUrl = req.url || '/';
      if (!rawUrl.startsWith('/api/qf/')) {
        next();
        return;
      }

      const url = new URL(rawUrl, 'http://localhost');
      void handleQfRequest(req, res, {
        env: mergedEnv,
        pathname: url.pathname,
        searchParams: url.searchParams,
        readJsonBody: async () => {
          const chunks: Buffer[] = [];
          for await (const chunk of req) {
            chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
          }
          const raw = Buffer.concat(chunks).toString('utf8').trim();
          return raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
        },
      }).catch(next);
    });
  };

  return {
    name: 'zuq-qf-proxy',
    configResolved(config) {
      const loaded = loadEnv(config.mode, process.cwd(), '');
      mergedEnv = { ...process.env, ...loaded };
    },
    configureServer(server) {
      attachMiddleware(server.middlewares);
    },
    configurePreviewServer(server) {
      attachMiddleware(server.middlewares);
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), qfDevProxyPlugin()],
  server: {
    host: '0.0.0.0',
    port: 5173,
    allowedHosts: true,
  },
  preview: {
    host: '0.0.0.0',
    port: 4173,
    allowedHosts: true,
  },
});
