import { Elysia } from 'elysia'

import type { ApiDeps } from '../../deps'
import { sessionsController } from './sessions.controller'
import {
  credentialsBodyTypeBox,
  desktopGoogleCompleteBodyTypeBox,
  desktopGoogleCompleteResponseTypeBox,
  desktopGoogleHeadersTypeBox,
  desktopGoogleStartBodyTypeBox,
  desktopGoogleStartResponseTypeBox,
  errorResponseTypeBox,
  googleIdTokenBodyTypeBox,
  googleLoginHeadersTypeBox,
  loginHeadersTypeBox,
  logoutBodyTypeBox,
  logoutHeadersTypeBox,
  sessionLoginResponseTypeBox,
  sessionLogoutResponseTypeBox,
} from './sessions.schema'

export function sessionsRouter(deps: ApiDeps) {
  const sessions = sessionsController(deps)
  return new Elysia({ normalize: false })
    .post('/v1/sessions', (context) => sessions.login(context), {
      detail: {
        tags: ['Sessions'],
        operationId: 'login',
        summary: 'Create session (login)',
        description:
          'Authenticates an account using email and password and issues a Bearer session token.',
      },
      headers: loginHeadersTypeBox,
      body: credentialsBodyTypeBox,
      response: {
        200: sessionLoginResponseTypeBox,
        400: errorResponseTypeBox('Invalid email or password format', ['invalid_request']),
        401: errorResponseTypeBox('Email or password did not match an account', [
          'invalid_credentials',
        ]),
        429: errorResponseTypeBox('Login rate limit exceeded for IP or email', ['rate_limited']),
      },
    })
    .post('/v1/sessions/google', (context) => sessions.loginWithGoogle(context), {
      detail: {
        tags: ['Sessions'],
        operationId: 'loginWithGoogle',
        summary: 'Create session with Google Sign-In',
        description:
          'Verifies a Google OIDC ID token, auto-links any existing account matching the verified email or creates a new Google account, and issues a Bearer session token.',
        security: [{ appCheck: [] }],
      },
      headers: googleLoginHeadersTypeBox,
      body: googleIdTokenBodyTypeBox,
      response: {
        200: sessionLoginResponseTypeBox,
        201: sessionLoginResponseTypeBox,
        400: errorResponseTypeBox('Invalid Google ID token payload', ['invalid_request']),
        401: errorResponseTypeBox('Google ID token or App Check verification failed', [
          'invalid_credentials',
          'app_check_required',
        ]),
        429: errorResponseTypeBox('Google sign-in rate limit exceeded', ['rate_limited']),
        503: errorResponseTypeBox('Google Sign-In is not configured on this server', [
          'google_auth_unavailable',
        ]),
      },
    })
    .delete('/v1/sessions', (context) => sessions.logout(context), {
      detail: {
        tags: ['Sessions'],
        operationId: 'logout',
        summary: 'Revoke current session',
        description:
          'Optionally persists final unacknowledged free-tier transfer bytes and revokes the Bearer session token presented in Authorization.',
        security: [{ bearerAuth: [] }],
      },
      headers: logoutHeadersTypeBox,
      body: logoutBodyTypeBox,
      response: {
        200: sessionLogoutResponseTypeBox,
        400: errorResponseTypeBox('Invalid logout payload', ['invalid_request']),
        401: errorResponseTypeBox('Missing or invalid Bearer session token', ['unauthorized']),
      },
    })
    .post('/v1/sessions/google/desktop/start', (context) => sessions.startDesktopGoogle(context), {
      detail: {
        tags: ['Sessions'],
        operationId: 'startDesktopGoogleOAuth',
        summary: 'Start desktop browser Google OAuth session',
        description:
          'Creates a short-lived single-use OAuth state and OIDC nonce bound to a desktop loopback port and PKCE challenge, returning the Google authorization URL to open in the system browser.',
        security: [{ appCheck: [] }],
      },
      headers: desktopGoogleHeadersTypeBox,
      body: desktopGoogleStartBodyTypeBox,
      response: {
        200: desktopGoogleStartResponseTypeBox,
        400: errorResponseTypeBox('Invalid desktop OAuth start payload', ['invalid_request']),
        401: errorResponseTypeBox('Missing session or App Check failed', [
          'unauthorized',
          'app_check_required',
        ]),
        409: errorResponseTypeBox('Account is already registered', ['already_registered']),
        429: errorResponseTypeBox('Desktop Google OAuth rate limit exceeded', ['rate_limited']),
        503: errorResponseTypeBox('Google Sign-In is not configured on this server', [
          'google_auth_unavailable',
        ]),
      },
    })
    .get(
      '/v1/sessions/google/desktop/callback',
      (context) => sessions.desktopGoogleCallback(context),
      {
        detail: {
          tags: ['Sessions'],
          operationId: 'desktopGoogleOAuthCallback',
          summary: 'Handle Google OAuth browser callback for desktop',
          description:
            'Exchanges the Google authorization code on the server, verifies the OIDC ID token and nonce, and redirects the browser to the desktop loopback callback with a short-lived PKCE-bound handoff code.',
        },
      },
    )
    .post(
      '/v1/sessions/google/desktop/complete',
      (context) => sessions.completeDesktopGoogle(context),
      {
        detail: {
          tags: ['Sessions'],
          operationId: 'completeDesktopGoogleOAuth',
          summary: 'Complete desktop browser Google OAuth flow',
          description:
            'Redeems a single-use handoff code with its PKCE verifier to complete Google sign-in, guest account upgrade, or Google-verified account deletion.',
          security: [{ appCheck: [] }],
        },
        headers: desktopGoogleHeadersTypeBox,
        body: desktopGoogleCompleteBodyTypeBox,
        response: {
          200: desktopGoogleCompleteResponseTypeBox,
          201: sessionLoginResponseTypeBox,
          400: errorResponseTypeBox('Invalid desktop OAuth completion payload', [
            'invalid_request',
          ]),
          401: errorResponseTypeBox(
            'Invalid handoff code, PKCE verifier, session, or account mismatch',
            ['invalid_credentials', 'unauthorized', 'app_check_required'],
          ),
          409: errorResponseTypeBox('Google account already linked or account already registered', [
            'email_taken',
            'already_registered',
          ]),
          429: errorResponseTypeBox('Desktop Google OAuth rate limit exceeded', ['rate_limited']),
        },
      },
    )
}
