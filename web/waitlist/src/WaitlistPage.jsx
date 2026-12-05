import Footer from './components/Footer.jsx'
import Header from './components/Header.jsx'
import WaitlistContext from './context/WaitlistContext.jsx'
import ArchitectureExplorerSection from './features/architecture-faq/ArchitectureExplorerSection.jsx'
import SimulatorSection from './features/simulator/SimulatorSection.jsx'
import BlindWalkthroughSection from './features/trust-walkthrough/BlindWalkthroughSection.jsx'
import WaitlistHeroSection from './features/waitlist/WaitlistHeroSection.jsx'

const GOOGLE_FONTS_HREF =
  'https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700&family=Space+Grotesk:wght@400;500;600;700&display=swap'

export function WaitlistPage(props = {}) {
  return (
    <WaitlistContext value={props}>
      <html lang="en" data-theme="dark" className="scroll-smooth">
        <head>
          <meta charSet="utf-8" />
          <meta name="viewport" content="width=device-width, initial-scale=1" />
          <title>Shuriko VPN — Unlinkable WireGuard® Early Access Waitlist</title>
          <meta
            name="description"
            content="Join the Shuriko VPN waitlist. Zero activity logs, RSAPBSSA-SHA384-PSS partially blind RSA tokens, and RAM-only WireGuard exit nodes."
          />
          <link rel="icon" type="image/svg+xml" href="./icons/ic_symbol_red.svg" />
          <link rel="preconnect" href="https://fonts.googleapis.com" />
          <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
          <link href={GOOGLE_FONTS_HREF} rel="stylesheet" />
          <link rel="stylesheet" href="./styles.css" />
          <script defer src="./app.js"></script>
        </head>
        <body className="min-h-screen flex flex-col bg-canvas text-text-primary font-sans antialiased overflow-x-hidden">
          <div
            className="ambient-backdrop fixed inset-0 pointer-events-none z-0 overflow-hidden"
            aria-hidden="true"
          ></div>
          <Header />
          <main className="main-container relative z-10 w-full max-w-[1280px] mx-auto px-5 sm:px-7 pt-12 md:pt-16 lg:pt-24 pb-10 grid grid-cols-1 lg:grid-cols-[1.08fr_0.92fr] gap-12 lg:gap-14 items-start flex-1">
            <WaitlistHeroSection />
            <SimulatorSection />
          </main>
          <div className="trust-sections-container relative z-10 w-full max-w-[1280px] mx-auto px-5 sm:px-7 pt-6 pb-20 flex flex-col gap-12">
            <BlindWalkthroughSection />
            <ArchitectureExplorerSection />
          </div>
          <Footer />
        </body>
      </html>
    </WaitlistContext>
  )
}

export default WaitlistPage
