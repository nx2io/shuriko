# @vpn/token

Partially blind RSA for connection tokens, variant `RSAPBSSA-SHA384-PSS-Randomized` (`@cloudflare/blindrsa-ts` 0.4.6). The API signs metadata. The node checks the signature. Neither side stores the token secret.

Metadata is canonical JSON with sorted keys and no whitespace, for example `{"exp":1730000000,"kid":"1","tier":"free","v":1}`. `exp` is a unix second. `kid` matches `[A-Za-z0-9._-]{1,32}`.

## Use it

Workspace packages import `@vpn/token`. A one-off script must run from this directory, or import the files by relative path. `bun -e` from the repository root cannot resolve this package.

```ts
import {
  encodeInfo,
  exportPublicKeyPem,
  finalizeToken,
  prepareAndBlind,
  signBlinded,
  verifyToken,
} from '@vpn/token'
```

`prepareAndBlind` takes the public key, a 32-byte client secret, and the metadata bytes. Send `blindedMsg` to `POST /v1/tokens/sign`. `finalizeToken` unblinds the returned signature. The node receives the prepared message, the unblinded signature, and the same metadata.

Signing keys are RSA-2048 whose factors are 1024-bit safe primes, with public exponent 65537. WebCrypto `generateKey` is not safe for this. Some metadata then fails inside `blindSign` with `inverseMod: The given number is not invertible`. `generateSigningKeyPair` uses `node:crypto` `generatePrimeSync` because Bun has no safe-prime generator.

## Generate a key

```sh
cd packages/token && bun scripts/generate-signing-key.ts --out /secure/path/signing-key.pem
```

`--out` is required. The script writes the private key with mode `0600` and refuses to write inside the git repository unless the target path is untracked and gitignored. It never overwrites `testdata/signing-key.pem` unless `--update-test-fixture` is explicitly passed.

`testdata/signing-key.pem` is the committed test fixture. Do not deploy it — production boot computes the public modulus SHA-256 fingerprint and refuses to start if it matches the fixture. For a real API, set `TOKEN_SIGNING_KEY_PEM` on the API only. Nodes get `TOKEN_PUBLIC_KEY_PEM`.

The search takes about a minute. The script signs one free and one paid sample before it writes the file.

`testdata/README.md` says the same thing about the fixture. For token replay/single-use semantics (per-node in-memory tombstones and cross-node double-spend options), see `backend/node-agent/README.md`.

## Tests

From the repository root:

```sh
bun test packages/token
```

`src/vector.test.ts` rewrites `clients/core/src/test/resources/vector.json`. Run it before the Kotlin tests.
