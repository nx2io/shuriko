# Test signing key

`signing-key.pem` is a 2048-bit RSA key with safe-prime factors. Tests and the Kotlin vector use it so blind signing is deterministic and does not depend on WebCrypto's prime generator.

It is a public test fixture. Anyone with the repository can sign tokens with it. Production boot refuses to start unless `TOKEN_SIGNING_KEY_PEM` is set to a different key. Generate that key with:

```sh
cd packages/token && bun scripts/generate-signing-key.ts --out /secure/path/signing-key.pem
```

To intentionally regenerate this test fixture, pass `--out testdata/signing-key.pem --update-test-fixture`.

A production ceremony should keep the same safe-prime property. A modulus that is not a product of safe primes cannot sign some token metadata.
