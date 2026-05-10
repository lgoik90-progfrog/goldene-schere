const crypto = require("crypto");

const sessions = new Map();
const failedAttempts = new Map();
const COOKIE_NAME = "goldene-schere-admin";
const SESSION_DURATION_MS = 1000 * 60 * 60 * 8;
const MAX_FAILED_ATTEMPTS = 5;
const FAILED_ATTEMPT_WINDOW_MS = 1000 * 60 * 15; // 15 Minuten

function createSession() {
  const token = crypto.randomBytes(24).toString("hex");
  sessions.set(token, {
    expiresAt: Date.now() + SESSION_DURATION_MS
  });
  return token;
}

function parseCookies(header = "") {
  return header
    .split(";")
    .map((entry) => entry.trim())
    .filter(Boolean)
    .reduce((cookies, pair) => {
      const separatorIndex = pair.indexOf("=");
      const key = pair.slice(0, separatorIndex);
      const value = pair.slice(separatorIndex + 1);
      cookies[key] = decodeURIComponent(value);
      return cookies;
    }, {});
}

function getSessionToken(request) {
  const cookies = parseCookies(request.headers.cookie || "");
  return cookies[COOKIE_NAME];
}

function clearSession(request) {
  const token = getSessionToken(request);
  if (!token) {
    return false;
  }

  return sessions.delete(token);
}

function hasValidSession(request) {
  const token = getSessionToken(request);
  if (!token) {
    return false;
  }

  const session = sessions.get(token);
  if (!session) {
    return false;
  }

  if (session.expiresAt <= Date.now()) {
    sessions.delete(token);
    return false;
  }

  return true;
}

function createSessionCookie(token, options = {}) {
  const parts = [
    `${COOKIE_NAME}=${encodeURIComponent(token)}`,
    "Path=/",
    "HttpOnly",
    `SameSite=${options.sameSite || "Lax"}`,
    `Max-Age=${SESSION_DURATION_MS / 1000}`
  ];

  if (options.secure) {
    parts.push("Secure");
  }

  return parts.join("; ");
}

function createExpiredSessionCookie(options = {}) {
  const parts = [
    `${COOKIE_NAME}=`,
    "Path=/",
    "HttpOnly",
    `SameSite=${options.sameSite || "Lax"}`,
    "Max-Age=0"
  ];

  if (options.secure) {
    parts.push("Secure");
  }

  return parts.join("; ");
}

function isRateLimited(ip) {
  const attempts = failedAttempts.get(ip) || [];
  const now = Date.now();
  const recentAttempts = attempts.filter((timestamp) => now - timestamp < FAILED_ATTEMPT_WINDOW_MS);
  failedAttempts.set(ip, recentAttempts);
  return recentAttempts.length >= MAX_FAILED_ATTEMPTS;
}

function recordFailedAttempt(ip) {
  const attempts = failedAttempts.get(ip) || [];
  attempts.push(Date.now());
  failedAttempts.set(ip, attempts);
}

module.exports = {
  clearSession,
  createExpiredSessionCookie,
  createSession,
  createSessionCookie,
  hasValidSession,
  isRateLimited,
  recordFailedAttempt
};
