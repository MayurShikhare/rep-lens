import {clerkMiddleware, getAuth} from '@clerk/express';
import type {RequestHandler, Response} from 'express';

export interface Identity {userId: string; isAdmin: boolean}
export interface AuthenticationConfig {
  secretKey: string;
  publishableKey: string;
  authorizedParties: string[];
  adminUserIds?: string[];
}

export function validateAuthenticationConfig(config: AuthenticationConfig): void {
  if (!config.secretKey?.trim() || !config.publishableKey?.trim()) {
    throw new Error('Clerk secret and publishable keys are required.');
  }
  if (!config.authorizedParties.length) throw new Error('At least one Clerk authorized frontend origin is required.');
  for (const origin of config.authorizedParties) {
    const url = new URL(origin);
    if (origin.includes('*') || url.origin !== origin || !['https:', 'http:'].includes(url.protocol) ||
        (url.protocol === 'http:' && !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname))) {
      throw new Error('Clerk authorized parties must be exact HTTPS origins (HTTP is allowed only for localhost).');
    }
  }
}

export function createAuthentication(config: AuthenticationConfig): RequestHandler[] {
  validateAuthenticationConfig(config);
  const admins = new Set(config.adminUserIds ?? []);
  const requireBearer: RequestHandler = (req, res, next) => {
    // Cookie-only auth is intentionally excluded on this cross-origin API.
    if (!/^Bearer \S+$/i.test(req.headers.authorization ?? '')) {
      res.status(401).json({error: 'Sign in to continue.'}); return;
    }
    next();
  };
  const requireSession: RequestHandler = (req, res, next) => {
    const auth = getAuth(req, {acceptsToken: 'session_token', treatPendingAsSignedOut: true});
    if (!auth.isAuthenticated || !auth.userId) {
      res.status(401).json({error: 'Your session has expired. Sign in again.'}); return;
    }
    res.locals.identity = {userId: auth.userId, isAdmin: admins.has(auth.userId)} satisfies Identity;
    next();
  };
  return [requireBearer, clerkMiddleware({secretKey: config.secretKey,
    publishableKey: config.publishableKey, authorizedParties: [...config.authorizedParties]}), requireSession];
}

export function getIdentity(res: Response): Identity {
  const identity = res.locals.identity as Identity | undefined;
  if (!identity?.userId) throw new Error('Authentication middleware must run before this route.');
  return identity;
}

/** An administrator can manage access, but cannot implicitly read another user's videos. */
export function canAccessOwnedResource(identity: Identity, ownerUserId: string | null | undefined): boolean {
  return !!ownerUserId && !!identity.userId && identity.userId === ownerUserId;
}

export const requireAdmin: RequestHandler = (_req, res, next) => {
  if (!getIdentity(res).isAdmin) {res.status(403).json({error: 'Administrator access required.'}); return;}
  next();
};

/** Explicit local development only; never select this because Clerk configuration is missing. */
export function createLocalAuthentication(config: {nodeEnv?: string; host: string}): RequestHandler[] {
  if (config.nodeEnv !== 'development' || !['127.0.0.1', '::1'].includes(config.host)) {
    throw new Error('Local authentication requires development mode and a loopback bind address.');
  }
  return [(req, res, next) => {
    if (!['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress ?? '')) {
      res.status(403).json({error: 'Local development access only.'}); return;
    }
    res.locals.identity = {userId: 'local-development', isAdmin: false} satisfies Identity;
    next();
  }];
}
