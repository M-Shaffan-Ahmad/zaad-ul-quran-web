const DEFAULT_SCOPES = 'openid offline_access user bookmark reading_session activity_day';
const GRANULAR_CONTENT_SCOPE = 'content.quran.read content.tafsirs.read content.audio.read';

const tokenCache = new Map();
const workingScopeCache = new Map();

function getQfUrls(env) {
  const isPrelive = String(env.QF_ENV || 'production').toLowerCase() === 'prelive';
  return {
    envName: isPrelive ? 'prelive' : 'production',
    oauthBase: isPrelive
      ? 'https://prelive-oauth2.quran.foundation'
      : 'https://oauth2.quran.foundation',
    apiBase: isPrelive
      ? 'https://apis-prelive.quran.foundation'
      : 'https://apis.quran.foundation',
  };
}

function sendJson(res, statusCode, payload, extraHeaders = {}) {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  for (const [k, v] of Object.entries(extraHeaders)) {
    res.setHeader(k, v);
  }
  res.end(JSON.stringify(payload));
}

function decodeJwtPayload(token) {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length < 2) return null;
  try {
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
    const json = Buffer.from(padded, 'base64').toString('utf8');
    return JSON.parse(json);
  } catch {
    return null;
  }
}

async function getAppAccessToken(env, forceRefresh = false) {
  const clientId = (env.QF_CLIENT_ID || '').trim();
  const clientSecret = (env.QF_CLIENT_SECRET || '').trim();
  if (!clientId || !clientSecret) {
    const err = new Error('Quran Foundation Content API credentials are not configured.');
    err.code = 'QF_NOT_CONFIGURED';
    throw err;
  }

  const { oauthBase } = getQfUrls(env);
  const cacheKey = `${oauthBase}:${clientId}`;
  const cached = tokenCache.get(cacheKey);
  if (!forceRefresh && cached && cached.expiresAt > Date.now()) {
    return cached.accessToken;
  }

  const explicitScope = (env.QF_CONTENT_SCOPE || '').trim();
  const cachedScope = workingScopeCache.get(cacheKey);
  const candidateScopes = explicitScope
    ? [explicitScope]
    : cachedScope
      ? [cachedScope]
      : ['content', GRANULAR_CONTENT_SCOPE];

  const basicAuth = Buffer.from(`${clientId}:${clientSecret}`).toString('base64');
  let lastError = null;

  for (let i = 0; i < candidateScopes.length; i += 1) {
    const scope = candidateScopes[i];
    const response = await fetch(`${oauthBase}/oauth2/token`, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${basicAuth}`,
        'Content-Type': 'application/x-www-form-urlencoded',
        Accept: 'application/json',
      },
      body: new URLSearchParams({
        grant_type: 'client_credentials',
        scope,
      }).toString(),
    });

    if (response.ok) {
      const data = await response.json();
      if (!data?.access_token) {
        throw new Error('QF OAuth token response missing access_token');
      }

      const expiresIn = Number(data.expires_in) || 3600;
      workingScopeCache.set(cacheKey, scope);
      tokenCache.set(cacheKey, {
        accessToken: data.access_token,
        expiresAt: Date.now() + Math.max(60, expiresIn - 60) * 1000,
      });

      return data.access_token;
    }

    const detail = await response.text().catch(() => '');
    const isInvalidScope = response.status === 400 && /invalid_scope/i.test(detail);
    lastError = new Error(`QF OAuth token request failed (${response.status}): ${detail.slice(0, 200)}`);
    lastError.status = response.status;

    if (!isInvalidScope || i === candidateScopes.length - 1) {
      throw lastError;
    }
  }

  throw lastError || new Error('QF OAuth token request failed');
}

async function qfContentFetch(env, path) {
  const clientId = (env.QF_CLIENT_ID || '').trim();
  const { apiBase } = getQfUrls(env);
  const url = `${apiBase}/content/api/v4${path}`;

  let token = await getAppAccessToken(env, false);
  let res = await fetch(url, {
    headers: {
      'x-auth-token': token,
      'x-client-id': clientId,
      Accept: 'application/json',
    },
  });

  if (res.status === 401) {
    token = await getAppAccessToken(env, true);
    res = await fetch(url, {
      headers: {
        'x-auth-token': token,
        'x-client-id': clientId,
        Accept: 'application/json',
      },
    });
  }

  return res;
}

function getBearerToken(req) {
  const authHeader = req.headers?.authorization || req.headers?.Authorization || '';
  if (typeof authHeader !== 'string') return '';
  const match = /^Bearer\s+(.+)$/i.exec(authHeader.trim());
  return match ? match[1].trim() : '';
}

async function qfUserFetch(env, path, userToken, options = {}) {
  const userClientId = (env.QF_USER_CLIENT_ID || env.QF_CLIENT_ID || '').trim();
  const { apiBase } = getQfUrls(env);
  const headers = {
    'x-auth-token': userToken,
    Authorization: `Bearer ${userToken}`,
    Accept: 'application/json',
    ...(userClientId ? { 'x-client-id': userClientId } : {}),
    ...(options.body ? { 'Content-Type': 'application/json' } : {}),
  };

  return fetch(`${apiBase}/auth/v1${path}`, {
    method: options.method || 'GET',
    headers,
    ...(options.body ? { body: JSON.stringify(options.body) } : {}),
  });
}

function normalizeVerseTimings(audioFile) {
  const rawList = audioFile?.verse_timings ?? audioFile?.timestamps ?? [];
  if (!Array.isArray(rawList)) return [];
  return rawList.map((item) => ({
    verse_key: String(item.verse_key || ''),
    timestamp_from: Number(item.timestamp_from) || 0,
    timestamp_to: Number(item.timestamp_to) || 0,
    segments: Array.isArray(item.segments) ? item.segments : [],
  }));
}

export async function handleQfRequest(req, res, ctx) {
  const env = ctx.env || process.env;
  const method = (req.method || 'GET').toUpperCase();
  const pathname = ctx.pathname || '/';
  const searchParams = ctx.searchParams || new URLSearchParams();
  const { envName, oauthBase } = getQfUrls(env);

  if (method === 'OPTIONS') {
    res.statusCode = 204;
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    res.end();
    return;
  }

  const contentConfigured = Boolean((env.QF_CLIENT_ID || '').trim() && (env.QF_CLIENT_SECRET || '').trim());
  const userClientId = (env.QF_USER_CLIENT_ID || env.QF_CLIENT_ID || '').trim();
  const userClientSecret = (env.QF_USER_CLIENT_SECRET || env.QF_CLIENT_SECRET || '').trim();
  const quranIdConfigured = Boolean(userClientId);
  const scopes = (env.QF_USER_SCOPES || DEFAULT_SCOPES).trim();

  try {
    if (pathname === '/api/qf/status' && method === 'GET') {
      sendJson(res, 200, {
        contentConfigured,
        quranIdConfigured,
        env: envName,
        scopes,
      });
      return;
    }

    if (pathname === '/api/qf/tafsir' && method === 'GET') {
      const ayah = (searchParams.get('ayah') || '').trim();
      if (!/^\d{1,3}:\d{1,3}$/.test(ayah)) {
        sendJson(res, 400, { error: 'INVALID_AYAH', message: 'Query parameter ayah must look like "1:1".' });
        return;
      }
      if (!contentConfigured) {
        sendJson(res, 503, {
          error: 'QF_NOT_CONFIGURED',
          message: 'Quran Foundation Content API credentials (QF_CLIENT_ID / QF_CLIENT_SECRET) are not configured on the server.',
        });
        return;
      }

      // Tafsir Ibn Kathir (Abridged) ONLY — resource ID 169
      const upstream = await qfContentFetch(env, `/tafsirs/169/by_ayah/${encodeURIComponent(ayah)}`);
      if (!upstream.ok) {
        const detail = await upstream.text().catch(() => '');
        sendJson(res, upstream.status, {
          error: 'QF_UPSTREAM_ERROR',
          message: `Failed to load Tafsir Ibn Kathir (${upstream.status}).`,
          detail: detail.slice(0, 200),
        });
        return;
      }

      const data = await upstream.json();
      const tafsirObj = data?.tafsir ?? (Array.isArray(data?.tafsirs) ? data.tafsirs[0] : null);
      sendJson(
        res,
        200,
        {
          source: 'quran-foundation',
          resourceId: 169,
          resourceName: tafsirObj?.resource_name || 'Tafsir Ibn Kathir (Abridged)',
          verseKey: tafsirObj?.verse_key || ayah,
          text: tafsirObj?.text || '',
        },
        { 'Cache-Control': 'public, max-age=86400' }
      );
      return;
    }

    if (pathname === '/api/qf/chapter-info' && method === 'GET') {
      const chapter = Number(searchParams.get('chapter'));
      const language = (searchParams.get('language') || 'en').replace(/[^a-zA-Z-]/g, '') || 'en';
      if (!Number.isInteger(chapter) || chapter < 1 || chapter > 114) {
        sendJson(res, 400, { error: 'INVALID_CHAPTER', message: 'chapter must be an integer between 1 and 114.' });
        return;
      }
      if (!contentConfigured) {
        sendJson(res, 503, {
          error: 'QF_NOT_CONFIGURED',
          message: 'Quran Foundation Content API credentials (QF_CLIENT_ID / QF_CLIENT_SECRET) are not configured on the server.',
        });
        return;
      }

      const upstream = await qfContentFetch(env, `/chapters/${chapter}/info?language=${encodeURIComponent(language)}`);
      if (!upstream.ok) {
        const detail = await upstream.text().catch(() => '');
        sendJson(res, upstream.status, {
          error: 'QF_UPSTREAM_ERROR',
          message: `Failed to load Surah info (${upstream.status}).`,
          detail: detail.slice(0, 200),
        });
        return;
      }

      const data = await upstream.json();
      const info = data?.chapter_info ?? data;
      sendJson(
        res,
        200,
        {
          source: 'quran-foundation',
          chapterId: Number(info?.chapter_id) || chapter,
          shortText: info?.short_text || '',
          text: info?.text || '',
          sourceName: info?.source || '',
        },
        { 'Cache-Control': 'public, max-age=86400' }
      );
      return;
    }

    if (pathname === '/api/qf/reciter-audio' && method === 'GET') {
      const reciterId = Number(searchParams.get('reciterId'));
      const chapter = Number(searchParams.get('chapter'));
      if (!Number.isInteger(reciterId) || reciterId < 1 || !Number.isInteger(chapter) || chapter < 1 || chapter > 114) {
        sendJson(res, 400, { error: 'INVALID_PARAMS', message: 'reciterId and chapter (1..114) are required.' });
        return;
      }
      if (!contentConfigured) {
        sendJson(res, 503, {
          error: 'QF_NOT_CONFIGURED',
          message: 'Quran Foundation Content API credentials are not configured on the server.',
        });
        return;
      }

      const upstream = await qfContentFetch(
        env,
        `/chapter_recitations/${reciterId}/${chapter}?segments=true`
      );
      if (!upstream.ok) {
        const detail = await upstream.text().catch(() => '');
        sendJson(res, upstream.status, {
          error: 'QF_UPSTREAM_ERROR',
          message: `Failed to load reciter audio (${upstream.status}).`,
          detail: detail.slice(0, 200),
        });
        return;
      }

      const data = await upstream.json();
      const rawAudioFile = data?.audio_file ?? (Array.isArray(data?.audio_files) ? data.audio_files[0] : null);
      if (!rawAudioFile?.audio_url) {
        sendJson(res, 404, { error: 'AUDIO_NOT_FOUND', message: 'Reciter audio file missing from response.' });
        return;
      }

      const normalizedUrl = String(rawAudioFile.audio_url).startsWith('//')
        ? `https:${rawAudioFile.audio_url}`
        : String(rawAudioFile.audio_url);

      sendJson(
        res,
        200,
        {
          source: 'quran-foundation',
          audio_files: [
            {
              audio_url: normalizedUrl,
              verse_timings: normalizeVerseTimings(rawAudioFile),
            },
          ],
        },
        { 'Cache-Control': 'public, max-age=3600' }
      );
      return;
    }

    if (pathname === '/api/qf/auth/config' && method === 'GET') {
      sendJson(res, 200, {
        configured: quranIdConfigured,
        authUrl: `${oauthBase}/oauth2/auth`,
        clientId: userClientId,
        scopes,
        redirectUri: (env.QF_REDIRECT_URI || '').trim(),
        env: envName,
      });
      return;
    }

    if (pathname === '/api/qf/auth/token' && method === 'POST') {
      if (!quranIdConfigured) {
        sendJson(res, 503, {
          error: 'QF_NOT_CONFIGURED',
          message: 'Quran ID client ID (QF_USER_CLIENT_ID or QF_CLIENT_ID) is not configured.',
        });
        return;
      }

      const body = (await ctx.readJsonBody()) || {};
      const grantType = body.grant_type === 'refresh_token' ? 'refresh_token' : 'authorization_code';

      const form = new URLSearchParams();
      form.set('grant_type', grantType);
      if (grantType === 'authorization_code') {
        if (!body.code || !body.code_verifier || !body.redirect_uri) {
          sendJson(res, 400, { error: 'INVALID_REQUEST', message: 'code, code_verifier, and redirect_uri are required.' });
          return;
        }
        form.set('code', String(body.code));
        form.set('code_verifier', String(body.code_verifier));
        form.set('redirect_uri', String(body.redirect_uri));
      } else {
        if (!body.refresh_token) {
          sendJson(res, 400, { error: 'INVALID_REQUEST', message: 'refresh_token is required.' });
          return;
        }
        form.set('refresh_token', String(body.refresh_token));
      }

      const headers = {
        'Content-Type': 'application/x-www-form-urlencoded',
        Accept: 'application/json',
      };
      if (userClientSecret) {
        headers.Authorization = `Basic ${Buffer.from(`${userClientId}:${userClientSecret}`).toString('base64')}`;
      } else {
        form.set('client_id', userClientId);
      }

      const tokenRes = await fetch(`${oauthBase}/oauth2/token`, {
        method: 'POST',
        headers,
        body: form.toString(),
      });

      const tokenData = await tokenRes.json().catch(() => null);
      if (!tokenRes.ok || !tokenData?.access_token) {
        sendJson(res, tokenRes.status || 400, {
          error: tokenData?.error || 'TOKEN_EXCHANGE_FAILED',
          message: tokenData?.error_description || 'Could not complete Quran ID sign-in.',
        });
        return;
      }

      let userProfile = null;
      const claims = decodeJwtPayload(tokenData.id_token) || decodeJwtPayload(tokenData.access_token);
      if (claims) {
        userProfile = {
          sub: String(claims.sub || ''),
          name: claims.name || claims.preferred_username || undefined,
          email: claims.email || undefined,
        };
      }

      if (!userProfile?.name && !userProfile?.email) {
        try {
          const infoRes = await fetch(`${oauthBase}/userinfo`, {
            headers: {
              Authorization: `Bearer ${tokenData.access_token}`,
              Accept: 'application/json',
            },
          });
          if (infoRes.ok) {
            const info = await infoRes.json();
            userProfile = {
              sub: String(info.sub || userProfile?.sub || ''),
              name: info.name || info.preferred_username || undefined,
              email: info.email || undefined,
            };
          }
        } catch {
          // Non-fatal: userinfo scope might not be enabled
        }
      }

      sendJson(res, 200, {
        access_token: tokenData.access_token,
        refresh_token: tokenData.refresh_token || null,
        expires_in: Number(tokenData.expires_in) || 3600,
        id_token: tokenData.id_token || null,
        user: userProfile,
      });
      return;
    }

    if (pathname.startsWith('/api/qf/user/')) {
      const userToken = getBearerToken(req);
      if (!userToken) {
        sendJson(res, 401, { error: 'UNAUTHORIZED', message: 'Missing Quran ID Bearer token.' });
        return;
      }

      if (pathname === '/api/qf/user/bookmarks') {
        if (method === 'GET') {
          const upstream = await qfUserFetch(env, '/bookmarks', userToken);
          const payload = await upstream.json().catch(() => ({}));
          sendJson(res, upstream.status, payload);
          return;
        }
        if (method === 'POST' || method === 'DELETE') {
          const body = (await ctx.readJsonBody()) || {};
          const upstream = await qfUserFetch(env, '/bookmarks', userToken, {
            method,
            body,
          });
          const payload = await upstream.json().catch(() => ({}));
          sendJson(res, upstream.status, payload);
          return;
        }
      }

      if (pathname === '/api/qf/user/reading-sessions' && method === 'POST') {
        const body = (await ctx.readJsonBody()) || {};
        const upstream = await qfUserFetch(env, '/reading-sessions', userToken, {
          method: 'POST',
          body,
        });
        const payload = await upstream.json().catch(() => ({}));
        sendJson(res, upstream.status, payload);
        return;
      }

      if (pathname === '/api/qf/user/activity-days' && method === 'POST') {
        const body = (await ctx.readJsonBody()) || {};
        const upstream = await qfUserFetch(env, '/activity-days', userToken, {
          method: 'POST',
          body,
        });
        const payload = await upstream.json().catch(() => ({}));
        sendJson(res, upstream.status, payload);
        return;
      }

      if (pathname === '/api/qf/user/streaks' && method === 'GET') {
        const upstream = await qfUserFetch(env, '/streaks', userToken);
        const payload = await upstream.json().catch(() => ({}));
        sendJson(res, upstream.status, payload);
        return;
      }
    }

    sendJson(res, 404, { error: 'NOT_FOUND', message: `Unknown endpoint: ${pathname}` });
  } catch (err) {
    const statusCode = err?.code === 'QF_NOT_CONFIGURED' ? 503 : Number(err?.status) || 500;
    sendJson(res, statusCode, {
      error: err?.code || 'INTERNAL_ERROR',
      message: err instanceof Error ? err.message : 'Unexpected server error',
    });
  }
}
