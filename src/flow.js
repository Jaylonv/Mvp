'use strict';

/**
 * Conversation flow definitions for MVP Cleaning SMS bot.
 *
 * States (in order):
 *   GREETING        → Bot sends welcome, no user input needed yet
 *   SERVICE_SELECT  → Wait for user to pick a service
 *   COLLECT_NAME    → Wait for customer's name
 *   COLLECT_ADDRESS → Wait for service address
 *   COLLECT_DATE    → Wait for preferred date/time
 *   CONFIRM         → Show summary, ask for confirmation
 *   CREATING_JOB    → Creating job in MaidCentral (transitional)
 *   COMPLETED       → Done
 *   CANCELLED       → User cancelled or bot restarted
 */

const SERVICES = {
  '1': { key: 'basic_clean',    label: 'Basic Clean' },
  '2': { key: 'deep_clean',     label: 'Deep Clean' },
  '3': { key: 'move_out_clean', label: 'Move-Out Clean' },
  '4': { key: 'carpet_cleaning',label: 'Carpet Cleaning' },
};

// Keywords that map to services (for natural-language input)
const SERVICE_KEYWORDS = {
  basic_clean:     ['basic', 'standard', 'regular', 'routine', 'normal'],
  deep_clean:      ['deep', 'thorough', 'intensive', 'detailed', 'top to bottom'],
  move_out_clean:  ['move', 'moving', 'move-out', 'moveout', 'vacancy', 'empty', 'vacate', 'end of lease'],
  carpet_cleaning: ['carpet', 'rug', 'rugs', 'steam', 'upholstery'],
};

/**
 * Parse a user message into a service selection.
 * Accepts menu numbers ("1") or natural keywords ("deep clean").
 * Returns a service object { key, label } or null.
 */
function parseService(text) {
  const normalized = text.trim().toLowerCase();

  // Number menu pick
  if (SERVICES[normalized]) return SERVICES[normalized];

  // Keyword match
  for (const [key, keywords] of Object.entries(SERVICE_KEYWORDS)) {
    if (keywords.some((kw) => normalized.includes(kw))) {
      return Object.values(SERVICES).find((s) => s.key === key);
    }
  }

  return null;
}

/**
 * Parse a preferred date string from user input.
 * Returns the raw string (trimmed) so MaidCentral/staff can interpret it.
 * Rejects clearly empty replies.
 */
function parseDate(text) {
  const trimmed = text.trim();
  if (trimmed.length < 2) return null;
  return trimmed;
}

/**
 * Detect if user wants to cancel / restart.
 */
function isCancelIntent(text) {
  const normalized = text.trim().toLowerCase();
  return ['cancel', 'stop', 'quit', 'restart', 'start over', 'nevermind', 'never mind'].some(
    (kw) => normalized.includes(kw)
  );
}

/**
 * Detect affirmative confirmation ("yes", "confirm", "correct", "y", "yep", "sure").
 */
function isConfirmYes(text) {
  const normalized = text.trim().toLowerCase();
  return ['yes', 'y', 'yep', 'yeah', 'yup', 'correct', 'confirm', 'ok', 'okay', 'sure', 'sounds good'].some(
    (kw) => normalized === kw || normalized.startsWith(kw + ' ')
  );
}

/**
 * Detect negative confirmation ("no", "n", "nope", "wrong").
 */
function isConfirmNo(text) {
  const normalized = text.trim().toLowerCase();
  return ['no', 'n', 'nope', 'wrong', 'incorrect', 'change', 'edit'].some(
    (kw) => normalized === kw || normalized.startsWith(kw + ' ')
  );
}

// ─── Message Templates ───────────────────────────────────────────────────────

const MSG = {
  greeting: () =>
    `Hi there! 👋 Welcome to MVP Cleaning! I'm your booking assistant.\n\n` +
    `What type of cleaning service do you need?\n\n` +
    `1️⃣ Basic Clean\n` +
    `2️⃣ Deep Clean\n` +
    `3️⃣ Move-Out Clean\n` +
    `4️⃣ Carpet Cleaning\n\n` +
    `Reply with a number or just describe what you need. You can also ask about pricing anytime!`,

  invalidService: () =>
    `Sorry, I didn't catch that! Please reply with:\n\n` +
    `1️⃣ Basic Clean\n` +
    `2️⃣ Deep Clean\n` +
    `3️⃣ Move-Out Clean\n` +
    `4️⃣ Carpet Cleaning`,

  askName: (service) =>
    `Great choice — ${service.label}! 🧹\n\nWhat's your name?`,

  invalidName: () =>
    `Could you share your name so we can get your booking set up?`,

  askAddress: (name) =>
    `Nice to meet you, ${name}! What's the address we'll be cleaning?`,

  invalidAddress: () =>
    `We'll need the full address to schedule your clean. Please include street, city, and zip code.`,

  askDate: () =>
    `What date and time works best for you? (e.g. "Friday April 4th at 10am" or "ASAP")`,

  invalidDate: () =>
    `Please let us know your preferred date and time so we can get you on the schedule!`,

  confirm: (booking) =>
    `Here's a summary of your booking:\n\n` +
    `📋 Service: ${booking.service.label}\n` +
    `👤 Name: ${booking.name}\n` +
    `📍 Address: ${booking.address}\n` +
    `📅 Date: ${booking.preferredDate}\n\n` +
    `Does this look correct? Reply YES to confirm or NO to make changes.`,

  creating: () =>
    `Perfect! We're locking in your booking now... ⏳`,

  completed: (name) =>
    `You're all set, ${name}! 🎉 Your booking has been submitted. ` +
    `Our team will reach out shortly to confirm your appointment time.\n\n` +
    `Questions? Call us at (your-number-here). Thanks for choosing MVP Cleaning! ✨`,

  cancelled: () =>
    `No problem! Your request has been cancelled. Text us anytime to start a new booking. 👋`,

  creationError: () =>
    `We hit a snag creating your booking. Our team has been notified and will reach out to you shortly to complete the process manually. Sorry for the inconvenience!`,

  confirmNo: () =>
    `No worries! Let's start over. What service did you need?\n\n` +
    `1️⃣ Basic Clean\n` +
    `2️⃣ Deep Clean\n` +
    `3️⃣ Move-Out Clean\n` +
    `4️⃣ Carpet Cleaning`,
};

module.exports = {
  SERVICES,
  SERVICE_KEYWORDS,
  MSG,
  parseService,
  parseDate,
  isCancelIntent,
  isConfirmYes,
  isConfirmNo,
};
