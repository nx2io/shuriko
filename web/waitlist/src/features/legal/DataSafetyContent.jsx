import ShurikoIcon from '../../components/ShurikoIcon.jsx'
import { useWaitlistContext } from '../../context/WaitlistContext.jsx'

export const DATA_SAFETY_TOC_ITEMS = [
  { id: 'play-data-safety-matrix', number: '01', label: 'Google Play Data Safety Matrix' },
  { id: 'never-collected', number: '02', label: 'Data Never Collected or Logged' },
  { id: 'android-permissions', number: '03', label: 'Android Permissions Audit' },
  { id: 'security-practices', number: '04', label: 'Encryption & Security Declarations' },
]

export function DataSafetyContent() {
  const { operatorName, contactEmail, appName, packageName, effectiveDate } = useWaitlistContext()

  return (
    <div className="legal-doc-stack">
      <section id="play-data-safety-matrix" className="legal-clause-card">
        <div className="legal-clause-header">
          <span className="legal-clause-num">01</span>
          <h2 className="legal-clause-title">Google Play Data Safety Form — Verifiable Mapping</h2>
        </div>
        <p className="legal-prose">
          This disclosure maps <strong>{appName}</strong> (<code>{packageName}</code>) directly to
          the categories in the Google Play Store <strong>Data Safety</strong> section. Every row
          reflects the actual runtime behavior of our open codebase.
        </p>
        <div className="legal-table-wrap">
          <table className="legal-spec-table">
            <thead>
              <tr>
                <th>Play Data Category</th>
                <th>Data Type</th>
                <th>Collected?</th>
                <th>Shared?</th>
                <th>Purpose &amp; Handling</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>
                  <strong>Personal Info</strong>
                </td>
                <td>Email address &amp; Google account ID (when using Sign in with Google)</td>
                <td>
                  <span className="safety-pill collected">Yes (Optional in Guest Mode)</span>
                </td>
                <td>
                  <span className="safety-pill not-collected">No</span>
                </td>
                <td>
                  Account authentication (email/password or Android Credential Manager Sign in with
                  Google) and account recovery in Cloud Firestore. Never shared with VPN exit nodes
                  or billing providers.
                </td>
              </tr>
              <tr>
                <td>
                  <strong>Financial Info</strong>
                </td>
                <td>Purchase history (Plan &amp; Expiry)</td>
                <td>
                  <span className="safety-pill collected">Yes</span>
                </td>
                <td>
                  <span className="safety-pill shared">Verified via RevenueCat / Play</span>
                </td>
                <td>
                  We store only <code>plan</code>, <code>accessExpiresAt</code>, and an opaque{' '}
                  <code>billingAccountToken</code> UUID passed to RevenueCat (never your email). Raw
                  Play purchase tokens are not stored in our database.
                </td>
              </tr>
              <tr>
                <td>
                  <strong>Device or Other IDs</strong>
                </td>
                <td>Advertising ID</td>
                <td>
                  <span className="safety-pill not-collected">No — Zero Ad SDKs</span>
                </td>
                <td>
                  <span className="safety-pill not-collected">No</span>
                </td>
                <td>
                  {appName} does not bundle Google AdMob or any third-party advertising SDKs and
                  does not collect or share Android Advertising IDs on either Free or Pro tiers.
                </td>
              </tr>
              <tr>
                <td>
                  <strong>Web Browsing</strong>
                </td>
                <td>Browsing history, DNS queries, traffic</td>
                <td>
                  <span className="safety-pill not-collected">No — Never Collected</span>
                </td>
                <td>
                  <span className="safety-pill not-collected">No</span>
                </td>
                <td>
                  WireGuard® nodes run in volatile RAM with local Unbound DNS (
                  <code>logfile: &quot;&quot;</code>) and RFC 9474 blind tokens.
                </td>
              </tr>
              <tr>
                <td>
                  <strong>Location</strong>
                </td>
                <td>Precise or approximate location</td>
                <td>
                  <span className="safety-pill not-collected">No — Never Collected</span>
                </td>
                <td>
                  <span className="safety-pill not-collected">No</span>
                </td>
                <td>
                  The app never requests GPS/location permissions and does not log client IP
                  addresses on VPN nodes.
                </td>
              </tr>
              <tr>
                <td>
                  <strong>App Info &amp; Performance</strong>
                </td>
                <td>Crash logs &amp; diagnostics (stack traces, OS/device model, app version)</td>
                <td>
                  <span className="safety-pill collected">
                    Yes (Optional — Opt-out in Settings)
                  </span>
                </td>
                <td>
                  <span className="safety-pill shared">Firebase Crashlytics (Stability only)</span>
                </td>
                <td>
                  Collected in release builds via Firebase Crashlytics to diagnose crashes and
                  non-fatal errors. Never includes user emails, account IDs, IP addresses, VPN
                  servers, DNS queries, or browsing traffic. Can be turned off anytime in{' '}
                  <code>
                    Settings &rarr; Legal &amp; Privacy &rarr; Crash Reports &amp; Diagnostics
                  </code>
                  , which also deletes unsent local reports.
                </td>
              </tr>
              <tr>
                <td>
                  <strong>App Activity</strong>
                </td>
                <td>In-app onboarding &amp; paywall funnel interactions</td>
                <td>
                  <span className="safety-pill collected">
                    Yes (Optional — Opt-out in Settings)
                  </span>
                </td>
                <td>
                  <span className="safety-pill shared">
                    Firebase Analytics (Product analytics only)
                  </span>
                </td>
                <td>
                  Logs pseudonymous onboarding step and paywall events (e.g., step viewed/skipped,
                  trial started, purchase, restore, dismiss). Advertising ID (<code>AD_ID</code>),
                  SSAID, and ad personalization are explicitly disabled in{' '}
                  <code>AndroidManifest.xml</code>. Never used for advertising and disabled
                  immediately when Diagnostics is toggled off in Settings.
                </td>
              </tr>
              <tr>
                <td>
                  <strong>App Info &amp; Security</strong>
                </td>
                <td>Device attestation &amp; subscription telemetry</td>
                <td>
                  <span className="safety-pill collected">
                    Yes (Fraud Prevention &amp; Billing)
                  </span>
                </td>
                <td>
                  <span className="safety-pill shared">Firebase App Check &amp; RevenueCat</span>
                </td>
                <td>
                  Firebase App Check (Google Play Integrity) verifies genuine app installs to
                  prevent API abuse, and RevenueCat processes anonymous or opaque{' '}
                  <code>billingAccountToken</code> subscription status and optional onboarding goal
                  attributes for Google Play Billing. We do not bundle any advertising SDKs, ad
                  trackers, or Advertising ID collectors.
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <section id="never-collected" className="legal-clause-card">
        <div className="legal-clause-header">
          <span className="legal-clause-num">02</span>
          <h2 className="legal-clause-title">Fields Explicitly Excluded from Storage</h2>
        </div>
        <p className="legal-prose">
          Unlike conventional VPN providers that log connection metadata, the{' '}
          <code>accounts/&#123;randomId&#125;</code> document and VPN exit nodes{' '}
          <strong>never store</strong>:
        </p>
        <div className="legal-badge-grid">
          <div className="legal-exclusion-chip">
            <ShurikoIcon name="shield-check" size={14} />
            <span>Client Source IP Address</span>
          </div>
          <div className="legal-exclusion-chip">
            <ShurikoIcon name="shield-check" size={14} />
            <span>DNS Queries or Domains</span>
          </div>
          <div className="legal-exclusion-chip">
            <ShurikoIcon name="shield-check" size={14} />
            <span>Selected VPN Server History</span>
          </div>
          <div className="legal-exclusion-chip">
            <ShurikoIcon name="shield-check" size={14} />
            <span>Connection Timestamps</span>
          </div>
          <div className="legal-exclusion-chip">
            <ShurikoIcon name="shield-check" size={14} />
            <span>Unblinded RFC 9474 Tokens</span>
          </div>
          <div className="legal-exclusion-chip">
            <ShurikoIcon name="shield-check" size={14} />
            <span>WireGuard Private Keys</span>
          </div>
        </div>
      </section>

      <section id="android-permissions" className="legal-clause-card">
        <div className="legal-clause-header">
          <span className="legal-clause-num">03</span>
          <h2 className="legal-clause-title">Android Manifest Permissions Audit</h2>
        </div>
        <p className="legal-prose">
          {appName} follows Google Play&apos;s least-privilege permission policy. Every permission
          declared in <code>AndroidManifest.xml</code> serves a user-facing tunnel or reliability
          function:
        </p>
        <div className="legal-table-wrap">
          <table className="legal-spec-table">
            <thead>
              <tr>
                <th>Android Permission / Service</th>
                <th>Why It Is Required</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>
                  <code>android.permission.BIND_VPN_SERVICE</code>
                </td>
                <td>
                  Core system permission required to establish the encrypted WireGuard® TUN
                  interface via Android&apos;s <code>VpnService</code>.
                </td>
              </tr>
              <tr>
                <td>
                  <code>android.permission.INTERNET</code> &amp; <code>ACCESS_NETWORK_STATE</code>
                </td>
                <td>
                  Required to communicate with the control API, mint blind tokens, and transport
                  encrypted WireGuard® UDP packets.
                </td>
              </tr>
              <tr>
                <td>
                  <code>android.permission.FOREGROUND_SERVICE</code>,{' '}
                  <code>android.permission.FOREGROUND_SERVICE_SYSTEM_EXEMPTED</code> &amp;{' '}
                  <code>android.permission.FOREGROUND_SERVICE_SPECIAL_USE</code>
                </td>
                <td>
                  Maintains the active VPN tunnel status monitor notification (
                  <code>ShurikoVpnMonitorService</code>) while the WireGuard® tunnel is running in
                  the background.
                </td>
              </tr>
              <tr>
                <td>
                  <code>android.permission.POST_NOTIFICATIONS</code>
                </td>
                <td>
                  Displays live tunnel status, remaining session time, and a quick Disconnect action
                  in the system notification shade.
                </td>
              </tr>
              <tr>
                <td>
                  <code>android.permission.QUERY_ALL_PACKAGES</code>
                </td>
                <td>
                  Used exclusively on-device to populate the <strong>Split Tunneling</strong> app
                  picker in <code>Settings</code> so you can choose which installed apps route
                  through or bypass the VPN. Your installed app list is <strong>never</strong>{' '}
                  transmitted off your device.
                </td>
              </tr>
              <tr>
                <td>
                  <code>android.permission.VIBRATE</code>
                </td>
                <td>
                  Provides subtle tactile feedback when connecting or disconnecting the Enso dial
                  (can be toggled off in <code>Settings</code>).
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <section id="security-practices" className="legal-clause-card">
        <div className="legal-clause-header">
          <span className="legal-clause-num">04</span>
          <h2 className="legal-clause-title">Google Play Security Declarations</h2>
        </div>
        <ul className="legal-bullet-list">
          <li>
            <strong>Data Encrypted in Transit &amp; At Rest:</strong> All control-plane and
            exit-node API calls enforce HTTPS/TLS, VPN traffic is encrypted with WireGuard®
            (ChaCha20-Poly1305 / Curve25519), and local session/tunnel keys are encrypted using
            Android Keystore (AES-256-GCM) with cloud backup disabled.
          </li>
          <li>
            <strong>Account Deletion Available:</strong> Users can delete their account and
            associated data both in-app (<code>Settings &rarr; Delete Account Permanently</code>)
            and via our public web portal at <a href="/delete-account">/delete-account</a>.
          </li>
          <li>
            <strong>Questions or Compliance Audits:</strong> Contact {operatorName} at{' '}
            <a href={`mailto:${contactEmail}`}>{contactEmail}</a> (Last verified: {effectiveDate}).
          </li>
        </ul>
      </section>
    </div>
  )
}

export default DataSafetyContent
