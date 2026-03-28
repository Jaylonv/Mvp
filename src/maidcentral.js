'use strict';

const axios = require('axios');

/**
 * MaidCentral API client for MVP Cleaning.
 *
 * Docs reference: MaidCentral REST API (v1).
 * All requests are authenticated via the x-api-key header.
 *
 * Environment variables required:
 *   MAIDCENTRAL_BASE_URL   - e.g. https://api.maidcentral.com
 *   MAIDCENTRAL_API_KEY    - your API key from MaidCentral settings
 *   MAIDCENTRAL_COMPANY_ID - your company ID
 */

// Map internal service keys to MaidCentral service type IDs.
// UPDATE these values once you have your MaidCentral account configured.
const SERVICE_TYPE_MAP = {
  basic_clean:     'BASIC',
  deep_clean:      'DEEP',
  move_out_clean:  'MOVE_OUT',
  carpet_cleaning: 'CARPET',
};

function getClient() {
  const baseURL = process.env.MAIDCENTRAL_BASE_URL;
  const apiKey  = process.env.MAIDCENTRAL_API_KEY;

  if (!baseURL || !apiKey) {
    throw new Error(
      'MaidCentral env vars not set: MAIDCENTRAL_BASE_URL and MAIDCENTRAL_API_KEY are required.'
    );
  }

  return axios.create({
    baseURL,
    timeout: 10000,
    headers: {
      'x-api-key': apiKey,
      'Content-Type': 'application/json',
    },
  });
}

/**
 * Create a new job (work order) in MaidCentral.
 *
 * @param {object} booking
 * @param {object} booking.service       - { key, label }
 * @param {string} booking.name          - Customer full name
 * @param {string} booking.address       - Service address (free text from SMS)
 * @param {string} booking.preferredDate - Preferred date string from customer
 * @param {string} [booking.phone]       - Customer phone (injected by webhook handler)
 *
 * @returns {Promise<object>} - MaidCentral job response body
 */
async function createJob(booking) {
  const client = getClient();
  const companyId = process.env.MAIDCENTRAL_COMPANY_ID;

  const serviceTypeId = SERVICE_TYPE_MAP[booking.service.key] || booking.service.key;

  const payload = {
    companyId,
    serviceType: serviceTypeId,
    customer: {
      name:  booking.name,
      phone: booking.phone || null,
    },
    address: {
      fullAddress: booking.address,
    },
    requestedDate: booking.preferredDate,
    source: 'SMS_BOT',
    notes: `Booked via MVP Cleaning SMS bot. Preferred date: ${booking.preferredDate}`,
  };

  const response = await client.post('/v1/jobs', payload);
  console.log(`[maidcentral] Job created: ID=${response.data.id}`);
  return response.data;
}

/**
 * Look up an existing customer by phone number.
 * Returns null if not found.
 */
async function findCustomerByPhone(phone) {
  const client = getClient();
  const companyId = process.env.MAIDCENTRAL_COMPANY_ID;

  try {
    const response = await client.get('/v1/customers', {
      params: { companyId, phone },
    });
    const customers = response.data.items || [];
    return customers.length > 0 ? customers[0] : null;
  } catch (err) {
    if (err.response && err.response.status === 404) return null;
    throw err;
  }
}

module.exports = { createJob, findCustomerByPhone };
