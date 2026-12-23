const http = require('node:http');
const https = require('node:https');

/** Local web development only; fixed upstream, never accepts a target from the request. */
function createDevApiProxy(targetUrl, fallback) {
  const target = new URL(targetUrl);
  if (!['http:', 'https:'].includes(target.protocol) || target.pathname !== '/' || target.search || target.hash || target.username || target.password) {
    throw new Error('DEV_API_PROXY_TARGET must be an http(s) origin, without credentials/path/query.');
  }
  return (req, res, next) => {
    if (!req.url?.startsWith('/api/')) return fallback(req, res, next);
    // Expo also listens on LAN for Expo Go. Do not expose this browser proxy on LAN.
    const host = new URL(`http://${req.headers.host || 'invalid'}`).hostname;
    if (!['localhost', '127.0.0.1', '[::1]'].includes(host)) {
      res.writeHead(403).end('API proxy is available on localhost only.');
      return;
    }
    if (req.headers.origin && req.headers.origin !== `${req.socket.encrypted ? 'https' : 'http'}://${req.headers.host}`) {
      res.writeHead(403).end('Cross-origin proxy requests are not allowed.');
      return;
    }
    const headers = { ...req.headers, host: target.host };
    // The proxy is the caller of the backend; browser CORS remains same-origin locally.
    delete headers.origin;
    delete headers.referer;
    delete headers.connection;
    const transport = target.protocol === 'https:' ? https : http;
    const upstream = transport.request({
      protocol: target.protocol, hostname: target.hostname, port: target.port,
      method: req.method, path: req.url, headers,
    }, (response) => {
      const responseHeaders = { ...response.headers };
      delete responseHeaders.connection;
      delete responseHeaders['access-control-allow-origin'];
      delete responseHeaders['access-control-allow-credentials'];
      if (responseHeaders['set-cookie']) {
        responseHeaders['set-cookie'] = responseHeaders['set-cookie'].map((cookie) => {
          // Host-only local cookies. Keep HttpOnly/SameSite/expiry; never change upstream.
          let local = cookie.replace(/;\s*Domain=[^;]*/gi, '');
          // ponytail: HTTP loopback dev only; production must retain Secure over HTTPS.
          if (!req.socket.encrypted) local = local.replace(/;\s*Secure(?=;|$)/gi, '');
          return local;
        });
      }
      res.writeHead(response.statusCode || 502, responseHeaders);
      response.pipe(res);
      response.on('error', () => res.destroy());
    });
    upstream.setTimeout(30000, () => upstream.destroy(new Error('Upstream timeout')));
    upstream.on('error', () => {
      if (!res.headersSent) res.writeHead(502, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ message: 'Dev API proxy cannot reach the backend.' }));
    });
    req.on('aborted', () => upstream.destroy());
    res.on('close', () => { if (!res.writableEnded) upstream.destroy(); });
    req.pipe(upstream);
  };
}
module.exports = { createDevApiProxy };
