import type { AppCheck } from 'firebase-admin/app-check'

export type AppCheckVerifyOptions = {
  /**
   * When true, missing or invalid App Check tokens are always rejected regardless of default
   * enforce setting.
   */
  strict?: boolean
}

export interface AppCheckVerifier {
  verify(token: string | null, options?: AppCheckVerifyOptions): Promise<boolean>
}

export class AllowAppCheck implements AppCheckVerifier {
  async verify(): Promise<boolean> {
    return true
  }
}

export class DenyAppCheck implements AppCheckVerifier {
  async verify(): Promise<boolean> {
    return false
  }
}

/**
 * Verifies a client App Check token through the firebase-admin App Check API, which fetches and
 * caches the JWKS itself. The decoded `appId` is `1:{projectNumber}:...`, so a token from another
 * project is rejected. When `enforce` is false (default), requests without a token (such as
 * Desktop, iOS, or non-Play-Store Android builds) are permitted unless `options.strict` is true.
 */
export class AdminAppCheck implements AppCheckVerifier {
  constructor(
    private readonly appCheck: AppCheck,
    private readonly projectNumber: string,
    private readonly enforce: boolean = false,
  ) {}

  async verify(token: string | null, options?: AppCheckVerifyOptions): Promise<boolean> {
    const enforce = options?.strict ? true : this.enforce
    if (!token) {
      return !enforce
    }
    try {
      const decoded = await this.appCheck.verifyToken(token)
      return decoded.appId?.split(':')[1] === this.projectNumber
    } catch {
      return !enforce
    }
  }
}
