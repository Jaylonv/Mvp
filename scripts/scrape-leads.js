#!/usr/bin/env node
'use strict';

/**
 * CLI: scrape commercial cleaning leads from Google Maps via Apify.
 *
 * Usage:
 *   node scripts/scrape-leads.js --location "Houston, TX"
 *   node scripts/scrape-leads.js --location "Dallas, TX" --max 30 --out leads.csv
 *   node scripts/scrape-leads.js --location "Austin, TX" --terms "gym,daycare"
 *
 * Flags:
 *   --location   (required) e.g. "Houston, TX"
 *   --terms      comma-separated search terms. Defaults to MVP Cleaning's target categories.
 *   --max        max places per term (default 50)
 *   --out        output file path. .csv writes CSV, anything else writes JSON. Defaults to stdout.
 *
 * Requires APIFY_API_TOKEN in the environment (.env).
 */

require('dotenv').config();
const fs = require('fs');
const path = require('path');
const { scrapeBusinessLeads } = require('../src/apify');

const DEFAULT_TERMS = [
  'property management company',
  'gym',
  'daycare',
  'yoga studio',
  'dance studio',
  'real estate office',
  'medical office',
  'office building',
];

function parseArgs(argv) {
  const args = {};
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const key = a.slice(2);
      const next = argv[i + 1];
      if (!next || next.startsWith('--')) {
        args[key] = true;
      } else {
        args[key] = next;
        i++;
      }
    }
  }
  return args;
}

function toCsv(rows) {
  if (rows.length === 0) return '';
  const headers = Object.keys(rows[0]);
  const esc = (v) => {
    if (v === null || v === undefined) return '';
    const s = String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines = [headers.join(',')];
  for (const row of rows) {
    lines.push(headers.map((h) => esc(row[h])).join(','));
  }
  return lines.join('\n');
}

function dedupeByPhone(leads) {
  const seen = new Set();
  const out = [];
  for (const lead of leads) {
    const digits = (lead.phone || '').replace(/\D/g, '');
    if (!digits) continue;
    const key = digits.slice(-10);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(lead);
  }
  return out;
}

async function main() {
  const args = parseArgs(process.argv);

  if (!args.location) {
    console.error('Error: --location is required.\n');
    console.error('Example: node scripts/scrape-leads.js --location "Houston, TX"');
    process.exit(1);
  }

  const searchTerms = args.terms
    ? String(args.terms).split(',').map((s) => s.trim()).filter(Boolean)
    : DEFAULT_TERMS;

  const maxPerTerm = args.max ? parseInt(args.max, 10) : 50;

  console.error(`[leads] Searching ${searchTerms.length} term(s) in "${args.location}" (max ${maxPerTerm}/term)...`);

  const raw = await scrapeBusinessLeads({
    searchTerms,
    location: args.location,
    maxPerTerm,
  });

  const leads = dedupeByPhone(raw);
  console.error(`[leads] Got ${raw.length} raw results → ${leads.length} unique after dedupe.`);

  if (args.out) {
    const outPath = path.resolve(args.out);
    const content = outPath.toLowerCase().endsWith('.csv')
      ? toCsv(leads)
      : JSON.stringify(leads, null, 2);
    fs.writeFileSync(outPath, content);
    console.error(`[leads] Wrote ${leads.length} leads → ${outPath}`);
  } else {
    process.stdout.write(JSON.stringify(leads, null, 2) + '\n');
  }
}

if (require.main === module) {
  main().catch((err) => {
    console.error('[leads] Error:', err.message);
    process.exit(1);
  });
}

module.exports = { parseArgs, toCsv, dedupeByPhone, DEFAULT_TERMS };
