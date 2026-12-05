import type { ArgonParams } from '../config'

export function hashPassword(password: string, params: ArgonParams): Promise<string> {
  return Bun.password.hash(password, {
    algorithm: 'argon2id',
    memoryCost: params.memoryCost,
    timeCost: params.timeCost,
  })
}

export function verifyPassword(password: string, passwordHash: string): Promise<boolean> {
  return Bun.password.verify(password, passwordHash)
}
