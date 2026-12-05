import ShurikoIcon from '../../components/ShurikoIcon.jsx'
import { useWaitlistContext } from '../../context/WaitlistContext.jsx'

export const PRIVACY_TOC_ITEMS = [
  { id: 'who-we-are', number: '01', label: 'Who We Are & Scope' },
  { id: 'vpn-service-disclosure', number: '02', label: 'Android VpnService Disclosure' },
  { id: 'what-we-store', number: '03', label: 'What We Store on Your Account' },
  { id: 'no-activity-logs', number: '04', label: 'No Activity Logs & RAM-Only Nodes' },
  { id: 'ephemeral-operational-data', number: '05', label: 'Short-Lived Operational Keys' },
  { id: 'free-tier-and-ads', number: '06', label: 'Free Tier & 2 GB Monthly Allowance (Zero Ads)' },
  { id: 'paid-tier-and-billing', number: '07', label: 'Paid Tier & Store Billing' },
  { id: 'what-we-do-not-claim', number: '08', label: 'What We Do Not Claim' },
  { id: 'third-party-sharing', number: '09', label: 'Third-Party Sharing & Subprocessors' },
  { id: 'retention-and-deletion', number: '10', label: 'Retention, Deletion & Privacy Rights' },
  { id: 'contact-operator', number: '11', label: 'Contact & Data Controller' },
]

export function PrivacyPolicyContent() {
  const {
    operatorName,
    contactEmail,
    supportEmail,
    jurisdiction,
    effectiveDate,
    appName,
    packageName,
  } = useWaitlistContext()

  return (
    <div className="legal-doc-stack">
      <section id="who-we-are" className="legal-clause-card">
        <div className="legal-clause-header">
          <span className="legal-clause-num">01</span>
          <h2 className="legal-clause-title">Who We Are &amp; Scope</h2>
        </div>
        <p className="legal-prose">
          <strong>{operatorName}</strong> provides the <strong>{appName}</strong> virtual private
          network application across Android (package identifier: <code>{packageName}</code>), iOS,
          desktop, and this web portal. This Privacy Policy describes exactly what data our control
          plane, ephemeral caches, and WireGuard® exit nodes process, why we process it, and how you
          can permanently delete your account and associated data.
        </p>
        <div className="legal-callout-box emerald">
          <div className="legal-callout-title">
            <ShurikoIcon name="shield-check" size={15} />
            <span>Core Architectural Guarantee: No Activity Logs</span>
          </div>
          <p className="legal-callout-text">
            We keep <strong>no activity logs</strong>. Because tunnel credentials are authorized
            using IETF RFC 9474 (<code>RSAPBSSA-SHA384-PSS</code>) partially blind RSA signatures,
            our control plane cannot see the unblinded token you redeem on a VPN node, and our VPN
            exit nodes never receive your email address, account ID, or billing record.
          </p>
        </div>
      </section>

      <section id="vpn-service-disclosure" className="legal-clause-card">
        <div className="legal-clause-header">
          <span className="legal-clause-num">02</span>
          <h2 className="legal-clause-title">Android VpnService Prominent Disclosure</h2>
        </div>
        <p className="legal-prose">
          On Android devices, {appName} uses the system <code>android.net.VpnService</code> API
          (declared via <code>android.permission.BIND_VPN_SERVICE</code>) as its core and sole
          functionality to establish an encrypted device-level network tunnel to our remote
          WireGuard® VPN servers.
        </p>
        <ul className="legal-bullet-list">
          <li>
            <strong>Why VpnService Is Used:</strong> The Android <code>VpnService</code> interface
            creates a virtual local network adapter (TUN) on your device so network packets from
            your device (or the specific apps you configure via Split Tunneling) are encrypted using
            WireGuard® (ChaCha20-Poly1305) before leaving your device.
          </li>
          <li>
            <strong>No Traffic Manipulation or Ad Injection:</strong> We never use{' '}
            <code>VpnService</code> to inspect, log, modify, redirect, or monetize your network
            traffic, nor do we bypass ad-blocking controls or collect browsing histories from the
            tunnel.
          </li>
          <li>
            <strong>Local-Only Tunnel Keys:</strong> Your WireGuard® client private key is generated
            on your device and never transmitted to the control plane. Only the ephemeral public key
            is sent directly to the chosen exit node alongside an unblinded RFC 9474 bearer token.
          </li>
        </ul>
      </section>

      <section id="what-we-store" className="legal-clause-card">
        <div className="legal-clause-header">
          <span className="legal-clause-num">03</span>
          <h2 className="legal-clause-title">What We Store on Your Account</h2>
        </div>
        <p className="legal-prose">
          We store an account record in Cloud Firestore (<code>accounts/&#123;randomId&#125;</code>)
          so you can sign in across sessions and so our control plane can verify whether you hold an
          active Pro subscription or a Free Tier access window:
        </p>
        <div className="legal-table-wrap">
          <table className="legal-spec-table">
            <thead>
              <tr>
                <th>Account Field</th>
                <th>Purpose &amp; Handling</th>
                <th>Retention</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>
                  <code>email</code>
                </td>
                <td>
                  Trimmed and lowercased email address used for account login, Sign in with Google
                  linking, and account recovery (absent for temporary Guest accounts).
                </td>
                <td>Until you delete your account</td>
              </tr>
              <tr>
                <td>
                  <code>passwordHash</code>
                </td>
                <td>
                  Hashed with Argon2id (or absent for Google-only and temporary Guest accounts).
                  Plaintext passwords are never stored or logged.
                </td>
                <td>Until you delete your account</td>
              </tr>
              <tr>
                <td>
                  <code>googleSub</code>
                </td>
                <td>
                  Immutable Google OIDC subject identifier stored only when you sign in or link your
                  account with Google. Never shared with VPN exit nodes or billing providers.
                </td>
                <td>Until you delete your account</td>
              </tr>
              <tr>
                <td>
                  <code>plan</code>
                </td>
                <td>
                  <code>free</code> or <code>paid</code>, derived from whether any store entitlement
                  expiry is still in the future.
                </td>
                <td>Until you delete your account</td>
              </tr>
              <tr>
                <td>
                  <code>accessExpiresAt</code>
                </td>
                <td>
                  Timestamp of your current subscription end or active blind-token session validity
                  window.
                </td>
                <td>Until you delete your account</td>
              </tr>
              <tr>
                <td>
                  <code>freeQuotaMonth</code> &amp; <code>freeQuotaUsedBytes</code>
                </td>
                <td>
                  Current UTC calendar month (<code>YYYY-MM</code>) and aggregate byte count used
                  toward the 2 GB monthly Free Tier allowance (no destinations, timestamps, or
                  server IDs are stored).
                </td>
                <td>Resets monthly (deleted with account)</td>
              </tr>
              <tr>
                <td>
                  <code>billingAccountToken</code>
                </td>
                <td>
                  Opaque random UUID passed to RevenueCat, Google Play, and Apple App Store as an
                  anonymous billing identifier so subscription renewals match your account without
                  sharing your email or storing a payment receipt.
                </td>
                <td>Until you delete your account</td>
              </tr>
              <tr>
                <td>
                  <code>providerExpiresAt</code>
                </td>
                <td>
                  Per-store expiry timestamps reported by RevenueCat, Google Play, Apple App Store,
                  or Stripe.
                </td>
                <td>Until you delete your account</td>
              </tr>
              <tr>
                <td>
                  <code>createdAt</code>
                </td>
                <td>Timestamp when the account record was created.</td>
                <td>Until you delete your account</td>
              </tr>
            </tbody>
          </table>
        </div>
        <p className="legal-prose">
          <strong>Waitlist Reservations:</strong> If you join our early access waitlist on this
          website, we store your normalized email address, optional alias, optional X handle, target
          platform, and preferred server region in the <code>waitlist</code> collection until early
          access concludes or you request removal at <a href="/delete-account">/delete-account</a>.
        </p>
      </section>

      <section id="no-activity-logs" className="legal-clause-card">
        <div className="legal-clause-header">
          <span className="legal-clause-num">04</span>
          <h2 className="legal-clause-title">No Activity Logs &amp; RAM-Only Nodes</h2>
        </div>
        <p className="legal-prose">
          We do <strong>not</strong> store a history of when you connected, which VPN server you
          selected, your source IP address, your assigned tunnel IP address, your DNS queries, the
          websites or IP addresses you visit, or the unblinded connection tokens that authorize a
          tunnel.
        </p>
        <ul className="legal-bullet-list">
          <li>
            <strong>Volatile RAM-Only Exit Nodes:</strong> VPN nodes keep active WireGuard® peers in
            process and kernel memory only. They do not write connection records to disk. Restarting
            a node drops all active tunnels immediately.
          </li>
          <li>
            <strong>Local Unbound DNS Resolver:</strong> Each VPN exit node operates an on-box
            Unbound recursive resolver configured with <code>logfile: ""</code>,{' '}
            <code>use-syslog: no</code>, and QNAME minimization (RFC 9156). DNS queries are never
            logged or forwarded to third-party DNS providers.
          </li>
          <li>
            <strong>Redacted API Telemetry:</strong> Control-plane HTTP request logs record only{' '}
            <code>msg</code>, <code>route</code>, <code>status</code>, <code>durationMs</code>, and
            error codes—never your email address, IP address, or bearer token.
          </li>
        </ul>
      </section>

      <section id="ephemeral-operational-data" className="legal-clause-card">
        <div className="legal-clause-header">
          <span className="legal-clause-num">05</span>
          <h2 className="legal-clause-title">Short-Lived Operational Keys</h2>
        </div>
        <p className="legal-prose">
          Short-lived operational state lives in memory-backed Redis configured with disk
          persistence disabled (<code>save ""</code>, <code>appendonly no</code>). Every key expires
          automatically via a strict Time-To-Live (TTL):
        </p>
        <div className="legal-table-wrap">
          <table className="legal-spec-table">
            <thead>
              <tr>
                <th>Ephemeral Key</th>
                <th>Stored Value</th>
                <th>Automatic Expiry (TTL)</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>
                  <code>session:&#123;id&#125;</code>
                </td>
                <td>Authenticated account ID for active app session</td>
                <td>30 days (or revoked immediately on logout/deletion)</td>
              </tr>
              <tr>
                <td>
                  <code>grant:&#123;id&#125;</code>
                </td>
                <td>Temporary blind-signing grant metadata</td>
                <td>120 seconds (deleted immediately once signed)</td>
              </tr>
              <tr>
                <td>
                  <code>nonce:&#123;value&#125;</code> / <code>admob-tx:&#123;id&#125;</code>
                </td>
                <td>
                  Dormant server-side hook keys (unused while <code>ADS_ENABLED=false</code>)
                </td>
                <td>Inactive by default (15m / 48h if enabled)</td>
              </tr>
              <tr>
                <td>
                  <code>rate:&#123;bucket&#125;</code>
                </td>
                <td>Abuse-prevention counter keyed by one-way SHA-256 hash (not raw IP)</td>
                <td>1 minute to 24 hours</td>
              </tr>
              <tr>
                <td>
                  <code>node:&#123;id&#125;</code>
                </td>
                <td>Server heartbeat (region, endpoint, WireGuard® public key, load)</td>
                <td>90 seconds</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <section id="free-tier-and-ads" className="legal-clause-card">
        <div className="legal-clause-header">
          <span className="legal-clause-num">06</span>
          <h2 className="legal-clause-title">Free Tier &amp; 2 GB Monthly Allowance (Zero Ads)</h2>
        </div>
        <p className="legal-prose">
          The Free Tier is completely <strong>ad-free</strong> and ships with{' '}
          <strong>zero third-party advertising SDKs</strong>:
        </p>
        <ul className="legal-bullet-list">
          <li>
            <strong>2 GB Monthly Allowance:</strong> Free accounts receive{' '}
            <strong>2 GB (2,147,483,648 bytes)</strong> of full-speed encrypted VPN data per UTC
            calendar month on designated Free Tier exit nodes. No speed throttling is applied while
            allowance remains.
          </li>
          <li>
            <strong>Hard Cap &amp; Monthly Reset:</strong> When the 2 GB monthly allowance is
            reached, the tunnel disconnects immediately and offers an in-app option to upgrade to{' '}
            {appName} Pro for unlimited data, or you may wait until the allowance automatically
            resets on the 1st of the next UTC month.
          </li>
          <li>
            <strong>Zero Ad SDK Footprint:</strong> The Android application does not bundle Google
            Mobile Ads (AdMob), does not read Advertising IDs, and does not require UMP ad-tracking
            consent dialogs.
          </li>
          <li>
            <strong>Aggregate Counter Only:</strong> To enforce the monthly allowance without
            activity logs, the app reports only aggregate byte deltas to the control plane—never
            destination IPs, domains, server IDs, or session history.
          </li>
        </ul>
      </section>

      <section id="paid-tier-and-billing" className="legal-clause-card">
        <div className="legal-clause-header">
          <span className="legal-clause-num">07</span>
          <h2 className="legal-clause-title">Paid Tier &amp; Store Billing</h2>
        </div>
        <p className="legal-prose">
          <strong>{appName} Pro</strong> is offered as a flexible <strong>Monthly</strong> plan or a
          discounted <strong>Yearly</strong> plan. Android in-app subscriptions are processed
          exclusively through <strong>Google Play Billing</strong> and managed via{' '}
          <strong>RevenueCat</strong> (using only your opaque <code>billingAccountToken</code>{' '}
          UUID—never your email address), iOS subscriptions through the{' '}
          <strong>Apple App Store</strong>, and desktop/web subscriptions through{' '}
          <strong>Stripe</strong>. Live localized pricing is always fetched directly from your store
          or payment provider before purchase.
        </p>
        <p className="legal-prose">
          The payment store necessarily knows that you purchased a subscription. When a purchase or
          renewal occurs, RevenueCat or the store notifies our Control API using your opaque{' '}
          <code>billingAccountToken</code>, we update your <code>plan</code> and{' '}
          <code>accessExpiresAt</code>, and we never store raw payment tokens or signed receipts.
          Paid connection tokens last at most 24 hours and are automatically rotated using blind
          signatures while your subscription remains active.
        </p>
      </section>

      <section id="what-we-do-not-claim" className="legal-clause-card">
        <div className="legal-clause-header">
          <span className="legal-clause-num">08</span>
          <h2 className="legal-clause-title">What We Do Not Claim</h2>
        </div>
        <p className="legal-prose">
          We believe in verifiable engineering claims rather than marketing hyperbole:
        </p>
        <ul className="legal-bullet-list">
          <li>
            Registered accounts have an email address stored in our account database, and Google
            Play, Apple, or Stripe know when a subscription purchase occurs.
          </li>
          <li>
            Unless you opt out in{' '}
            <code>Settings &rarr; Legal &amp; Privacy &rarr; Crash Reports &amp; Diagnostics</code>,
            the Android app sends anonymous crash stack traces (Firebase Crashlytics, release builds
            only) and onboarding/paywall interaction events (Firebase Analytics, with Advertising ID
            disabled) to Google Firebase to fix crashes and improve onboarding reliability.
          </li>
          <li>
            A global network observer capable of monitoring traffic simultaneously entering the VPN
            node and exiting toward a destination server may attempt timing or volume correlation.
          </li>
          <li>
            Those facts are why this Privacy Policy states{' '}
            <strong>&ldquo;no activity logs&rdquo;</strong> and{' '}
            <strong>
              &ldquo;cryptographic unlinkability between account identity and exit traffic&rdquo;
            </strong>
            , and deliberately never claims that any internet service makes you &ldquo;100%
            anonymous&rdquo; or &ldquo;untraceable.&rdquo;
          </li>
        </ul>
      </section>

      <section id="third-party-sharing" className="legal-clause-card">
        <div className="legal-clause-header">
          <span className="legal-clause-num">09</span>
          <h2 className="legal-clause-title">Third-Party Sharing &amp; Subprocessors</h2>
        </div>
        <p className="legal-prose">
          We <strong>do not sell</strong> your personal information, and we do <strong>not</strong>{' '}
          embed any third-party advertising SDKs or collect Android Advertising IDs. Data is
          processed only by the infrastructure, billing, and optional stability-diagnostics
          providers listed below:
        </p>
        <ul className="legal-bullet-list">
          <li>
            <strong>RevenueCat &amp; Google Play Billing:</strong> To present in-app subscription
            paywalls, self-service Customer Center management, optional onboarding goal preferences
            (e.g., streaming or travel attributes), and verify Android <code>shuriko_pro</code>{' '}
            entitlements using only an anonymous RevenueCat ID or your opaque{' '}
            <code>billingAccountToken</code> UUID (never your email address).
          </li>
          <li>
            <strong>Apple App Store:</strong> To verify iOS subscription entitlements.
          </li>
          <li>
            <strong>Stripe:</strong> To verify desktop and web subscription entitlements (never used
            for Android Play purchases, and never sent your account email by our API).
          </li>
          <li>
            <strong>Google Sign-In &amp; Firebase Core (Google Cloud):</strong> Used for optional
            Sign in with Google (Android Credential Manager OIDC ID token verification), Cloud
            Firestore (account &amp; waitlist records), and Firebase App Check (Play Integrity
            device attestation against automated API abuse).
          </li>
          <li>
            <strong>
              Firebase Crashlytics (Optional Crash Diagnostics — Opt-Out in Settings):
            </strong>{' '}
            Enabled in release builds to diagnose app crashes and non-fatal errors (stack traces,
            device model, Android OS version, app flavor/version, and sanitized subsystem
            breadcrumbs). We never attach your email address, account ID, source IP address,
            selected VPN server, DNS queries, or tunnel traffic to Crashlytics reports. Crash
            reports are retained by Firebase for 90 days.
          </li>
          <li>
            <strong>
              Firebase Analytics (Optional Product Funnel Events — Opt-Out in Settings):
            </strong>{' '}
            Logs pseudonymous onboarding step completion and paywall funnel events (such as step
            viewed/skipped, trial started, purchase, restore, and dismiss) so we can improve
            onboarding usability. Android Advertising ID (<code>AD_ID</code>), SSAID, and ad
            personalization signals are explicitly disabled in our Android manifest (
            <code>google_analytics_adid_collection_enabled=false</code>), and VPN browsing or
            connection activity is never sent to Firebase Analytics.
          </li>
        </ul>
      </section>

      <section id="retention-and-deletion" className="legal-clause-card">
        <div className="legal-clause-header">
          <span className="legal-clause-num">10</span>
          <h2 className="legal-clause-title">Retention, Deletion &amp; Your Privacy Rights</h2>
        </div>
        <p className="legal-prose">
          You have the right to access, export, or permanently delete your account data at any time:
        </p>
        <ul className="legal-bullet-list">
          <li>
            <strong>Instant In-App Deletion:</strong> Open the {appName} Android app and navigate to{' '}
            <code>Settings &rarr; Account &amp; Access &rarr; Delete Account Permanently</code>.
            Confirming with your password—or re-confirming via Google Sign-In for Google-only
            accounts—immediately erases your Firestore <code>accounts/&#123;id&#125;</code> document
            and revokes all active Redis session keys.
          </li>
          <li>
            <strong>Web-Based Account &amp; Waitlist Deletion:</strong> If you have uninstalled the
            app or wish to delete your data from a browser, use our dedicated{' '}
            <a href="/delete-account">Account &amp; Data Deletion Portal</a> at{' '}
            <code>/delete-account</code>. Requests with your password execute immediately;
            passwordless tickets are durably stored in Cloud Firestore (
            <code>deletion_requests</code>) until fulfilled within 72 hours.
          </li>
          <li>
            <strong>Opt-Out of Crash Logs &amp; Diagnostics Anytime:</strong> Open{' '}
            <code>Settings &rarr; Legal &amp; Privacy &rarr; Crash Reports &amp; Diagnostics</code>{' '}
            in the Android app and toggle the switch off. Doing so immediately disables both
            Firebase Crashlytics and Firebase Analytics collection on your device and purges any
            unsent local crash reports.
          </li>
          <li>
            <strong>Zero Node Data to Delete:</strong> Because WireGuard® exit nodes never receive
            your account ID or email and store no connection logs on disk, there is no historical
            tunnel activity tied to your identity.
          </li>
        </ul>
      </section>

      <section id="contact-operator" className="legal-clause-card">
        <div className="legal-clause-header">
          <span className="legal-clause-num">11</span>
          <h2 className="legal-clause-title">Contact &amp; Data Controller</h2>
        </div>
        <p className="legal-prose">
          For privacy inquiries, data protection requests (GDPR / UK GDPR / CCPA), or questions
          regarding this Privacy Policy, contact the service operator:
        </p>
        <div className="legal-meta-grid">
          <div className="legal-meta-box">
            <span className="legal-meta-label">OPERATOR / CONTROLLER</span>
            <span className="legal-meta-value">{operatorName}</span>
          </div>
          <div className="legal-meta-box">
            <span className="legal-meta-label">PRIVACY CONTACT</span>
            <a href={`mailto:${contactEmail}`} className="legal-meta-value link">
              {contactEmail}
            </a>
          </div>
          <div className="legal-meta-box">
            <span className="legal-meta-label">SUPPORT CONTACT</span>
            <a href={`mailto:${supportEmail}`} className="legal-meta-value link">
              {supportEmail}
            </a>
          </div>
          <div className="legal-meta-box">
            <span className="legal-meta-label">JURISDICTION &amp; EFFECTIVE DATE</span>
            <span className="legal-meta-value">
              {jurisdiction} · Effective {effectiveDate}
            </span>
          </div>
        </div>
      </section>
    </div>
  )
}

export default PrivacyPolicyContent
