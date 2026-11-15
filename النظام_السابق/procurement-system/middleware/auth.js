/**
 * middleware/auth.js
 * ---------------------------------------------
 * Authentication middleware based on JSON Web Tokens (JWT).
 *
 * The token is sent either:
 *   - in the Authorization header:  "Bearer <token>"
 *   - or in a cookie called "token" (set by /api/auth/login)
 *
 * TODO: add proper auth later (refresh tokens, logout, token revocation)
 * ---------------------------------------------
 */

const jwt = require('jsonwebtoken');

// Secret used to sign the tokens (from .env)
const JWT_SECRET = process.env.JWT_SECRET || 'secret123';
const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || '30d';

/**
 * Create a signed token for a user object
 * We put the basic user info inside the token so we don't need to query the DB every time.
 */
function signToken(user) {
  return jwt.sign(
    {
      id: user.id,
      username: user.username,
      full_name: user.full_name,
      role: user.role,
      project: user.project,
    },
    JWT_SECRET,
    { expiresIn: JWT_EXPIRES_IN }
  );
}

/**
 * Middleware: make sure the user is logged in.
 * If the token is valid, req.user will contain the decoded payload.
 */
function requireLogin(req, res, next) {
  let token = null;

  // 1) Try the Authorization header first
  const header = req.headers['authorization'];
  if (header && header.startsWith('Bearer ')) {
    token = header.substring(7);
  }

  // 2) Fallback to the cookie
  if (!token && req.cookies && req.cookies.token) {
    token = req.cookies.token;
  }

  if (!token) {
    return res.status(401).json({ error: 'غير مصرح - الرجاء تسجيل الدخول' });
  }

  try {
    const payload = jwt.verify(token, JWT_SECRET);
    req.user = payload;
    return next();
  } catch (err) {
    console.error('[auth] invalid token:', err.message);
    return res.status(401).json({ error: 'انتهت الجلسة - الرجاء تسجيل الدخول مرة أخرى' });
  }
}

/**
 * Middleware factory: allow only specific roles.
 * Example: router.get('/admin', requireLogin, requireRole('admin'), handler)
 */
function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return res.status(403).json({ error: 'ليس لديك صلاحية' });
    }
    next();
  };
}

module.exports = { signToken, requireLogin, requireRole, JWT_SECRET };
