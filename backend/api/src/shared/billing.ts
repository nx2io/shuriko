/** A store could not be reached. The purchase proof itself was not rejected. */
export class BillingUnavailable extends Error {
  constructor() {
    super('billing_unavailable')
    this.name = 'BillingUnavailable'
  }
}
