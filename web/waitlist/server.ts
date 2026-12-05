export {
  createWaitlistServer,
  DELETION_REQUESTS_COLLECTION,
  renderLegalPageHtml,
  renderWaitlistHtml,
  resolveLegalOperatorConfig,
} from './server.mjs'
import { createWaitlistServer } from './server.mjs'

const port = Number(process.env.PORT || 4000)

if (import.meta.main) {
  const server = createWaitlistServer({
    port,
    hostname: '0.0.0.0',
  })
  console.log(
    `[Shuriko Waitlist] Serving Bun JSX Waitlist & Store Compliance Portal at http://127.0.0.1:${server.port}`,
  )
}
