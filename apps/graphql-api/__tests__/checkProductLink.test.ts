import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EventEmitter } from 'node:events';
import { checkProductLink } from '../src/adapters/checkProductLink';
import { productLinkCheckRequestScope } from '../src/adapters/productLinkCheckRequestScope';

const { lookup, request } = vi.hoisted(() => ({ lookup: vi.fn(), request: vi.fn() }));
vi.mock('node:dns', () => ({ lookup }));
vi.mock('node:https', () => ({ request }));

const url = 'https://store.example/catalog?source=fixture';
const publicAddress = { address: '93.184.216.34', family: 4 };
const probe = () => checkProductLink(url, performance.now() + 10_000);

describe('saved product link HTTP observation', () => {
  const end = vi.fn();
  const destroy = vi.fn();
  let stream: EventEmitter;

  beforeEach(() => {
    vi.resetAllMocks();
    stream = new EventEmitter();
    lookup.mockImplementation((_hostname, _options, callback) => callback(null, [publicAddress]));
    request.mockImplementation(() => Object.assign(stream, { end, destroy }));
  });
  afterEach(() => vi.useRealTimers());

  it.each([
    'http://store.example/path',
    'https://store.example:444',
    'https://user@store.example',
    'https://@store.example',
    'https://127.0.0.1',
    'https://[::1]',
    'https://printer.local.',
  ])('rejects unsupported target %s before DNS', async input => {
    expect(await checkProductLink(input, performance.now() + 10_000)).toEqual({ status: 'Unsupported' });
    expect(lookup).not.toHaveBeenCalled();
    expect(request).not.toHaveBeenCalled();
  });

  it.each([
    { address: '10.0.0.1', family: 4 },
    { address: '::ffff:127.0.0.1', family: 6 },
    { address: 'fc00::1', family: 6 },
    { address: '2001:db8::1', family: 6 },
  ])('rejects a mixed DNS answer containing $address', async blocked => {
    lookup.mockImplementation((_hostname, _options, callback) => callback(null, [publicAddress, blocked]));
    expect(await probe()).toEqual({ status: 'DnsNotPublic' });
    expect(request).not.toHaveBeenCalled();
  });

  it.each([
    [204, 'Success'],
    [302, 'Redirect'],
    [404, 'ClientError'],
    [405, 'HeadRejected'],
    [501, 'HeadRejected'],
    [503, 'ServerError'],
  ])('classifies %i from one pinned, credential-free HEAD', async (httpStatus, status) => {
    const result = probe();
    expect(lookup).toHaveBeenCalledOnce();
    expect(lookup).toHaveBeenCalledWith('store.example', { all: true, verbatim: true }, expect.any(Function));
    expect(request).toHaveBeenCalledOnce();
    const [[target, options, onResponse]] = request.mock.calls;
    expect(target.href).toBe(url);
    expect(options).toMatchObject({
      method: 'HEAD',
      agent: false,
      rejectUnauthorized: true,
      servername: 'store.example',
      maxHeaderSize: 16384,
    });
    expect(options.headers).toBeUndefined();
    const pinned = vi.fn();
    options.lookup('store.example', { all: true }, pinned);
    expect(pinned).toHaveBeenCalledWith(null, [publicAddress]);
    const pinnedSingle = vi.fn();
    expect(options).toMatchObject({ autoSelectFamily: false, family: 4 });
    options.lookup('store.example', { family: 4 }, pinnedSingle);
    expect(pinnedSingle).toHaveBeenCalledWith(null, publicAddress.address, 4);
    const response = {
      statusCode: httpStatus,
      headers: { location: 'https://next.example/path?private=fixture' },
      destroy: vi.fn(),
    };
    onResponse(response);
    expect(await result).toEqual(
      httpStatus === 302 ? { status, httpStatus, redirectHost: 'next.example' } : { status, httpStatus }
    );
    expect(response.destroy).toHaveBeenCalledOnce();
    expect(destroy).toHaveBeenCalledOnce();
    expect(request).toHaveBeenCalledOnce();
  });

  it.each([
    ['HPE_HEADER_OVERFLOW', 'HeadersTooLarge'],
    ['CERT_HAS_EXPIRED', 'TlsError'],
    ['ECONNRESET', 'NetworkError'],
  ])('classifies %s and closes the connection', async (code, status) => {
    request.mockImplementation(() => {
      expect(productLinkCheckRequestScope.getStore()).toBe(true);
      return Object.assign(stream, { end, destroy });
    });
    const result = probe();
    stream.emit('error', Object.assign(new Error(), { code }));
    expect(await result).toEqual({ status });
    expect(destroy).toHaveBeenCalledOnce();
    expect(productLinkCheckRequestScope.getStore()).toBeUndefined();
  });

  it('does not connect after DNS times out and destroys a stalled request at the same total deadline', async () => {
    vi.useFakeTimers();
    lookup.mockImplementation(() => undefined);
    const slowDns = probe();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(await slowDns).toEqual({ status: 'Timeout' });
    lookup.mock.calls[0]?.[2](null, [publicAddress]);
    expect(request).not.toHaveBeenCalled();

    const slowHeaders = probe();
    await vi.advanceTimersByTimeAsync(9_000);
    lookup.mock.calls[1]?.[2](null, [publicAddress]);
    expect(request).toHaveBeenCalledOnce();
    await vi.advanceTimersByTimeAsync(1_000);
    expect(await slowHeaders).toEqual({ status: 'Timeout' });
    expect(destroy).toHaveBeenCalledOnce();
  });
});
