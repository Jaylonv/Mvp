'use strict';

/**
 * In-memory session store keyed by phone number.
 * Each session tracks conversation state and collected booking data.
 *
 * Replace with Redis in production:
 *   sessions.set(phone, data)  →  await redis.setex(phone, TTL, JSON.stringify(data))
 *   sessions.get(phone)        →  JSON.parse(await redis.get(phone))
 */

const sessions = new Map();

// Expire sessions after 30 minutes of inactivity
const SESSION_TTL_MS = 30 * 60 * 1000;

function createSession(phone) {
  const session = {
    phone,
    state: 'GREETING',
    booking: {
      service: null,
      name: null,
      address: null,
      preferredDate: null,
    },
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };
  sessions.set(phone, session);
  return session;
}

function getSession(phone) {
  const session = sessions.get(phone);
  if (!session) return null;

  // Expire stale sessions
  if (Date.now() - session.updatedAt > SESSION_TTL_MS) {
    sessions.delete(phone);
    return null;
  }

  session.updatedAt = Date.now();
  return session;
}

function getOrCreateSession(phone) {
  return getSession(phone) || createSession(phone);
}

function updateSession(phone, updates) {
  const session = getSession(phone);
  if (!session) return null;
  Object.assign(session, updates, { updatedAt: Date.now() });
  sessions.set(phone, session);
  return session;
}

function deleteSession(phone) {
  sessions.delete(phone);
}

// Expose for testing
function _getSessions() {
  return sessions;
}

module.exports = {
  createSession,
  getSession,
  getOrCreateSession,
  updateSession,
  deleteSession,
  _getSessions,
};
