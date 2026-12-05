import { chmod, mkdir } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'

import { exportPrivateKeyPem, exportPublicKeyPem, generateSigningKeyPair } from '../src/keys'

const outDir = resolve(process.env.KEY_OUT_DIR ?? '.data')
const signingPath = resolve(outDir, 'signing-key.pem')
const publicPath = resolve(outDir, 'signing-public.pem')

const pair = await generateSigningKeyPair()

await mkdir(dirname(signingPath), { recursive: true })
await Bun.write(signingPath, await exportPrivateKeyPem(pair.privateKey))
await chmod(signingPath, 0o600)

await Bun.write(publicPath, await exportPublicKeyPem(pair.publicKey))
await chmod(publicPath, 0o644)

console.error(`wrote ${signingPath}`)
console.error(`wrote ${publicPath}`)
