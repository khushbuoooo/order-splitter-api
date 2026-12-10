import { createHash } from 'node:crypto';
import type { PartnerCredential } from '../../config';

const digest = (apiKey: string): string => createHash('sha256').update(apiKey).digest('hex');

/** Resolves an API key to the partner it belongs to; keys are held only as SHA-256 digests. */
export class ApiKeyAuthenticator {
  private readonly partnersByKeyDigest: ReadonlyMap<string, string>;

  constructor(credentials: ReadonlyArray<PartnerCredential>) {
    this.partnersByKeyDigest = new Map(credentials.map(({ apiKey, partnerId }) => [digest(apiKey), partnerId]));
  }

  /** The partner owning the key, or undefined when the key is unknown. */
  identify(apiKey: string): string | undefined {
    return this.partnersByKeyDigest.get(digest(apiKey));
  }
}
