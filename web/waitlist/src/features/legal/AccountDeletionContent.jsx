import ShurikoIcon from '../../components/ShurikoIcon.jsx'
import { useWaitlistContext } from '../../context/WaitlistContext.jsx'

export const DELETION_TOC_ITEMS = [
  { id: 'in-app-deletion', number: '01', label: 'Method 1: Instant In-App Deletion' },
  { id: 'web-deletion-request', number: '02', label: 'Method 2: Web Deletion Request Form' },
  { id: 'data-erasure-schedule', number: '03', label: 'What Is Deleted vs. Retained' },
  { id: 'subscription-warning', number: '04', label: 'Active Google Play Subscriptions' },
]

export function AccountDeletionContent() {
  const { operatorName, contactEmail, appName, packageName } = useWaitlistContext()

  return (
    <div className="legal-doc-stack">
      <div className="legal-callout-box emerald">
        <div className="legal-callout-title">
          <ShurikoIcon name="shield-check" size={15} />
          <span>Google Play User Data Policy — Official Account Deletion Resource</span>
        </div>
        <p className="legal-callout-text">
          This page provides the official web-based account and data deletion mechanism for{' '}
          <strong>{appName}</strong> (Android package <code>{packageName}</code>, operated by{' '}
          <strong>{operatorName}</strong>). You can erase your account immediately from inside the
          Android app or submit a web deletion request below without reinstalling the application.
        </p>
      </div>

      <section id="in-app-deletion" className="legal-clause-card">
        <div className="legal-clause-header">
          <span className="legal-clause-num">01</span>
          <h2 className="legal-clause-title">
            Method 1: Instant Self-Service Deletion in the Android App
          </h2>
        </div>
        <p className="legal-prose">
          If you still have the {appName} app installed on your Android device, you can permanently
          erase your account and all active sessions in seconds:
        </p>
        <ol className="legal-step-list">
          <li>
            <span className="step-badge">STEP 1</span>
            <div>
              <strong>Open Settings:</strong> Launch <strong>{appName}</strong> and tap the gear
              icon in the top-right header to open <code>Settings</code>.
            </div>
          </li>
          <li>
            <span className="step-badge">STEP 2</span>
            <div>
              <strong>Locate Account &amp; Access:</strong> Scroll to the{' '}
              <code>ACCOUNT &amp; ACCESS</code> section at the bottom of the Settings screen.
            </div>
          </li>
          <li>
            <span className="step-badge">STEP 3</span>
            <div>
              <strong>Confirm Permanent Deletion:</strong> Tap{' '}
              <code>Delete Account Permanently</code> (or <code>Delete Guest Data Permanently</code>{' '}
              for Guest sessions), confirm the warning prompt, and enter your account password. Your
              Firestore <code>accounts/&#123;id&#125;</code> record and active Redis{' '}
              <code>session:&#123;id&#125;</code> keys are erased immediately via{' '}
              <code>DELETE /v1/account</code>.
            </div>
          </li>
        </ol>
      </section>

      <section id="web-deletion-request" className="legal-clause-card">
        <div className="legal-clause-header">
          <span className="legal-clause-num">02</span>
          <h2 className="legal-clause-title">
            Method 2: Web Account &amp; Waitlist Data Deletion Request
          </h2>
        </div>
        <p className="legal-prose">
          If you have already uninstalled the {appName} app or wish to remove your early access
          waitlist reservation from a web browser, submit the form below. Waitlist reservations
          matching your email are purged immediately. Providing your account password erases your
          VPN account immediately; passwordless requests are durably recorded in Cloud Firestore
          with a verifiable reference ticket and processed within <strong>72 hours</strong>.
        </p>

        <form id="account-deletion-form" className="waitlist-form legal-deletion-form" noValidate>
          <div className="form-field">
            <label htmlFor="deletion-email" className="form-label">
              <span>ACCOUNT OR WAITLIST EMAIL ADDRESS</span>
              <span className="required-tag">REQUIRED</span>
            </label>
            <input
              type="email"
              id="deletion-email"
              name="email"
              className="compact-input"
              placeholder="you@domain.com"
              autoComplete="email"
              required
            />
          </div>

          <div className="form-field">
            <label htmlFor="deletion-password" className="form-label">
              <span>ACCOUNT PASSWORD (FOR INSTANT ERASURE)</span>
              <span className="optional-tag">OPTIONAL — LEAVE BLANK FOR 72H TICKET</span>
            </label>
            <input
              type="password"
              id="deletion-password"
              name="password"
              className="compact-input"
              placeholder="Enter password to erase account immediately, or leave blank"
              autoComplete="current-password"
              minLength={10}
              maxLength={200}
            />
          </div>

          <div className="form-field">
            <div className="form-label" id="deletion-scope-label">
              <span>DATA SCOPE TO ERASE</span>
              <span className="optional-tag">SELECT TARGET</span>
            </div>
            <div
              className="deletion-scope-selector"
              role="radiogroup"
              aria-label="Data deletion scope"
            >
              <button
                type="button"
                className="deletion-scope-btn active"
                data-deletion-scope="both"
              >
                <span>Full VPN Account + Waitlist</span>
              </button>
              <button type="button" className="deletion-scope-btn" data-deletion-scope="account">
                <span>VPN Account Only</span>
              </button>
              <button type="button" className="deletion-scope-btn" data-deletion-scope="waitlist">
                <span>Waitlist Entry Only</span>
              </button>
            </div>
          </div>

          <div className="form-field">
            <label htmlFor="deletion-reason" className="form-label">
              <span>ADDITIONAL VERIFICATION OR NOTES</span>
              <span className="optional-tag">OPTIONAL</span>
            </label>
            <input
              type="text"
              id="deletion-reason"
              name="reason"
              className="compact-input"
              placeholder="Optional note (e.g., uninstalled Android app)"
              maxLength={500}
            />
          </div>

          {/* Honeypot field for automated spam bots */}
          <div className="honeypot-field" aria-hidden="true">
            <label htmlFor="deletion-website">Website</label>
            <input
              type="text"
              id="deletion-website"
              name="website"
              tabIndex={-1}
              autoComplete="off"
            />
          </div>

          <div id="deletion-error-banner" className="form-error-banner" role="alert"></div>

          <button type="submit" id="submit-deletion-btn" className="primary-cta-btn">
            <ShurikoIcon name="trash" size={16} />
            <span id="submit-deletion-btn-text">Request Permanent Data Deletion</span>
          </button>
        </form>

        <div
          id="deletion-receipt-card"
          className="reservation-pass-card legal-deletion-receipt"
          aria-live="polite"
        >
          <div className="pass-header">
            <span className="pass-badge">
              <ShurikoIcon name="check" size={13} />
              <span>DELETION REQUEST LOGGED</span>
            </span>
            <span id="deletion-ticket-mono" className="pass-id-mono">
              DEL-00000000
            </span>
          </div>

          <div className="pass-grid">
            <div className="pass-cell">
              <span className="pass-cell-label">TARGET EMAIL</span>
              <span id="deletion-receipt-email" className="pass-cell-value">
                —
              </span>
            </div>
            <div className="pass-cell">
              <span className="pass-cell-label">ERASURE SCOPE</span>
              <span id="deletion-receipt-scope" className="pass-cell-value">
                Full VPN Account + Waitlist
              </span>
            </div>
            <div className="pass-cell">
              <span className="pass-cell-label">WAITLIST RECORD</span>
              <span id="deletion-receipt-waitlist" className="pass-cell-value">
                Checked &amp; Purged
              </span>
            </div>
            <div className="pass-cell">
              <span className="pass-cell-label">STATUS &amp; SLA</span>
              <span
                id="deletion-receipt-status"
                className="pass-cell-value"
                style={{ color: 'var(--emerald)' }}
              >
                Queued (Max 72h)
              </span>
            </div>
          </div>

          <div className="pass-footer-row">
            <span id="deletion-receipt-note" className="pass-storage-note">
              Deletion request recorded. Save your ticket ID for verification.
            </span>
            <button type="button" id="reset-deletion-btn" className="secondary-ghost-btn">
              Submit Another Request
            </button>
          </div>
        </div>
      </section>

      <section id="data-erasure-schedule" className="legal-clause-card">
        <div className="legal-clause-header">
          <span className="legal-clause-num">03</span>
          <h2 className="legal-clause-title">Data Erasure &amp; Retention Schedule</h2>
        </div>
        <p className="legal-prose">
          In compliance with Google Play&apos;s Data Safety and Account Deletion requirements, the
          table below details exactly what happens to each category of data when your account is
          deleted:
        </p>
        <div className="legal-table-wrap">
          <table className="legal-spec-table">
            <thead>
              <tr>
                <th>Data Category</th>
                <th>Action Upon Account Deletion</th>
                <th>Retention Period After Request</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>
                  <strong>Account Record</strong> (<code>accounts/&#123;id&#125;</code>: email,
                  Argon2id/Firebase Auth credential, plan, <code>billingAccountToken</code>)
                </td>
                <td>Permanently deleted from Cloud Firestore &amp; Firebase Auth</td>
                <td>
                  <strong>Immediate</strong> (in-app) or within <strong>72 hours</strong> (web
                  request)
                </td>
              </tr>
              <tr>
                <td>
                  <strong>Active Login Sessions</strong> (<code>session:&#123;id&#125;</code>)
                </td>
                <td>Immediately revoked and purged from memory-backed Redis</td>
                <td>
                  <strong>Immediate</strong>
                </td>
              </tr>
              <tr>
                <td>
                  <strong>Waitlist Reservation</strong> (<code>waitlist/&#123;hash&#125;</code>)
                </td>
                <td>Immediately deleted when requested via the web form above</td>
                <td>
                  <strong>Immediate</strong>
                </td>
              </tr>
              <tr>
                <td>
                  <strong>Ephemeral Nonces &amp; Rate Counters</strong> (<code>nonce:*</code>,{' '}
                  <code>admob-tx:*</code>, <code>rate:*</code>)
                </td>
                <td>Not linked to an account ID; automatically evicted by Redis TTL</td>
                <td>
                  <strong>15 minutes to 48 hours</strong> (automatic TTL)
                </td>
              </tr>
              <tr>
                <td>
                  <strong>Optional Crash Logs &amp; App Diagnostics</strong> (Firebase Crashlytics
                  &amp; Firebase Analytics)
                </td>
                <td>
                  Decoupled from account identity (no email, account ID, or VPN traffic attached).
                  Toggling <code>Crash Reports &amp; Diagnostics</code> off in Settings halts
                  collection immediately and purges unsent local reports.
                </td>
                <td>
                  <strong>Automatic Firebase expiry</strong> (90 days for Crashlytics; Advertising
                  ID disabled)
                </td>
              </tr>
              <tr>
                <td>
                  <strong>VPN Tunnel &amp; Browsing History</strong>
                </td>
                <td>
                  <strong>Never collected.</strong> Nodes operate in volatile RAM only with zero
                  activity logs.
                </td>
                <td>
                  <strong>0 seconds</strong> (never stored)
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <section id="subscription-warning" className="legal-clause-card">
        <div className="legal-clause-header">
          <span className="legal-clause-num">04</span>
          <h2 className="legal-clause-title">
            Important Note Regarding Active Google Play Subscriptions
          </h2>
        </div>
        <p className="legal-prose">
          Deleting your {appName} account erases your account record on our servers, but because
          Google Play Billing is managed directly by Google, you should also verify that
          auto-renewal is cancelled in the Google Play Store app (
          <code>Payments &amp; subscriptions &rarr; Subscriptions</code>) to ensure Google Play does
          not bill you on future renewal dates. Need manual assistance? Email{' '}
          <a href={`mailto:${contactEmail}`}>{contactEmail}</a>.
        </p>
      </section>
    </div>
  )
}

export default AccountDeletionContent
