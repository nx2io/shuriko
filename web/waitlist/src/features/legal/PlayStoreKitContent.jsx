import ShurikoIcon from '../../components/ShurikoIcon.jsx'
import {
  PLAY_STORE_IMAGE_ASSETS,
  PLAY_STORE_PHONE_SCREENSHOTS,
  PLAY_STORE_SEARCH_PHRASES,
  PLAY_STORE_TEXT_ASSETS,
} from '../../utils/playStoreKitData.js'

export const PLAY_STORE_KIT_TOC_ITEMS = [
  {
    id: 'playstore-text-assets',
    number: '01',
    label: 'Store Copy (Title & Descriptions)',
  },
  {
    id: 'playstore-feature-graphic',
    number: '02',
    label: 'Feature Graphic (1024×500) & Icon',
  },
  {
    id: 'playstore-phone-screenshots',
    number: '03',
    label: 'Phone Screenshots (6 × 1080×1920)',
  },
  {
    id: 'playstore-aso-keywords',
    number: '04',
    label: 'Search Phrases & ASO Strategy',
  },
]

export function PlayStoreKitContent() {
  const appNameLen = PLAY_STORE_TEXT_ASSETS.appName.length
  const shortDescLen = PLAY_STORE_TEXT_ASSETS.shortDescription.length
  const fullDescLen = PLAY_STORE_TEXT_ASSETS.fullDescription.length
  const featureGraphic = PLAY_STORE_IMAGE_ASSETS[0]
  const appIcon = PLAY_STORE_IMAGE_ASSETS[1]

  return (
    <div className="legal-doc-stack flex flex-col gap-5 min-w-0">
      {/* CLAUSE 01: COMMON TEXT ASSETS */}
      <article
        id="playstore-text-assets"
        className="legal-clause-card p-6 rounded-card bg-surface border border-border flex flex-col gap-4 scroll-mt-24"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="legal-clause-header flex items-center gap-2.5">
            <span className="legal-clause-num">01</span>
            <h2 className="legal-clause-title">
              Common Text Assets (App Title, Short &amp; Full Descriptions)
            </h2>
          </div>
          <span className="safety-pill not-collected">Consumer-First &amp; AI-Summary Ready</span>
        </div>

        <p className="legal-prose">
          Ready-to-paste text fields formatted for the Google Play Console{' '}
          <strong>Main store listing → Common text assets</strong> section. Written for everyday
          users with high-volume search phrases woven in naturally, accurate{' '}
          <strong>ad-free 2 GB/month Free Tier</strong> and optional <strong>Shuriko Pro</strong>{' '}
          messaging, and the required plain-English Android <code>VpnService</code> disclosure
          aligned with our Privacy Policy and Play Data Safety matrix.
        </p>

        {/* App Name Field */}
        <div className="rounded-inner bg-surface-low border border-border p-4 flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-2">
              <span className="font-display text-xs font-bold tracking-wider uppercase text-text-primary">
                App name *
              </span>
              <span className="font-display text-[11px] font-semibold text-emerald">
                ({appNameLen} / {PLAY_STORE_TEXT_ASSETS.appNameMaxChars} chars)
              </span>
            </div>
            <button
              type="button"
              data-copy-target="playstore-app-name-val"
              className="playstore-copy-btn inline-flex items-center gap-1.5 px-3 py-1.5 rounded-inner bg-surface border border-border text-text-primary text-xs font-semibold cursor-pointer hover:border-crimson transition-colors"
            >
              <ShurikoIcon name="copy" size={13} />
              <span className="playstore-copy-label">Copy App Name</span>
            </button>
          </div>
          <div
            id="playstore-app-name-val"
            className="px-3.5 py-2.5 rounded-inner bg-surface border border-border-subtle font-sans text-sm font-semibold text-text-primary select-all"
          >
            {PLAY_STORE_TEXT_ASSETS.appName}
          </div>
        </div>

        {/* Short Description Field */}
        <div className="rounded-inner bg-surface-low border border-border p-4 flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-2">
              <span className="font-display text-xs font-bold tracking-wider uppercase text-text-primary">
                Short description *
              </span>
              <span className="font-display text-[11px] font-semibold text-emerald">
                ({shortDescLen} / {PLAY_STORE_TEXT_ASSETS.shortDescriptionMaxChars} chars)
              </span>
            </div>
            <button
              type="button"
              data-copy-target="playstore-short-desc-val"
              className="playstore-copy-btn inline-flex items-center gap-1.5 px-3 py-1.5 rounded-inner bg-surface border border-border text-text-primary text-xs font-semibold cursor-pointer hover:border-crimson transition-colors"
            >
              <ShurikoIcon name="copy" size={13} />
              <span className="playstore-copy-label">Copy Short Description</span>
            </button>
          </div>
          <div
            id="playstore-short-desc-val"
            className="px-3.5 py-2.5 rounded-inner bg-surface border border-border-subtle font-sans text-sm text-text-primary select-all"
          >
            {PLAY_STORE_TEXT_ASSETS.shortDescription}
          </div>
        </div>

        {/* Full Description Field */}
        <div className="rounded-inner bg-surface-low border border-border p-4 flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-2">
              <span className="font-display text-xs font-bold tracking-wider uppercase text-text-primary">
                Full description *
              </span>
              <span className="font-display text-[11px] font-semibold text-emerald">
                ({fullDescLen} / {PLAY_STORE_TEXT_ASSETS.fullDescriptionMaxChars} chars)
              </span>
            </div>
            <button
              type="button"
              data-copy-target="playstore-full-desc-val"
              className="playstore-copy-btn inline-flex items-center gap-1.5 px-3 py-1.5 rounded-inner bg-crimson border-none text-white text-xs font-semibold cursor-pointer hover:bg-crimson-bright transition-colors"
            >
              <ShurikoIcon name="copy" size={13} />
              <span className="playstore-copy-label">Copy Full Description</span>
            </button>
          </div>
          <pre
            id="playstore-full-desc-val"
            className="m-0 p-3.5 rounded-inner bg-surface border border-border-subtle font-sans text-xs leading-relaxed text-text-secondary whitespace-pre-wrap break-words max-h-[380px] overflow-y-auto select-all"
          >
            {PLAY_STORE_TEXT_ASSETS.fullDescription}
          </pre>
        </div>
      </article>

      {/* CLAUSE 02: FEATURE GRAPHIC (1024x500) & HI-RES ICON (512x512) */}
      <article
        id="playstore-feature-graphic"
        className="legal-clause-card p-6 rounded-card bg-surface border border-border flex flex-col gap-4 scroll-mt-24"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="legal-clause-header flex items-center gap-2.5">
            <span className="legal-clause-num">02</span>
            <h2 className="legal-clause-title">
              Feature Graphic (1,024 × 500 px) &amp; Play Store App Icon
            </h2>
          </div>
          <span className="safety-pill collected">1024 × 500 PNG · &lt; 15 MB</span>
        </div>

        <p className="legal-prose">
          Google Play Console requires a <strong>1,024 × 500 px</strong> PNG or JPEG Feature Graphic
          (up to 15 MB) with a punchy tagline and a realistically proportioned <code>9:19.5</code>{' '}
          phone preview. Saved in <code>{featureGraphic.repoPath}</code> and ready for direct
          download below.
        </p>

        <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_250px] gap-4 items-stretch">
          {/* Feature Graphic Card */}
          <div className="rounded-card bg-surface-low border border-border overflow-hidden flex flex-col justify-between">
            <div className="p-3 bg-canvas border-b border-border">
              <img
                src={featureGraphic.publicUrl}
                alt={featureGraphic.caption}
                width={featureGraphic.width}
                height={featureGraphic.height}
                className="w-full h-auto rounded-inner border border-border block"
              />
            </div>
            <div className="p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-col gap-0.5">
                <span className="font-display text-sm font-bold text-text-primary">
                  {featureGraphic.title} ({featureGraphic.dimensions})
                </span>
                <span className="font-sans text-xs text-text-secondary">
                  <code>{featureGraphic.repoPath}</code> · {featureGraphic.caption}
                </span>
              </div>
              <a
                href={featureGraphic.publicUrl}
                download={featureGraphic.filename}
                className="px-3.5 py-2 rounded-inner bg-crimson text-white no-underline font-display text-xs font-bold tracking-wider uppercase inline-flex items-center gap-1.5 hover:bg-crimson-bright transition-colors"
              >
                <ShurikoIcon name="arrow-down" size={13} />
                <span>Download 1024×500 PNG</span>
              </a>
            </div>
          </div>

          {/* 512x512 App Icon Card */}
          <div className="rounded-card bg-surface-low border border-border p-4 flex flex-col items-center justify-between gap-3 text-center">
            <div className="w-28 h-28 rounded-[24px] overflow-hidden border border-border shadow-md bg-canvas flex items-center justify-center">
              <img
                src={appIcon.publicUrl}
                alt={appIcon.caption}
                width={112}
                height={112}
                className="w-full h-full object-cover block"
              />
            </div>
            <div className="flex flex-col gap-0.5">
              <span className="font-display text-sm font-bold text-text-primary">
                {appIcon.title}
              </span>
              <span className="font-sans text-xs text-text-secondary">
                {appIcon.dimensions} · PNG
              </span>
            </div>
            <a
              href={appIcon.publicUrl}
              download={appIcon.filename}
              className="w-full py-2 px-3 rounded-inner bg-surface border border-border text-text-primary no-underline font-display text-xs font-bold tracking-wider uppercase inline-flex items-center justify-center gap-1.5 hover:border-crimson transition-colors"
            >
              <ShurikoIcon name="arrow-down" size={13} />
              <span>Download 512×512</span>
            </a>
          </div>
        </div>
      </article>

      {/* CLAUSE 03: 6 PHONE SCREENSHOTS (1080x1920, 9:16) */}
      <article
        id="playstore-phone-screenshots"
        className="legal-clause-card p-6 rounded-card bg-surface border border-border flex flex-col gap-4 scroll-mt-24"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="legal-clause-header flex items-center gap-2.5">
            <span className="legal-clause-num">03</span>
            <h2 className="legal-clause-title">
              Phone Screenshots * (6 × 1,080 × 1,920 px · Realistic 9:19.5 Phone)
            </h2>
          </div>
          <span className="safety-pill not-collected">
            Headline Only · Real Android UI · Promotion Ready
          </span>
        </div>

        <p className="legal-prose">
          Each screenshot is rendered at <strong>1,080 × 1,920 px</strong> (9:16 PNG) with a single
          benefit-driven headline at the top, zero stray filler text, and a realistically
          proportioned <strong>9:19.5</strong> smartphone chassis displaying the real Jetpack
          Compose UI from <code>clients/android</code>.
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
          {PLAY_STORE_PHONE_SCREENSHOTS.map((shot) => (
            <div
              key={shot.id}
              className="rounded-card bg-surface-low border border-border overflow-hidden flex flex-col justify-between"
            >
              <div className="p-3 bg-canvas border-b border-border flex items-center justify-center">
                <img
                  src={shot.publicUrl}
                  alt={`${shot.headline} — ${shot.screenName}`}
                  width={shot.width}
                  height={shot.height}
                  loading="lazy"
                  className="w-full max-w-[260px] h-auto rounded-[12px] border border-border shadow-md block"
                />
              </div>
              <div className="p-3.5 flex flex-col gap-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-display text-[10px] font-bold tracking-wider uppercase text-crimson">
                    SCREENSHOT {shot.number} · {shot.dimensions}
                  </span>
                  <span className="font-display text-[10px] font-semibold text-emerald">
                    9:19.5 Phone
                  </span>
                </div>
                <div>
                  <div className="font-display text-sm font-bold text-text-primary">
                    {shot.headline}
                  </div>
                  <div className="font-sans text-xs text-text-secondary mt-0.5">
                    {shot.screenName}
                  </div>
                </div>
                <a
                  href={shot.publicUrl}
                  download={shot.filename}
                  className="w-full py-2 px-3 rounded-inner bg-surface border border-border text-text-primary no-underline font-display text-xs font-bold tracking-wider uppercase inline-flex items-center justify-center gap-1.5 hover:border-crimson hover:bg-surface-high transition-colors"
                >
                  <ShurikoIcon name="arrow-down" size={13} />
                  <span>Download PNG</span>
                </a>
              </div>
            </div>
          ))}
        </div>
      </article>

      {/* CLAUSE 04: SEARCH PHRASES & ASO STRATEGY */}
      <article
        id="playstore-aso-keywords"
        className="legal-clause-card p-6 rounded-card bg-surface border border-border flex flex-col gap-4 scroll-mt-24"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="legal-clause-header flex items-center gap-2.5">
            <span className="legal-clause-num">04</span>
            <h2 className="legal-clause-title">Target Search Phrases &amp; Why We Chose Them</h2>
          </div>
          <span className="safety-pill collected">
            Woven Naturally Into Title &amp; Descriptions
          </span>
        </div>

        <p className="legal-prose">
          Google Play has no separate keyword field — its search engine indexes your{' '}
          <strong>App Title</strong> (highest weight), <strong>Short Description</strong> (high
          weight), and <strong>Full Description</strong> directly. Based on competitor analysis of
          top Google Play VPN apps (Proton VPN, ExpressVPN, Windscribe, Mullvad, and 1.1.1.1), these
          8 high-volume search phrases are woven naturally into the listing above:
        </p>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {PLAY_STORE_SEARCH_PHRASES.map((item) => (
            <div
              key={item.phrase}
              className="rounded-inner bg-surface-low border border-border p-3.5 flex flex-col gap-1.5"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-display text-xs font-bold text-crimson uppercase tracking-wider">
                  “{item.phrase}”
                </span>
                <span className="font-display text-[10px] font-semibold text-emerald">Indexed</span>
              </div>
              <p className="m-0 font-sans text-xs leading-relaxed text-text-primary">
                <strong>Why chosen:</strong> {item.intent}
              </p>
              <p className="m-0 font-sans text-[11px] leading-relaxed text-text-secondary">
                <strong>Where woven in:</strong> {item.placement}
              </p>
            </div>
          ))}
        </div>
      </article>
    </div>
  )
}

export default PlayStoreKitContent
