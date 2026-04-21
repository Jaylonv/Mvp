'use strict';

jest.mock('axios');

describe('Apify client', () => {
  let apify;
  let axios;
  const mockInstance = { get: jest.fn(), post: jest.fn() };

  beforeEach(() => {
    jest.resetModules();
    mockInstance.get.mockReset();
    mockInstance.post.mockReset();
    axios = require('axios');
    axios.create = jest.fn(() => mockInstance);
    process.env.APIFY_API_TOKEN = 'test-token';
    delete process.env.APIFY_BASE_URL;
    delete process.env.APIFY_ACTOR_ID;
    apify = require('../src/apify');
  });

  test('getClient throws when token is missing', () => {
    delete process.env.APIFY_API_TOKEN;
    expect(() => apify.getClient()).toThrow(/APIFY_API_TOKEN/);
  });

  test('getClient builds axios with bearer auth and default base URL', () => {
    apify.getClient();
    expect(axios.create).toHaveBeenCalledWith(
      expect.objectContaining({
        baseURL: 'https://api.apify.com/v2',
        headers: expect.objectContaining({ Authorization: 'Bearer test-token' }),
      })
    );
  });

  test('getCurrentUser unwraps data.data', async () => {
    mockInstance.get.mockResolvedValue({ data: { data: { id: 'u1', username: 'me' } } });
    const user = await apify.getCurrentUser();
    expect(mockInstance.get).toHaveBeenCalledWith('/users/me');
    expect(user).toEqual({ id: 'u1', username: 'me' });
  });

  test('startActorRun posts to the actor runs endpoint', async () => {
    mockInstance.post.mockResolvedValue({ data: { data: { id: 'run1', status: 'RUNNING' } } });
    const run = await apify.startActorRun('apify~hello-world', { foo: 'bar' });
    expect(mockInstance.post).toHaveBeenCalledWith(
      '/acts/apify~hello-world/runs',
      { foo: 'bar' },
      { params: {} }
    );
    expect(run.id).toBe('run1');
  });

  test('startActorRun requires an actor id', async () => {
    await expect(apify.startActorRun()).rejects.toThrow(/actorId/);
  });

  test('getDatasetItems passes default params', async () => {
    mockInstance.get.mockResolvedValue({ data: [{ a: 1 }] });
    const items = await apify.getDatasetItems('ds1', { limit: 10 });
    expect(mockInstance.get).toHaveBeenCalledWith('/datasets/ds1/items', {
      params: { format: 'json', clean: true, limit: 10 },
    });
    expect(items).toEqual([{ a: 1 }]);
  });

  describe('scrapeBusinessLeads', () => {
    test('requires searchTerms and location', async () => {
      await expect(apify.scrapeBusinessLeads({ location: 'Houston, TX' }))
        .rejects.toThrow(/searchTerms/);
      await expect(apify.scrapeBusinessLeads({ searchTerms: ['gym'] }))
        .rejects.toThrow(/location/);
    });

    test('calls google places actor with mapped input and normalizes items', async () => {
      mockInstance.post.mockResolvedValue({
        data: [
          {
            title: 'Acme Gym',
            phone: '+1 555 111 2222',
            address: '1 Main St, Houston, TX',
            website: 'https://acme.example',
            categoryName: 'Gym',
            totalScore: 4.5,
            reviewsCount: 120,
            url: 'https://maps.google.com/?cid=1',
            placeId: 'pid-1',
          },
          { title: 'NoPhone Co', phone: null, address: '2 Main St' },
        ],
      });

      const leads = await apify.scrapeBusinessLeads({
        searchTerms: ['gym', 'daycare'],
        location: 'Houston, TX',
        maxPerTerm: 25,
      });

      expect(mockInstance.post).toHaveBeenCalledWith(
        '/acts/compass~crawler-google-places/run-sync',
        expect.objectContaining({
          searchStringsArray: ['gym', 'daycare'],
          locationQuery: 'Houston, TX',
          maxCrawledPlacesPerSearch: 25,
          skipClosedPlaces: true,
        }),
        { params: { waitForFinish: 300 } }
      );

      expect(leads).toHaveLength(1);
      expect(leads[0]).toMatchObject({
        name: 'Acme Gym',
        phone: '+1 555 111 2222',
        category: 'Gym',
        rating: 4.5,
        reviews: 120,
      });
    });

    test('respects APIFY_LEADS_ACTOR_ID override', async () => {
      process.env.APIFY_LEADS_ACTOR_ID = 'custom~leads-actor';
      jest.resetModules();
      axios = require('axios');
      axios.create = jest.fn(() => mockInstance);
      const freshApify = require('../src/apify');

      mockInstance.post.mockResolvedValue({ data: [] });
      await freshApify.scrapeBusinessLeads({
        searchTerms: ['gym'],
        location: 'Houston, TX',
      });
      expect(mockInstance.post).toHaveBeenCalledWith(
        '/acts/custom~leads-actor/run-sync',
        expect.any(Object),
        expect.any(Object)
      );
    });
  });
});

describe('scrape-leads CLI helpers', () => {
  const { parseArgs, toCsv, dedupeByPhone, DEFAULT_TERMS } =
    require('../scripts/scrape-leads');

  test('parseArgs handles flags with values and boolean flags', () => {
    const args = parseArgs(['node', 'script', '--location', 'Houston, TX', '--max', '30', '--verbose']);
    expect(args).toEqual({ location: 'Houston, TX', max: '30', verbose: true });
  });

  test('toCsv escapes commas and quotes', () => {
    const csv = toCsv([{ name: 'A, Inc', note: 'say "hi"' }]);
    expect(csv).toBe('name,note\n"A, Inc","say ""hi"""');
  });

  test('dedupeByPhone drops duplicates and phone-less rows', () => {
    const out = dedupeByPhone([
      { name: 'A', phone: '+1 (555) 111-2222' },
      { name: 'A dup', phone: '555-111-2222' },
      { name: 'B', phone: '+1 555 333 4444' },
      { name: 'NoPhone', phone: null },
    ]);
    expect(out.map((l) => l.name)).toEqual(['A', 'B']);
  });

  test('DEFAULT_TERMS covers the target categories', () => {
    expect(DEFAULT_TERMS).toEqual(expect.arrayContaining([
      expect.stringMatching(/property management/i),
      expect.stringMatching(/gym/i),
      expect.stringMatching(/daycare/i),
      expect.stringMatching(/studio/i),
      expect.stringMatching(/real estate/i),
      expect.stringMatching(/medical/i),
      expect.stringMatching(/office/i),
    ]));
  });
});
