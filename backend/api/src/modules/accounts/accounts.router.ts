import { Elysia } from 'elysia'

import type { ApiDeps } from '../../deps'
import { accountsController } from './accounts.controller'
import {
  accountCreatedResponseTypeBox,
  accountDeletedResponseTypeBox,
  credentialsBodyTypeBox,
  deleteAccountHeadersTypeBox,
  deletionRequestBodyTypeBox,
  deletionRequestResponseTypeBox,
  errorResponseTypeBox,
  googleIdTokenBodyTypeBox,
  guestAccountBodyTypeBox,
  passwordBodyTypeBox,
  signupHeadersTypeBox,
  upgradeAccountHeadersTypeBox,
} from './accounts.schema'

export function accountsRouter(deps: ApiDeps) {
  const accounts = accountsController(deps)
  return new Elysia({ normalize: false })
    .post('/v1/accounts', (context) => accounts.signup(context), {
      detail: {
        tags: ['Accounts'],
        operationId: 'signup',
        summary: 'Create account',
        description:
          'Registers a new account with email and password (or upgrades an authenticated guest session in-place), verifies App Check, and returns a session token.',
        security: [{ appCheck: [] }],
      },
      headers: signupHeadersTypeBox,
      body: credentialsBodyTypeBox,
      response: {
        201: accountCreatedResponseTypeBox,
        400: errorResponseTypeBox('Invalid email or password format', ['invalid_request']),
        401: errorResponseTypeBox('Firebase App Check verification failed', ['app_check_required']),
        409: errorResponseTypeBox('Email address is already registered', ['email_taken']),
        429: errorResponseTypeBox('Signup rate limit exceeded', ['rate_limited']),
      },
    })
    .post('/v1/accounts/guest', (context) => accounts.guest(context), {
      detail: {
        tags: ['Accounts'],
        operationId: 'createGuestAccount',
        summary: 'Create or resume device-linked guest account',
        description:
          'Provisions or resumes an anonymous Free Tier guest account bound to a hashed device identifier, verifies App Check Play Integrity for production Android clients, and returns a Bearer session token with the authoritative monthly quota snapshot.',
        security: [{ appCheck: [] }],
      },
      headers: signupHeadersTypeBox,
      body: guestAccountBodyTypeBox,
      response: {
        200: accountCreatedResponseTypeBox,
        201: accountCreatedResponseTypeBox,
        400: errorResponseTypeBox('Invalid or missing guest device identifier', [
          'invalid_request',
          'device_id_required',
        ]),
        401: errorResponseTypeBox('Firebase App Check verification failed', ['app_check_required']),
        429: errorResponseTypeBox('Guest signup rate limit exceeded', ['rate_limited']),
      },
    })
    .post('/v1/accounts/upgrade', (context) => accounts.upgrade(context), {
      detail: {
        tags: ['Accounts'],
        operationId: 'upgradeGuestAccount',
        summary: 'Upgrade guest account to registered email account',
        description:
          'Binds an email address and password to the currently authenticated guest account while preserving active session tokens and entitlements.',
        security: [{ bearerAuth: [], appCheck: [] }],
      },
      headers: upgradeAccountHeadersTypeBox,
      body: credentialsBodyTypeBox,
      response: {
        200: accountCreatedResponseTypeBox,
        400: errorResponseTypeBox('Invalid email or password format', ['invalid_request']),
        401: errorResponseTypeBox('Missing session or failed App Check', [
          'unauthorized',
          'app_check_required',
        ]),
        409: errorResponseTypeBox(
          'Email address is already registered or account is already upgraded',
          ['email_taken', 'already_registered'],
        ),
        429: errorResponseTypeBox('Upgrade rate limit exceeded', ['rate_limited']),
      },
    })
    .post('/v1/accounts/upgrade/google', (context) => accounts.upgradeGoogle(context), {
      detail: {
        tags: ['Accounts'],
        operationId: 'upgradeGuestAccountWithGoogle',
        summary: 'Upgrade guest account using Google Sign-In',
        description:
          'Verifies a Google ID token and binds the verified Google account to the currently authenticated guest account while preserving active session tokens and entitlements.',
        security: [{ bearerAuth: [], appCheck: [] }],
      },
      headers: upgradeAccountHeadersTypeBox,
      body: googleIdTokenBodyTypeBox,
      response: {
        200: accountCreatedResponseTypeBox,
        400: errorResponseTypeBox('Invalid Google ID token payload', ['invalid_request']),
        401: errorResponseTypeBox('Missing session, invalid Google token, or failed App Check', [
          'unauthorized',
          'invalid_credentials',
          'app_check_required',
        ]),
        409: errorResponseTypeBox(
          'Google account is already registered or account is already upgraded',
          ['email_taken', 'already_registered'],
        ),
        429: errorResponseTypeBox('Upgrade rate limit exceeded', ['rate_limited']),
        503: errorResponseTypeBox('Google Sign-In is not configured on this server', [
          'google_auth_unavailable',
        ]),
      },
    })
    .delete('/v1/account', (context) => accounts.remove(context), {
      detail: {
        tags: ['Accounts'],
        operationId: 'deleteAccount',
        summary: 'Delete current account',
        description:
          'Verifies the current password (for registered accounts) and permanently deletes the authenticated account and all active sessions.',
        security: [{ bearerAuth: [], appCheck: [] }],
      },
      headers: deleteAccountHeadersTypeBox,
      body: passwordBodyTypeBox,
      response: {
        200: accountDeletedResponseTypeBox,
        400: errorResponseTypeBox('Invalid password payload', ['invalid_request']),
        401: errorResponseTypeBox('Missing session, failed App Check, or wrong password', [
          'unauthorized',
          'app_check_required',
          'invalid_credentials',
        ]),
      },
    })
    .post('/v1/accounts/deletion-request', (context) => accounts.deletionRequest(context), {
      detail: {
        tags: ['Accounts'],
        operationId: 'requestAccountDeletion',
        summary: 'Request web account deletion (instant with password or 72h ticket)',
        description:
          'Google Play User Data Policy web account deletion endpoint. Immediately erases the account and revokes all sessions when valid credentials are provided, or logs a verifiable deletion ticket when submitted by email only.',
      },
      body: deletionRequestBodyTypeBox,
      response: {
        200: deletionRequestResponseTypeBox,
        202: deletionRequestResponseTypeBox,
        400: errorResponseTypeBox('Invalid email or deletion request payload', ['invalid_request']),
        401: errorResponseTypeBox('Invalid password for immediate deletion', [
          'invalid_credentials',
        ]),
        429: errorResponseTypeBox('Deletion request rate limit exceeded', ['rate_limited']),
      },
    })
}
