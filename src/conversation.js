'use strict';

const sessionStore = require('./sessionStore');
const { MSG, parseService, parseDate, isCancelIntent, isConfirmYes, isConfirmNo } = require('./flow');
const { detectFAQ } = require('./faqs');
const maidcentral = require('./maidcentral');

/**
 * Main entry point. Given an inbound SMS (phone + body), returns an array of
 * reply strings. Multiple replies are sent in sequence (Aircall supports it).
 *
 * @param {string} phone  - E.164 phone number of the sender, e.g. "+15551234567"
 * @param {string} body   - Raw SMS text from the customer
 * @returns {Promise<string[]>} - One or more reply messages
 */
async function handleInbound(phone, body) {
  const session = sessionStore.getOrCreateSession(phone);
  const text = (body || '').trim();

  // ── Global: cancel/restart intent ─────────────────────────────────────────
  if (isCancelIntent(text) && session.state !== 'GREETING') {
    sessionStore.deleteSession(phone);
    return [MSG.cancelled()];
  }

  // ── Global: FAQ intercept (answer + re-prompt current step) ───────────────
  const faqAnswer = detectFAQ(text);
  if (faqAnswer && session.state !== 'GREETING') {
    const reprompt = getReprompt(session);
    return reprompt ? [faqAnswer, reprompt] : [faqAnswer];
  }

  // ── State machine ─────────────────────────────────────────────────────────
  switch (session.state) {
    case 'GREETING': {
      // First contact: send greeting then move to service selection
      sessionStore.updateSession(phone, { state: 'SERVICE_SELECT' });
      return [MSG.greeting()];
    }

    case 'SERVICE_SELECT': {
      // FAQ check also applies here but greeting already showed the menu
      if (faqAnswer) {
        return [faqAnswer, MSG.invalidService()];
      }

      const service = parseService(text);
      if (!service) {
        return [MSG.invalidService()];
      }

      sessionStore.updateSession(phone, {
        state: 'COLLECT_NAME',
        booking: { ...session.booking, service },
      });
      return [MSG.askName(service)];
    }

    case 'COLLECT_NAME': {
      const name = text.length >= 2 ? text : null;
      if (!name) {
        return [MSG.invalidName()];
      }

      // Capitalise first letter of each word
      const formatted = name.replace(/\b\w/g, (c) => c.toUpperCase());
      sessionStore.updateSession(phone, {
        state: 'COLLECT_ADDRESS',
        booking: { ...session.booking, name: formatted },
      });
      return [MSG.askAddress(formatted)];
    }

    case 'COLLECT_ADDRESS': {
      // Basic validation: must have at least a street number + word
      if (text.length < 5) {
        return [MSG.invalidAddress()];
      }

      sessionStore.updateSession(phone, {
        state: 'COLLECT_DATE',
        booking: { ...session.booking, address: text },
      });
      return [MSG.askDate()];
    }

    case 'COLLECT_DATE': {
      const date = parseDate(text);
      if (!date) {
        return [MSG.invalidDate()];
      }

      const updatedSession = sessionStore.updateSession(phone, {
        state: 'CONFIRM',
        booking: { ...session.booking, preferredDate: date },
      });
      return [MSG.confirm(updatedSession.booking)];
    }

    case 'CONFIRM': {
      if (isConfirmYes(text)) {
        sessionStore.updateSession(phone, { state: 'CREATING_JOB' });
        const currentSession = sessionStore.getSession(phone);

        try {
          await maidcentral.createJob(currentSession.booking);
          const name = currentSession.booking.name;
          sessionStore.deleteSession(phone);
          return [MSG.completed(name)];
        } catch (err) {
          console.error('[conversation] MaidCentral job creation failed:', err.message);
          sessionStore.deleteSession(phone);
          return [MSG.creationError()];
        }
      }

      if (isConfirmNo(text)) {
        // Reset to service selection so customer can re-enter details
        sessionStore.updateSession(phone, {
          state: 'SERVICE_SELECT',
          booking: { service: null, name: null, address: null, preferredDate: null },
        });
        return [MSG.confirmNo()];
      }

      // Unrecognised response — re-show the confirmation
      const currentSession = sessionStore.getSession(phone);
      return [MSG.confirm(currentSession.booking)];
    }

    case 'CREATING_JOB': {
      return ['Your booking is still being processed. Please wait just a moment! ⏳'];
    }

    default: {
      // Shouldn't happen — reset
      sessionStore.deleteSession(phone);
      const fresh = sessionStore.getOrCreateSession(phone);
      sessionStore.updateSession(phone, { state: 'SERVICE_SELECT' });
      return [MSG.greeting()];
    }
  }
}

/**
 * Return a re-prompt message for the current state so the bot stays on track
 * after answering a FAQ.
 */
function getReprompt(session) {
  switch (session.state) {
    case 'SERVICE_SELECT':
      return (
        `Which service would you like to book?\n\n` +
        `1️⃣ Basic Clean  2️⃣ Deep Clean  3️⃣ Move-Out Clean  4️⃣ Carpet Cleaning`
      );
    case 'COLLECT_NAME':
      return `What's your name?`;
    case 'COLLECT_ADDRESS':
      return `What's the address we'll be cleaning?`;
    case 'COLLECT_DATE':
      return `What date and time works best for you?`;
    case 'CONFIRM':
      return MSG.confirm(session.booking);
    default:
      return null;
  }
}

module.exports = { handleInbound };
