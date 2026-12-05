import ShurikoIcon from '../../components/ShurikoIcon.jsx'
import { useWaitlistContext } from '../../context/WaitlistContext.jsx'

export const TERMS_TOC_ITEMS = [
  { id: 'acceptance', number: '01', label: 'Acceptance of Terms' },
  { id: 'service-architecture', number: '02', label: 'Service Description & Blind Tokens' },
  { id: 'accounts-and-guests', number: '03', label: 'Accounts, Guest Sessions & Security' },
  { id: 'free-tier-terms', number: '04', label: 'Free Tier & 2 GB Monthly Allowance' },
  { id: 'subscriptions-billing', number: '05', label: 'Pro Subscriptions, Renewals & Refunds' },
  { id: 'acceptable-use', number: '06', label: 'Acceptable Use Policy (AUP)' },
  { id: 'intellectual-property', number: '07', label: 'Intellectual Property & Trademarks' },
  { id: 'disclaimers-liability', number: '08', label: 'Warranties & Limitation of Liability' },
  { id: 'termination-governing-law', number: '09', label: 'Termination & Governing Law' },
]

export function TermsOfUseContent() {
  const {
    operatorName,
    contactEmail,
    supportEmail,
    abuseEmail,
    jurisdiction,
    effectiveDate,
    appName,
    packageName,
  } = useWaitlistContext()

  return (
    <div className="legal-doc-stack">
      <section id="acceptance" className="legal-clause-card">
        <div className="legal-clause-header">
          <span className="legal-clause-num">01</span>
          <h2 className="legal-clause-title">Acceptance of Terms</h2>
        </div>
        <p className="legal-prose">
          These Terms of Use (&ldquo;Terms&rdquo;) constitute a binding agreement between you and{' '}
          <strong>{operatorName}</strong> governing your access to and use of the{' '}
          <strong>{appName}</strong> Android application (<code>{packageName}</code>), iOS and
          desktop clients, APIs, WireGuard® exit nodes, and web portal (collectively, the
          &ldquo;Service&rdquo;). By downloading, installing, creating an account, or connecting to
          the Service, you agree to abide by these Terms and our{' '}
          <a href="/privacy">Privacy Policy</a>.
        </p>
      </section>

      <section id="service-architecture" className="legal-clause-card">
        <div className="legal-clause-header">
          <span className="legal-clause-num">02</span>
          <h2 className="legal-clause-title">Service Description &amp; Unlinkable Blind Tokens</h2>
        </div>
        <p className="legal-prose">
          {appName} provides encrypted network routing using the WireGuard® protocol and authorizes
          tunnel sessions using IETF RFC 9474 (<code>RSAPBSSA-SHA384-PSS</code>) partially blind RSA
          signatures. While our architecture prevents linking your account identity to your VPN exit
          traffic, you acknowledge that no network security tool can guarantee immunity from
          endpoint compromise, user-side malware, or global traffic-timing correlation.
        </p>
        <p className="legal-prose">
          To maintain application stability and measure onboarding reliability without logging VPN
          traffic, the Android client includes optional <strong>Firebase Crashlytics</strong>{' '}
          (release-build crash stack traces) and <strong>Firebase Analytics</strong> (pseudonymous
          onboarding/paywall events with Android Advertising ID disabled). Both are governed by our{' '}
          <a href="/privacy">Privacy Policy</a> and may be disabled at any time in{' '}
          <code>Settings &rarr; Legal &amp; Privacy &rarr; Crash Reports &amp; Diagnostics</code>.
        </p>
      </section>

      <section id="accounts-and-guests" className="legal-clause-card">
        <div className="legal-clause-header">
          <span className="legal-clause-num">03</span>
          <h2 className="legal-clause-title">Accounts, Guest Sessions &amp; Credential Security</h2>
        </div>
        <ul className="legal-bullet-list">
          <li>
            <strong>Registered Accounts:</strong> You may register using a valid email address and
            password. You are responsible for maintaining the confidentiality of your credentials.
          </li>
          <li>
            <strong>Guest Mode:</strong> The Android app allows temporary Guest sessions for Free
            Tier access. Guest sessions are bound to your local device session token; if you clear
            app storage or uninstall the app before upgrading your Guest session to an email account
            in <code>Settings</code>, your temporary session state cannot be recovered.
          </li>
          <li>
            <strong>Age Requirement:</strong> You must be at least 18 years of age (or the age of
            legal majority in your jurisdiction) to purchase a subscription or enter into these
            Terms.
          </li>
        </ul>
      </section>

      <section id="free-tier-terms" className="legal-clause-card">
        <div className="legal-clause-header">
          <span className="legal-clause-num">04</span>
          <h2 className="legal-clause-title">Free Tier &amp; 2 GB Monthly Allowance</h2>
        </div>
        <p className="legal-prose">
          To keep our Free Tier sustainable, fast, and completely ad-free without selling user data,
          Free Tier usage is governed by a transparent monthly data cap:
        </p>
        <ul className="legal-bullet-list">
          <li>
            <strong>2 GB Monthly Allowance (Zero Ads):</strong> Free accounts receive{' '}
            <strong>2 GB (2,147,483,648 bytes)</strong> of full-speed encrypted VPN transfer per UTC
            calendar month on designated Free Tier servers with no advertising SDKs and no speed
            throttling while allowance remains.
          </li>
          <li>
            <strong>Hard Cap &amp; Instant Upgrade:</strong> Upon reaching the 2 GB monthly limit,
            your active Free Tier tunnel disconnects immediately and you are prompted to upgrade to{' '}
            {appName} Pro for unlimited data. Unused free data does not roll over; the 2 GB
            allowance resets automatically on the 1st of each UTC month.
          </li>
          <li>
            <strong>Network Integrity &amp; Fair Capacity:</strong> Automated network-level traffic
            management and rate limiting protect shared relay capacity against automated abuse
            without inspecting or logging browsing activity.
          </li>
        </ul>
      </section>

      <section id="subscriptions-billing" className="legal-clause-card">
        <div className="legal-clause-header">
          <span className="legal-clause-num">05</span>
          <h2 className="legal-clause-title">
            Pro Subscriptions, Auto-Renewal, Cancellation &amp; Refunds
          </h2>
        </div>
        <p className="legal-prose">
          Upgrading to <strong>{appName} Pro</strong> (available on a flexible{' '}
          <strong>Monthly</strong> plan or a discounted <strong>Yearly</strong> plan) removes the 2
          GB monthly data cap, unlocks all global exit nodes, and issues 24-hour auto-rotating blind
          tokens:
        </p>
        <ul className="legal-bullet-list">
          <li>
            <strong>Google Play Billing (Android):</strong> Android subscriptions are billed through
            your Google Play account at confirmation of purchase and automatically renew at the end
            of each billing cycle unless cancelled at least 24 hours before the renewal date.
          </li>
          <li>
            <strong>How to Cancel on Android:</strong> You can manage or cancel your subscription
            anytime in the Google Play Store app under{' '}
            <code>Profile &rarr; Payments &amp; subscriptions &rarr; Subscriptions</code>. Deleting
            your {appName} account inside the app does <em>not</em> automatically cancel an active
            Google Play or Apple App Store subscription with the store—you must cancel in the store
            settings to stop future recurring charges.
          </li>
          <li>
            <strong>Refunds:</strong> Google Play subscription refunds are governed by Google
            Play&apos;s refund policies. If a store notifies our API of a refund or revocation, your
            account entitlement reverts to <code>free</code> and any previously minted paid blind
            token expires within at most 24 hours.
          </li>
        </ul>
      </section>

      <section id="acceptable-use" className="legal-clause-card">
        <div className="legal-clause-header">
          <span className="legal-clause-num">06</span>
          <h2 className="legal-clause-title">Acceptable Use Policy (AUP)</h2>
        </div>
        <p className="legal-prose">
          You agree not to misuse the Service or our WireGuard® exit infrastructure. You are
          strictly prohibited from using {appName} to:
        </p>
        <ul className="legal-bullet-list">
          <li>Transmit child sexual abuse material (CSAM) or content that exploits minors.</li>
          <li>
            Launch distributed denial-of-service (DDoS) attacks, port scans, brute-force intrusion
            attempts, botnet command-and-control traffic, or malware distribution.
          </li>
          <li>
            Send unsolicited bulk messages (spam), phishing campaigns, or conduct
            cryptographic/financial fraud.
          </li>
          <li>
            Scrape, attack, or reverse-engineer our control plane APIs, blind-signing endpoints, or
            Firebase App Check attestation mechanisms.
          </li>
        </ul>
        <div className="legal-callout-box crimson">
          <div className="legal-callout-title">
            <ShurikoIcon name="shield-alert" size={15} />
            <span>Zero-Log Network Protection</span>
          </div>
          <p className="legal-callout-text">
            Because exit nodes maintain zero user activity logs, we protect infrastructure integrity
            using automated stateless firewall rules (<code>nftables</code>), egress abuse filters,
            and per-peer bandwidth shaping rather than inspecting individual user traffic. Network
            abuse reports may be directed to <a href={`mailto:${abuseEmail}`}>{abuseEmail}</a>.
          </p>
        </div>
      </section>

      <section id="intellectual-property" className="legal-clause-card">
        <div className="legal-clause-header">
          <span className="legal-clause-num">07</span>
          <h2 className="legal-clause-title">Intellectual Property &amp; Trademarks</h2>
        </div>
        <p className="legal-prose">
          The {appName} name, shuriken emblem, Obsidian &amp; Crimson interface design, and original
          software components are owned by {operatorName} and its contributors.
          &ldquo;WireGuard&rdquo; and the &ldquo;WireGuard&rdquo; logo are registered trademarks of
          Jason A. Donenfeld. Android and Google Play are trademarks of Google LLC.
        </p>
      </section>

      <section id="disclaimers-liability" className="legal-clause-card">
        <div className="legal-clause-header">
          <span className="legal-clause-num">08</span>
          <h2 className="legal-clause-title">
            Disclaimer of Warranties &amp; Limitation of Liability
          </h2>
        </div>
        <p className="legal-prose">
          THE SERVICE IS PROVIDED ON AN &ldquo;AS IS&rdquo; AND &ldquo;AS AVAILABLE&rdquo; BASIS
          WITHOUT WARRANTIES OF ANY KIND, EITHER EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO
          IMPLIED WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE, OR UNINTERRUPTED
          NETWORK THROUGHPUT. TO THE MAXIMUM EXTENT PERMITTED BY APPLICABLE LAW,{' '}
          {operatorName.toUpperCase()} SHALL NOT BE LIABLE FOR ANY INDIRECT, INCIDENTAL, SPECIAL,
          CONSEQUENTIAL, OR PUNITIVE DAMAGES, OR ANY LOSS OF DATA OR PROFITS, EXCEEDING THE TOTAL
          AMOUNT PAID BY YOU TO {operatorName.toUpperCase()} IN THE TWELVE (12) MONTHS PRECEDING THE
          CLAIM.
        </p>
      </section>

      <section id="termination-governing-law" className="legal-clause-card">
        <div className="legal-clause-header">
          <span className="legal-clause-num">09</span>
          <h2 className="legal-clause-title">Account Termination &amp; Governing Law</h2>
        </div>
        <p className="legal-prose">
          You may terminate these Terms at any time by permanently deleting your account via the
          Android application or via <a href="/delete-account">/delete-account</a>. These Terms
          shall be governed by and construed in accordance with the laws of{' '}
          <strong>{jurisdiction}</strong>, without regard to conflict-of-law principles.
        </p>
        <div className="legal-meta-grid">
          <div className="legal-meta-box">
            <span className="legal-meta-label">LEGAL ENTITY / OPERATOR</span>
            <span className="legal-meta-value">{operatorName}</span>
          </div>
          <div className="legal-meta-box">
            <span className="legal-meta-label">GOVERNING LAW</span>
            <span className="legal-meta-value">{jurisdiction}</span>
          </div>
          <div className="legal-meta-box">
            <span className="legal-meta-label">LEGAL &amp; SUPPORT</span>
            <a href={`mailto:${supportEmail}`} className="legal-meta-value link">
              {supportEmail}
            </a>
          </div>
          <div className="legal-meta-box">
            <span className="legal-meta-label">LAST UPDATED</span>
            <span className="legal-meta-value">{effectiveDate}</span>
          </div>
        </div>
      </section>
    </div>
  )
}

export default TermsOfUseContent
