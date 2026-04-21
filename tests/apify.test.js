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
});
