'use strict';

const axios = require('axios');

/**
 * Apify API client.
 *
 * Docs: https://docs.apify.com/api/v2
 *
 * Environment variables:
 *   APIFY_API_TOKEN   - personal API token from Apify Console → Settings → Integrations
 *   APIFY_BASE_URL    - optional, defaults to https://api.apify.com/v2
 *   APIFY_ACTOR_ID    - optional default actor (format: "username~actor-name" or actor ID)
 */

function getClient() {
  const token = process.env.APIFY_API_TOKEN;
  if (!token) {
    throw new Error('APIFY_API_TOKEN is not set in the environment.');
  }

  const baseURL = process.env.APIFY_BASE_URL || 'https://api.apify.com/v2';

  return axios.create({
    baseURL,
    timeout: 15000,
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
  });
}

/**
 * Fetch the authenticated user's account info. Useful as a connectivity test.
 */
async function getCurrentUser() {
  const client = getClient();
  const response = await client.get('/users/me');
  return response.data.data;
}

/**
 * Start an actor run. Returns the run object immediately (does not wait).
 *
 * @param {string} actorId - "username~actor-name" or actor ID. Defaults to APIFY_ACTOR_ID.
 * @param {object} input   - JSON input passed to the actor
 * @param {object} [opts]  - Optional { build, memory, timeout } overrides
 */
async function startActorRun(actorId, input = {}, opts = {}) {
  const client = getClient();
  const id = actorId || process.env.APIFY_ACTOR_ID;
  if (!id) {
    throw new Error('actorId is required (or set APIFY_ACTOR_ID).');
  }

  const params = {};
  if (opts.build)   params.build   = opts.build;
  if (opts.memory)  params.memory  = opts.memory;
  if (opts.timeout) params.timeout = opts.timeout;

  const response = await client.post(`/acts/${encodeURIComponent(id)}/runs`, input, { params });
  return response.data.data;
}

/**
 * Start an actor run and wait synchronously for it to finish. Apify will hold
 * the HTTP connection open up to `waitSecs` (max 300) until the run completes.
 */
async function runActorSync(actorId, input = {}, waitSecs = 120) {
  const client = getClient();
  const id = actorId || process.env.APIFY_ACTOR_ID;
  if (!id) {
    throw new Error('actorId is required (or set APIFY_ACTOR_ID).');
  }

  const response = await client.post(
    `/acts/${encodeURIComponent(id)}/run-sync`,
    input,
    { params: { waitForFinish: waitSecs } }
  );
  return response.data;
}

/**
 * Fetch items from a dataset (e.g. the defaultDatasetId on a finished run).
 *
 * @param {string} datasetId
 * @param {object} [params] - e.g. { limit, offset, clean: true, format: 'json' }
 */
async function getDatasetItems(datasetId, params = {}) {
  const client = getClient();
  const response = await client.get(`/datasets/${encodeURIComponent(datasetId)}/items`, {
    params: { format: 'json', clean: true, ...params },
  });
  return response.data;
}

/**
 * Fetch the status of an actor run.
 */
async function getRun(runId) {
  const client = getClient();
  const response = await client.get(`/actor-runs/${encodeURIComponent(runId)}`);
  return response.data.data;
}

/**
 * Scrape commercial business leads from Google Maps via the
 * `compass/crawler-google-places` actor, and return a normalized list ready
 * for an outbound call list.
 *
 * @param {object} opts
 * @param {string[]} opts.searchTerms - e.g. ["office building", "medical office", "law firm"]
 * @param {string}   opts.location    - free-text location, e.g. "Houston, TX"
 * @param {number}   [opts.maxPerTerm=50] - max places per search term
 * @param {string}   [opts.language='en']
 * @param {number}   [opts.waitSecs=300]  - how long to hold the HTTP request
 *
 * @returns {Promise<Array<{name,phone,address,website,category,rating,reviews,url,placeId}>>}
 */
async function scrapeBusinessLeads(opts) {
  const {
    searchTerms,
    location,
    maxPerTerm = 50,
    language = 'en',
    waitSecs = 300,
  } = opts || {};

  if (!Array.isArray(searchTerms) || searchTerms.length === 0) {
    throw new Error('searchTerms must be a non-empty array.');
  }
  if (!location) {
    throw new Error('location is required.');
  }

  const actorId = process.env.APIFY_LEADS_ACTOR_ID || 'compass~crawler-google-places';

  const input = {
    searchStringsArray: searchTerms,
    locationQuery: location,
    maxCrawledPlacesPerSearch: maxPerTerm,
    language,
    skipClosedPlaces: true,
  };

  const items = await runActorSync(actorId, input, waitSecs);
  const list = Array.isArray(items) ? items : (items && items.items) || [];

  return list.map((p) => ({
    name:     p.title || p.name || null,
    phone:    p.phone || p.phoneUnformatted || null,
    address:  p.address || p.street || null,
    website:  p.website || null,
    category: p.categoryName || (Array.isArray(p.categories) ? p.categories[0] : null),
    rating:   p.totalScore ?? p.rating ?? null,
    reviews:  p.reviewsCount ?? null,
    url:      p.url || null,
    placeId:  p.placeId || null,
  })).filter((lead) => lead.name && lead.phone);
}

module.exports = {
  getClient,
  getCurrentUser,
  startActorRun,
  runActorSync,
  getDatasetItems,
  getRun,
  scrapeBusinessLeads,
};
