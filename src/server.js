'use strict';

require('dotenv').config();

const express = require('express');
const axios   = require('axios');
const { handleInbound } = require('./conversation');

const app  = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());

// ─── Health check ─────────────────────────────────────────────────────────────
app.get('/health', (_req, res) => res.json({ status: 'ok', service: 'mvp-cleaning-sms-bot' }));

// ─── Aircall SMS webhook ───────────────────────────────────────────────────────
/**
 * Aircall fires a POST to this endpoint whenever an SMS is received on your
 * Aircall number. The payload shape (simplified) is:
 *
 *   {
 *     "event": "message.created",
 *     "data": {
 *       "id": "...",
 *       "conversation_id": "...",
 *       "from": "+15551234567",
 *       "to": "+18001112222",
 *       "body": "Hi I need a deep clean",
 *       "direction": "inbound"
 *     }
 *   }
 *
 * Configure this URL in Aircall → Settings → Integrations → Webhooks.
 */
app.post('/webhook/aircall', async (req, res) => {
  // Acknowledge quickly — Aircall expects a 2xx within a few seconds
  res.sendStatus(200);

  const { event, data } = req.body;

  // Only handle inbound SMS messages
  if (event !== 'message.created' || !data || data.direction !== 'inbound') {
    return;
  }

  const phone = data.from;
  const body  = data.body || '';

  if (!phone) {
    console.warn('[webhook] Received message with no "from" number, skipping.');
    return;
  }

  console.log(`[webhook] Inbound SMS from ${phone}: "${body}"`);

  try {
    const replies = await handleInbound(phone, body);

    // Send each reply via Aircall Messages API in sequence
    for (const text of replies) {
      await sendSMS(phone, data.conversation_id, text);
    }
  } catch (err) {
    console.error('[webhook] Error processing inbound SMS:', err.message);
  }
});

// ─── Aircall outbound SMS helper ──────────────────────────────────────────────
/**
 * Send an SMS reply via Aircall's Messages API.
 *
 * POST https://api.aircall.io/v1/conversations/{conversation_id}/messages
 *
 * Auth: Basic (API_ID:API_TOKEN as base64)
 */
async function sendSMS(toPhone, conversationId, text) {
  const apiId    = process.env.AIRCALL_API_ID;
  const apiToken = process.env.AIRCALL_API_TOKEN;
  const numberId = process.env.AIRCALL_NUMBER_ID;

  if (!apiId || !apiToken) {
    console.warn('[aircall] AIRCALL_API_ID / AIRCALL_API_TOKEN not set — skipping send.');
    return;
  }

  const credentials = Buffer.from(`${apiId}:${apiToken}`).toString('base64');

  try {
    await axios.post(
      `https://api.aircall.io/v1/conversations/${conversationId}/messages`,
      {
        body: text,
        from: numberId || undefined,
      },
      {
        headers: {
          Authorization: `Basic ${credentials}`,
          'Content-Type': 'application/json',
        },
        timeout: 8000,
      }
    );
    console.log(`[aircall] Sent to ${toPhone}: "${text.substring(0, 60)}..."`);
  } catch (err) {
    const status = err.response ? err.response.status : 'network error';
    console.error(`[aircall] Failed to send SMS (${status}):`, err.message);
  }
}

// ─── Start server ─────────────────────────────────────────────────────────────
if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`MVP Cleaning SMS bot listening on port ${PORT}`);
  });
}

module.exports = { app, sendSMS };
