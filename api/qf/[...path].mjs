import { handleQfRequest } from '../../server/qfHandler.mjs';

export default async function handler(req, res) {
  const host = req.headers.host || 'localhost';
  const url = new URL(req.url || '/api/qf/status', `http://${host}`);

  await handleQfRequest(req, res, {
    env: process.env,
    pathname: url.pathname,
    searchParams: url.searchParams,
    readJsonBody: async () => {
      if (req.body && typeof req.body === 'object') {
        return req.body;
      }
      if (typeof req.body === 'string' && req.body.trim()) {
        return JSON.parse(req.body);
      }
      const chunks = [];
      for await (const chunk of req) {
        chunks.push(chunk);
      }
      const raw = Buffer.concat(chunks).toString('utf8').trim();
      return raw ? JSON.parse(raw) : {};
    },
  });
}
