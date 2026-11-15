'use strict';

/** Security headers on every response. No inline script or style is used anywhere. */
function securityHeaders(req, res, next) {
  res.setHeader('Content-Security-Policy', "default-src 'self'; img-src 'self' data:; frame-ancestors 'none'; form-action 'self'; base-uri 'none'");
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'same-origin');
  res.setHeader('X-Frame-Options', 'DENY');
  next();
}

/**
 * Writes are accepted only from this app's own pages. Refuse when the browser
 * says cross-site, or when neither Origin nor Referer matches APP_ORIGIN
 * (including when both are missing). APP_ORIGIN may list several origins,
 * comma-separated (e.g. localhost and the LAN address used from a phone).
 */
function originCheck(appOrigin) {
  const allowed = String(appOrigin).split(',').map((s) => s.trim().replace(/\/$/, '')).filter(Boolean);
  const refuse = (res) => res.status(403).type('text/plain; charset=utf-8')
    .send(`Forbidden origin. افتح النظام من العنوان: ${allowed.join(' أو ')}`);
  return (req, res, next) => {
    if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
    if (req.headers['sec-fetch-site'] === 'cross-site') return refuse(res);
    const origin = req.headers.origin;
    const referer = req.headers.referer || '';
    const ok = origin ? allowed.includes(origin) : allowed.some((o) => referer.startsWith(`${o}/`));
    if (!ok) return refuse(res);
    next();
  };
}

module.exports = { securityHeaders, originCheck };
