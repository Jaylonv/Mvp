'use strict';

// Mock MaidCentral so tests don't make real HTTP calls
jest.mock('../src/maidcentral', () => ({
  createJob: jest.fn().mockResolvedValue({ id: 'JOB-001' }),
  findCustomerByPhone: jest.fn().mockResolvedValue(null),
}));

const { handleInbound } = require('../src/conversation');
const sessionStore      = require('../src/sessionStore');
const maidcentral       = require('../src/maidcentral');

const PHONE = '+15550001111';

beforeEach(() => {
  // Clear sessions between tests
  sessionStore._getSessions().clear();
  // resetAllMocks clears calls AND drains any pending once-queues so
  // a mockRejectedValueOnce in one test can't bleed into the next.
  jest.resetAllMocks();
  // Re-establish default implementation after reset
  maidcentral.createJob.mockResolvedValue({ id: 'JOB-001' });
  maidcentral.findCustomerByPhone.mockResolvedValue(null);
});

// ─── Helper ───────────────────────────────────────────────────────────────────
async function chat(messages) {
  const replies = [];
  for (const msg of messages) {
    const r = await handleInbound(PHONE, msg);
    replies.push(r);
  }
  return replies;
}

// ─── Greeting ─────────────────────────────────────────────────────────────────
describe('Greeting', () => {
  test('first message always returns greeting menu', async () => {
    const [reply] = await chat(['hello']);
    expect(reply[0]).toContain('Welcome to MVP Cleaning');
    expect(reply[0]).toContain('Basic Clean');
    expect(reply[0]).toContain('Deep Clean');
  });

  test('session state advances to SERVICE_SELECT after greeting', async () => {
    await handleInbound(PHONE, 'hi');
    const session = sessionStore.getSession(PHONE);
    expect(session.state).toBe('SERVICE_SELECT');
  });
});

// ─── Service selection ────────────────────────────────────────────────────────
describe('Service selection', () => {
  beforeEach(async () => {
    await handleInbound(PHONE, 'hi'); // trigger greeting
  });

  test('accepts numeric menu selection "1" (Basic Clean)', async () => {
    const [reply] = await chat(['1']);
    expect(reply[0]).toContain('Basic Clean');
    expect(sessionStore.getSession(PHONE).state).toBe('COLLECT_NAME');
  });

  test('accepts numeric menu selection "2" (Deep Clean)', async () => {
    const [reply] = await chat(['2']);
    expect(reply[0]).toContain('Deep Clean');
  });

  test('accepts numeric menu selection "3" (Move-Out Clean)', async () => {
    const [reply] = await chat(['3']);
    expect(reply[0]).toContain('Move-Out Clean');
  });

  test('accepts numeric menu selection "4" (Carpet Cleaning)', async () => {
    const [reply] = await chat(['4']);
    expect(reply[0]).toContain('Carpet Cleaning');
  });

  test('accepts natural language "I need a deep clean"', async () => {
    const [reply] = await chat(['I need a deep clean']);
    expect(reply[0]).toContain('Deep Clean');
  });

  test('accepts natural language "move out"', async () => {
    const [reply] = await chat(['move out cleaning please']);
    expect(reply[0]).toContain('Move-Out Clean');
  });

  test('accepts "carpet" keyword', async () => {
    const [reply] = await chat(['carpet']);
    expect(reply[0]).toContain('Carpet Cleaning');
  });

  test('returns error for unrecognised service', async () => {
    const [reply] = await chat(['window cleaning']);
    expect(reply[0]).toContain("didn't catch that");
    expect(sessionStore.getSession(PHONE).state).toBe('SERVICE_SELECT');
  });
});

// ─── Name collection ──────────────────────────────────────────────────────────
describe('Name collection', () => {
  beforeEach(async () => {
    await chat(['hi', '2']); // greeting + service
  });

  test('stores name and advances to address', async () => {
    const [reply] = await chat(['Jane Smith']);
    expect(reply[0]).toContain('Jane Smith');
    expect(sessionStore.getSession(PHONE).state).toBe('COLLECT_ADDRESS');
  });

  test('capitalises name', async () => {
    await handleInbound(PHONE, 'john doe');
    const session = sessionStore.getSession(PHONE);
    expect(session.booking.name).toBe('John Doe');
  });

  test('rejects single-character name', async () => {
    const [reply] = await chat(['J']);
    expect(reply[0]).toContain('name');
    expect(sessionStore.getSession(PHONE).state).toBe('COLLECT_NAME');
  });
});

// ─── Address collection ───────────────────────────────────────────────────────
describe('Address collection', () => {
  beforeEach(async () => {
    await chat(['hi', '1', 'Jane Smith']);
  });

  test('stores address and asks for date', async () => {
    const [reply] = await chat(['123 Maple St, Austin TX 78701']);
    expect(reply[0]).toContain('date');
    expect(sessionStore.getSession(PHONE).state).toBe('COLLECT_DATE');
    expect(sessionStore.getSession(PHONE).booking.address).toBe('123 Maple St, Austin TX 78701');
  });

  test('rejects too-short address', async () => {
    const [reply] = await chat(['hi']);
    expect(reply[0]).toContain('address');
    expect(sessionStore.getSession(PHONE).state).toBe('COLLECT_ADDRESS');
  });
});

// ─── Date collection ──────────────────────────────────────────────────────────
describe('Date collection', () => {
  beforeEach(async () => {
    await chat(['hi', '2', 'Bob Jones', '456 Oak Ave, Dallas TX 75201']);
  });

  test('accepts a natural date string', async () => {
    const [reply] = await chat(['Friday April 4th at 10am']);
    expect(reply[0]).toContain('summary');
    expect(sessionStore.getSession(PHONE).state).toBe('CONFIRM');
  });

  test('accepts "ASAP"', async () => {
    const [reply] = await chat(['ASAP']);
    expect(reply[0]).toContain('ASAP');
    expect(sessionStore.getSession(PHONE).state).toBe('CONFIRM');
  });
});

// ─── Confirmation ─────────────────────────────────────────────────────────────
describe('Confirmation', () => {
  async function reachConfirmState() {
    await chat(['hi', '2', 'Alice Brown', '789 Pine Rd, Houston TX 77001', 'Saturday morning']);
  }

  test('shows booking summary before confirm', async () => {
    await reachConfirmState();
    const session = sessionStore.getSession(PHONE);
    expect(session.state).toBe('CONFIRM');
    // The last reply from date step should contain the summary
  });

  test('"yes" triggers job creation and completion message', async () => {
    await reachConfirmState();
    const [reply] = await chat(['yes']);
    expect(maidcentral.createJob).toHaveBeenCalledTimes(1);
    expect(reply[0]).toContain("all set");
    expect(sessionStore.getSession(PHONE)).toBeNull(); // session cleared
  });

  test('"confirm" also triggers job creation', async () => {
    await reachConfirmState();
    await handleInbound(PHONE, 'confirm');
    expect(maidcentral.createJob).toHaveBeenCalledTimes(1);
  });

  test('"no" resets to service selection', async () => {
    await reachConfirmState();
    const [reply] = await chat(['no']);
    expect(reply[0]).toContain('start over');
    expect(sessionStore.getSession(PHONE).state).toBe('SERVICE_SELECT');
  });

  test('unknown confirm reply re-shows summary', async () => {
    await reachConfirmState();
    const [reply] = await chat(['maybe']);
    expect(reply[0]).toContain('summary');
  });

  test('handles MaidCentral API error gracefully', async () => {
    maidcentral.createJob.mockRejectedValueOnce(new Error('API down'));
    await reachConfirmState();
    const [reply] = await chat(['yes']);
    expect(reply[0]).toContain('snag');
    expect(sessionStore.getSession(PHONE)).toBeNull();
  });
});

// ─── FAQ intercept mid-flow ───────────────────────────────────────────────────
describe('FAQ intercept mid-flow', () => {
  beforeEach(async () => {
    await chat(['hi', '3']); // greeting + Move-Out Clean
  });

  test('answers FAQ and re-prompts current step', async () => {
    const replies = await handleInbound(PHONE, 'how much does it cost?');
    expect(replies.length).toBe(2);
    expect(replies[0]).toContain('$120'); // FAQ answer
    expect(replies[1]).toContain("name");  // re-prompt for name
  });

  test('session state unchanged after FAQ', async () => {
    const before = sessionStore.getSession(PHONE).state;
    await handleInbound(PHONE, 'do you take credit card?');
    const after = sessionStore.getSession(PHONE).state;
    expect(before).toBe(after);
  });
});

// ─── Cancel intent ────────────────────────────────────────────────────────────
describe('Cancel intent', () => {
  test('"cancel" mid-flow ends session', async () => {
    await chat(['hi', '1', 'Tom']);
    const [reply] = await chat(['cancel']);
    expect(reply[0]).toContain('cancelled');
    expect(sessionStore.getSession(PHONE)).toBeNull();
  });

  test('"start over" resets session', async () => {
    await chat(['hi', '2']);
    const [reply] = await chat(['start over']);
    expect(reply[0]).toContain('cancelled');
  });
});

// ─── Full happy path ──────────────────────────────────────────────────────────
describe('Full booking happy path', () => {
  test('completes end-to-end booking', async () => {
    const allReplies = await chat([
      'Hello',                            // → greeting
      '2',                                // → Deep Clean
      'Maria Garcia',                     // → name
      '321 Elm St, San Antonio TX 78205', // → address
      'Next Tuesday at 9am',              // → date + confirm prompt
      'yes',                              // → job created
    ]);

    // Greeting
    expect(allReplies[0][0]).toContain('Welcome');
    // Service confirmed
    expect(allReplies[1][0]).toContain('Deep Clean');
    // Name acknowledged
    expect(allReplies[2][0]).toContain('Maria Garcia');
    // Date confirmed → show summary
    expect(allReplies[4][0]).toContain('summary');
    // Completion
    expect(allReplies[5][0]).toContain("all set");

    expect(maidcentral.createJob).toHaveBeenCalledWith(
      expect.objectContaining({
        service: expect.objectContaining({ key: 'deep_clean' }),
        name: 'Maria Garcia',
        address: '321 Elm St, San Antonio TX 78205',
        preferredDate: 'Next Tuesday at 9am',
      })
    );
  });
});
