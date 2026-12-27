const FLUSH_MS = 2_000

/** Reports an error nobody caught, then exits with status 1 as Bun does without a listener. */
export function reportCrashes(reporter: {
  capture(error: unknown, options: { fatal: boolean }): void
  flush(timeoutMs: number): Promise<unknown>
}): void {
  let exiting = false
  const onCrash = async (error: unknown) => {
    if (exiting) return
    exiting = true
    console.error(error)
    reporter.capture(error, { fatal: true })
    await reporter.flush(FLUSH_MS).catch(() => undefined)
    process.exit(1)
  }
  process.on('uncaughtException', onCrash)
  process.on('unhandledRejection', onCrash)
}
