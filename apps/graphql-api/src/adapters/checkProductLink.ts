import { type ProductLinkCheckOutcome, ProductLinkCheckStatus as Status } from '@darun/products-datasource';
import ipaddr from 'ipaddr.js';
import { lookup } from 'node:dns';
import type { ClientRequest, IncomingMessage } from 'node:http';
import { request, type RequestOptions } from 'node:https';
import { isIP, type TcpSocketConnectOpts } from 'node:net';
import { productLinkCheckRequestScope } from './productLinkCheckRequestScope';

const requestTimeoutMs = 10_000;
const maxHeaderSize = 16 * 1024;
const blockedSuffixes = ['localhost', 'local', 'internal', 'lan', 'home', 'corp', 'localdomain', 'onion', 'home.arpa'];

function parseTarget(raw: string): URL | null {
  const authority = /^https:\/\/([^/?#]+)/i.exec(raw)?.[1];
  if (!authority || authority.includes('@') || /[\s\\\p{Cc}]/u.test(raw)) return null;
  try {
    const url = new URL(raw);
    const host = url.hostname.replace(/\.$/, '');
    if (url.port || isIP(host) || !/^(?:[a-z\d-]+\.)+[a-z\d-]+$/.test(host)) return null;
    if (blockedSuffixes.some(suffix => host === suffix || host.endsWith(`.${suffix}`))) return null;
    return url;
  } catch {
    return null;
  }
}

function isPublicAddress(address: string, family: number): boolean {
  if (isIP(address) !== family || !ipaddr.isValid(address)) return false;
  const parsed = ipaddr.parse(address);
  if (parsed.range() !== 'unicast') return false;
  return parsed instanceof ipaddr.IPv4 || parsed.match(ipaddr.IPv6.parse('2000::'), 3);
}

function readResponse(url: URL, response: IncomingMessage): ProductLinkCheckOutcome {
  const httpStatus = response.statusCode ?? 0;
  if (httpStatus >= 200 && httpStatus < 300) return { status: Status.Success, httpStatus };
  if (httpStatus >= 300 && httpStatus < 400) {
    const result: ProductLinkCheckOutcome = { status: Status.Redirect, httpStatus };
    if (response.headers.location) {
      try {
        const destination = new URL(response.headers.location, url);
        if (destination.protocol === 'https:' || destination.protocol === 'http:') {
          result.redirectHost = destination.hostname.slice(0, 253);
        }
      } catch {
        // An invalid Location does not change the observed redirect status.
      }
    }
    return result;
  }
  if (httpStatus === 405 || httpStatus === 501) return { status: Status.HeadRejected, httpStatus };
  if (httpStatus >= 400 && httpStatus < 500) return { status: Status.ClientError, httpStatus };
  if (httpStatus >= 500 && httpStatus < 600) return { status: Status.ServerError, httpStatus };
  return { status: Status.NetworkError };
}

function requestFailure(error: NodeJS.ErrnoException): ProductLinkCheckOutcome {
  const code = error.code ?? '';
  if (code === 'HPE_HEADER_OVERFLOW') return { status: Status.HeadersTooLarge };
  if (/^(?:ERR_TLS_|ERR_SSL_|CERT_|DEPTH_|UNABLE_TO_|SELF_SIGNED_)/.test(code)) return { status: Status.TlsError };
  return { status: Status.NetworkError };
}

export async function checkProductLink(raw: string, deadline: number): Promise<ProductLinkCheckOutcome> {
  const url = parseTarget(raw);
  if (!url) return { status: Status.Unsupported };
  const remaining = Math.min(requestTimeoutMs, deadline - performance.now());
  if (remaining <= 0) return { status: Status.Timeout };
  const expires = performance.now() + remaining;
  return new Promise<ProductLinkCheckOutcome>(resolve => {
    let settled = false;
    let req: ClientRequest | undefined;

    const finish = (outcome: ProductLinkCheckOutcome) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      req?.destroy();
      resolve(performance.now() >= expires ? { status: Status.Timeout } : outcome);
    };
    const timer = setTimeout(() => finish({ status: Status.Timeout }), remaining);

    lookup(url.hostname, { all: true, verbatim: true }, (error, addresses) => {
      if (settled) return;
      if (performance.now() >= expires) return finish({ status: Status.Timeout });
      if (error) return finish({ status: Status.DnsError });
      const [primary] = addresses;
      if (!primary || addresses.some(entry => !isPublicAddress(entry.address, entry.family))) {
        return finish({ status: Status.DnsNotPublic });
      }

      const options: RequestOptions & Pick<TcpSocketConnectOpts, 'autoSelectFamily'> = {
        method: 'HEAD',
        agent: false,
        autoSelectFamily: false,
        maxHeaderSize,
        family: primary.family,
        servername: url.hostname.replace(/\.$/, ''),
        rejectUnauthorized: true,
        lookup: (_hostname, options, callback) => {
          if (options.all) callback(null, [primary]);
          else callback(null, primary.address, primary.family);
        },
      };
      try {
        req = productLinkCheckRequestScope.run(true, () =>
          request(url, options, response => {
            if (!settled) finish(readResponse(url, response));
            response.destroy();
          })
        );
        req.on('error', error => finish(requestFailure(error)));
        req.end();
      } catch {
        finish({ status: Status.NetworkError });
      }
    });
  });
}
