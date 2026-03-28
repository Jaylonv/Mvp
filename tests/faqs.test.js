'use strict';

const { detectFAQ } = require('../src/faqs');

describe('FAQ detection', () => {
  test('detects pricing question', () => {
    const result = detectFAQ('How much does it cost?');
    expect(result).not.toBeNull();
    expect(result).toContain('Basic Clean');
    expect(result).toContain('$120');
  });

  test('detects "how much" variant', () => {
    expect(detectFAQ('how much do you charge')).not.toBeNull();
  });

  test('detects rate/quote keywords', () => {
    expect(detectFAQ('Can I get a quote?')).not.toBeNull();
    expect(detectFAQ('What are your rates?')).not.toBeNull();
  });

  test('detects payment question', () => {
    const result = detectFAQ('Do you take credit card?');
    expect(result).not.toBeNull();
    expect(result).toContain('Credit');
  });

  test('detects cancellation policy', () => {
    const result = detectFAQ('What is your cancellation policy?');
    expect(result).not.toBeNull();
    expect(result).toContain('24 hours');
  });

  test('detects "how long" duration question', () => {
    const result = detectFAQ('How long does a deep clean take?');
    expect(result).not.toBeNull();
    expect(result).toContain('Deep Clean');
  });

  test('detects supplies / eco-friendly question', () => {
    const result = detectFAQ('Do you bring your own supplies?');
    expect(result).not.toBeNull();
    expect(result).toContain('eco-friendly');
  });

  test('detects insurance/bonded question', () => {
    const result = detectFAQ('Are you insured and bonded?');
    expect(result).not.toBeNull();
    expect(result).toContain('licensed');
  });

  test('detects hours of operation', () => {
    const result = detectFAQ('Are you open on Saturday?');
    expect(result).not.toBeNull();
    expect(result).toContain('Saturday');
  });

  test('detects service area question', () => {
    const result = detectFAQ('What areas do you cover?');
    expect(result).not.toBeNull();
    expect(result).toContain('area');
  });

  test('returns null for unrelated message', () => {
    expect(detectFAQ('My name is John')).toBeNull();
    expect(detectFAQ('123 Main St, Springfield')).toBeNull();
    expect(detectFAQ('Next Friday at 9am')).toBeNull();
  });

  test('is case-insensitive', () => {
    expect(detectFAQ('WHAT IS YOUR PRICE')).not.toBeNull();
    expect(detectFAQ('HOW MUCH')).not.toBeNull();
  });
});
