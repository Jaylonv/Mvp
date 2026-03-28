'use strict';

/**
 * FAQ detection and response logic for MVP Cleaning SMS bot.
 *
 * Each FAQ entry has:
 *   keywords  - array of strings; if ANY appear in the normalized message, it matches
 *   response  - string returned to the customer
 *   priority  - lower number = checked first (for specificity)
 *
 * After answering a FAQ, the bot re-prompts the user for the current step
 * so the booking flow doesn't stall.
 */

const FAQS = [
  // ── Pricing ────────────────────────────────────────────────────────────────
  {
    priority: 10,
    keywords: ['price', 'pricing', 'cost', 'how much', 'rate', 'rates', 'charge', 'fee', 'quote', 'estimate'],
    response:
      `Here's a general pricing overview for MVP Cleaning:\n\n` +
      `🧹 Basic Clean — starting at $120\n` +
      `🔬 Deep Clean — starting at $200\n` +
      `📦 Move-Out Clean — starting at $250\n` +
      `🌀 Carpet Cleaning — starting at $80/room\n\n` +
      `Final price depends on home size and condition. We'll confirm exact pricing when our team follows up!`,
  },

  // ── Basic Clean specifics ──────────────────────────────────────────────────
  {
    priority: 20,
    keywords: ['basic clean include', 'basic include', 'basic cleaning include', 'what is basic', "what's basic", 'basic clean cover'],
    response:
      `Our Basic Clean covers the essentials:\n\n` +
      `✅ Dusting surfaces & ceiling fans\n` +
      `✅ Vacuuming & mopping floors\n` +
      `✅ Cleaning bathrooms (toilet, sink, tub/shower, mirror)\n` +
      `✅ Wiping kitchen counters, stovetop & exterior appliances\n` +
      `✅ Emptying trash\n\n` +
      `Perfect for regular maintenance. Starting at $120.`,
  },

  // ── Deep Clean specifics ───────────────────────────────────────────────────
  {
    priority: 20,
    keywords: ['deep clean include', 'deep include', 'deep cleaning include', 'what is deep', "what's deep", 'deep clean cover'],
    response:
      `Our Deep Clean is a top-to-bottom scrub:\n\n` +
      `✅ Everything in the Basic Clean, PLUS:\n` +
      `✅ Inside oven, microwave & refrigerator\n` +
      `✅ Inside cabinets & drawers\n` +
      `✅ Baseboards, window sills & blinds\n` +
      `✅ Grout scrubbing in bathrooms\n` +
      `✅ Light fixtures & switches\n\n` +
      `Ideal for first-time or seasonal cleans. Starting at $200.`,
  },

  // ── Move-Out Clean specifics ───────────────────────────────────────────────
  {
    priority: 20,
    keywords: ['move out include', 'move-out include', 'moveout include', 'what is move out', 'move out clean cover', 'end of lease include'],
    response:
      `Our Move-Out Clean is designed to get your deposit back:\n\n` +
      `✅ Full Deep Clean of entire property\n` +
      `✅ Inside all appliances (oven, fridge, dishwasher)\n` +
      `✅ All cabinets & closets cleaned inside/out\n` +
      `✅ Walls spot-cleaned\n` +
      `✅ Garage sweep (if applicable)\n\n` +
      `Available for vacant properties only. Starting at $250.`,
  },

  // ── Carpet Cleaning specifics ──────────────────────────────────────────────
  {
    priority: 20,
    keywords: ['carpet include', 'carpet cleaning include', 'what is carpet', 'carpet cover', 'steam clean include'],
    response:
      `Our Carpet Cleaning service includes:\n\n` +
      `✅ Hot water extraction (steam cleaning)\n` +
      `✅ Pre-treatment of stains & high-traffic areas\n` +
      `✅ Deodorizing treatment\n` +
      `✅ Furniture moving (light pieces)\n\n` +
      `Priced at $80/room. Hallways & stairs priced separately.`,
  },

  // ── Service area ───────────────────────────────────────────────────────────
  {
    priority: 30,
    keywords: ['service area', 'area', 'location', 'where', 'do you serve', 'do you come to', 'cover', 'travel'],
    response:
      `MVP Cleaning serves the greater [YOUR CITY] area including surrounding neighborhoods. ` +
      `If you're unsure whether we cover your address, just share it and we'll confirm! 📍`,
  },

  // ── Payment ────────────────────────────────────────────────────────────────
  {
    priority: 30,
    keywords: ['pay', 'payment', 'credit card', 'cash', 'venmo', 'zelle', 'check', 'invoice', 'billing'],
    response:
      `We accept:\n\n` +
      `💳 Credit & debit cards (Visa, MC, Amex)\n` +
      `💵 Cash\n` +
      `📱 Zelle & Venmo\n` +
      `🧾 Check (payable to MVP Cleaning)\n\n` +
      `Payment is collected after the cleaning is complete.`,
  },

  // ── Cancellation / reschedule ──────────────────────────────────────────────
  {
    priority: 30,
    keywords: ['cancel', 'cancellation', 'reschedule', 'rescheduling', 'change appointment', 'cancel policy', 'refund'],
    response:
      `Our cancellation policy:\n\n` +
      `✅ Cancel or reschedule at least 24 hours before your appointment — no charge.\n` +
      `⚠️  Less than 24 hours notice — a $50 late-cancellation fee applies.\n\n` +
      `To reschedule, just reply here or call us directly!`,
  },

  // ── Timing / duration ──────────────────────────────────────────────────────
  {
    priority: 30,
    keywords: ['how long', 'duration', 'time to clean', 'hours', 'take long'],
    response:
      `Cleaning times vary by home size and service type:\n\n` +
      `🧹 Basic Clean — 1.5 to 3 hours\n` +
      `🔬 Deep Clean — 3 to 5 hours\n` +
      `📦 Move-Out Clean — 4 to 6 hours\n` +
      `🌀 Carpet Cleaning — 1 to 2 hours (per room)\n\n` +
      `Our team will give you a more precise estimate when they confirm your appointment.`,
  },

  // ── Products / supplies ────────────────────────────────────────────────────
  {
    priority: 30,
    keywords: ['supplies', 'products', 'equipment', 'bring', 'eco', 'green', 'chemical', 'pet safe', 'pet-safe', 'child safe'],
    response:
      `MVP Cleaning brings all supplies and equipment at no extra charge! 🧴\n\n` +
      `We use professional-grade, eco-friendly products that are safe for pets and children. ` +
      `If you have specific product preferences or allergies, just let us know and we'll accommodate!`,
  },

  // ── Trust / insurance ──────────────────────────────────────────────────────
  {
    priority: 40,
    keywords: ['insured', 'licensed', 'bonded', 'background check', 'trust', 'safe', 'vetted'],
    response:
      `Great question! MVP Cleaning is fully licensed, bonded, and insured. ` +
      `All our cleaners pass thorough background checks and are trained MVP professionals. ` +
      `Your home is in safe hands. 🏠✅`,
  },

  // ── Hours of operation ─────────────────────────────────────────────────────
  {
    priority: 40,
    keywords: [
      'business hours', 'hours of operation', 'opening hours',
      'are you open', 'when are you open', 'when do you open',
      'open on saturday', 'open on sunday', 'open weekends',
      'do you work on weekends', 'work saturdays', 'work sundays',
    ],
    response:
      `MVP Cleaning is available:\n\n` +
      `📅 Monday – Friday: 8am – 6pm\n` +
      `📅 Saturday: 9am – 4pm\n` +
      `📅 Sunday: Closed\n\n` +
      `We'll do our best to accommodate your preferred time!`,
  },
];

/**
 * Check if a message matches a FAQ.
 * Returns the FAQ response string, or null if no match.
 *
 * Matches on keyword substrings (case-insensitive).
 * Sorted by priority ascending so more specific entries win.
 */
function detectFAQ(text) {
  const normalized = text.trim().toLowerCase();
  const sorted = [...FAQS].sort((a, b) => a.priority - b.priority);

  for (const faq of sorted) {
    if (faq.keywords.some((kw) => normalized.includes(kw))) {
      return faq.response;
    }
  }

  return null;
}

module.exports = { FAQS, detectFAQ };
