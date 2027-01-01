import { createDomainError } from '@darun/utils-error';
import { createHmac, timingSafeEqual } from 'node:crypto';

const CURSOR_DELIMITER = '__CURSOR_DELIMITER__';
const KEY_DELIMITER = '__KEY_DELIMITER__';
const SIGNATURE_DELIMITER = '__SIGNATURE_DELIMITER__';

/** Callers that reject with their own code recognize this error by its message. */
export const invalidCursorError = () => createDomainError('pagination/invalid-cursor', 'pagination/invalid-cursor');

const getSecret = (): string => {
  const secret = process.env.CURSOR_SIGNATURE_SECRET;
  if (!secret) {
    throw new Error('CURSOR_SIGNATURE_SECRET environment variable is not set');
  }
  return secret;
};

const sign = (cursor: string): string => createHmac('sha256', getSecret()).update(cursor).digest('hex');

const verifySignature = (cursor: string, signature: string): void => {
  const expectedSignature = Buffer.from(sign(cursor));
  const actualSignature = Buffer.from(signature);

  if (expectedSignature.length !== actualSignature.length || !timingSafeEqual(expectedSignature, actualSignature)) {
    throw invalidCursorError();
  }
};

export class Cursor {
  static encode<Node>(item: Node, cursorKeys: (keyof Node)[]): string {
    const cursor = cursorKeys
      .map(cursorKey => {
        if (item[cursorKey] instanceof Date) {
          const isoString = (item[cursorKey] as Date).toISOString();
          return `${cursorKey.toString()}${KEY_DELIMITER}${isoString}`;
        }

        return `${cursorKey.toString()}${KEY_DELIMITER}${String(item[cursorKey])}`;
      })
      .join(CURSOR_DELIMITER);

    return Buffer.from(`${cursor}${SIGNATURE_DELIMITER}${sign(cursor)}`).toString('base64');
  }

  static decode<Keys extends readonly string[]>(
    cursor: string,
    keys: Keys,
    { allowLegacy = process.env.ALLOW_LEGACY_CURSOR === 'true' }: { allowLegacy?: boolean } = {}
  ): { [K in Keys[number]]: string } {
    const decoded = Buffer.from(cursor, 'base64').toString('utf8');
    const delimiterIndex = decoded.lastIndexOf(SIGNATURE_DELIMITER);

    let payload: string;

    if (delimiterIndex === -1) {
      // Unsigned legacy cursors are rejected by default. They bypass signature
      // verification, so only accept them when explicitly opted in.
      if (!allowLegacy) {
        throw invalidCursorError();
      }
      payload = decoded;
    } else {
      payload = decoded.slice(0, delimiterIndex);
      const signature = decoded.slice(delimiterIndex + SIGNATURE_DELIMITER.length);
      verifySignature(payload, signature);
    }

    const parsedCursor = payload.split(CURSOR_DELIMITER).reduce((acc, key) => {
      const [cursorKey, value] = key.split(KEY_DELIMITER);
      return { ...acc, [cursorKey]: value };
    }, {});

    return keys.reduce(
      (acc, key) => ({
        ...acc,
        [key]: parsedCursor[key as keyof typeof parsedCursor],
      }),
      {}
    ) as {
      [K in Keys[number]]: string;
    };
  }
}
