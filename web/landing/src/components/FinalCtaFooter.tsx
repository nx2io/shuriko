// SPDX-License-Identifier: AGPL-3.0-only
/** @jsxImportSource react */
import { ServiceStatusLink } from './ServiceStatus.tsx';
import ShurikoMark from './ShurikoMark.tsx';
import { IconGitHub, IconX } from './SocialIcons.tsx';

interface FinalCtaFooterProps {
    isSubPage?: boolean;
    showCta?: boolean;
}

const FOOTER_COLUMNS = [
    {
        title: 'Learn',
        links: [
            { label: 'Blind-token privacy', href: '/blind-tokens' },
            { label: 'WireGuard, Hysteria 2 & VLESS', href: '/protocols' },
            { label: '15 RAM-only locations', href: '/locations' },
            { label: 'Free VPN with no ads', href: '/free-vpn' },
        ],
    },
    {
        title: 'Apps',
        links: [
            { label: 'VPN for Android', href: '/vpn-for-android' },
            { label: 'VPN for iPhone & iPad', href: '/vpn-for-ios' },
            { label: 'VPN for macOS', href: '/vpn-for-macos' },
            { label: 'VPN for Windows', href: '/vpn-for-windows' },
            { label: 'VPN for Linux', href: '/vpn-for-linux' },
        ],
    },
    {
        title: 'Shuriko',
        links: [
            { label: 'Free and Pro pricing', href: '#pricing' },
            { label: 'Compare VPNs', href: '#compare' },
            { label: 'About us', href: '#about' },
            { label: 'What it can’t protect', href: '#security' },
            { label: 'FAQ', href: '#faq' },
        ],
    },
    {
        title: 'Legal',
        links: [
            { label: 'Privacy Policy', href: '/privacy' },
            { label: 'Terms of Use', href: '/terms' },
            { label: 'Delete account and data', href: '/delete-account' },
            { label: 'Play Data Safety', href: '/data-safety' },
        ],
    },
    {
        title: 'Contact',
        links: [
            { label: 'Support', href: 'mailto:support@shuriko.cc' },
            { label: 'Report a bug', href: 'mailto:bugs@shuriko.cc' },
            { label: 'Feedback and ideas', href: 'mailto:feedback@shuriko.cc' },
            { label: 'Privacy questions', href: 'mailto:privacy@shuriko.cc' },
        ],
    },
];

const SOCIAL_LINKS = [
    { label: 'Shuriko on GitHub', href: 'https://github.com/nx2io/shuriko', Icon: IconGitHub },
    { label: 'Shuriko on X', href: 'https://x.com/ShurikoVPN', Icon: IconX },
];

export function FinalCtaFooter({ isSubPage = false, showCta = !isSubPage }: FinalCtaFooterProps) {
    const resolveHref = (href: string) => (isSubPage && href.startsWith('#') ? `/${href}` : href);

    return (
        <footer className="overflow-x-clip">
            {showCta && (
                <div className="asanoha [--asanoha-strength:0.04] bg-band text-text-primary py-20 sm:py-28">
                    <div className="page-shell flex flex-col lg:flex-row lg:items-end lg:justify-between gap-8">
                        <div className="flex flex-col gap-5">
                            <h2 className="display-2">Start as a guest. No email, no card.</h2>
                            <p className="lead">
                                Install the app, choose Guest Mode, and pick a location.
                            </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-3 shrink-0">
                            <a
                                href={resolveHref('#download')}
                                className="btn-lg btn-primary rounded-inner font-semibold no-underline"
                            >
                                Download Shuriko Free
                            </a>
                            <a
                                href={resolveHref('#pricing')}
                                className="btn-lg btn-secondary rounded-inner bg-canvas font-semibold no-underline"
                            >
                                Compare Plans
                            </a>
                        </div>
                    </div>
                </div>
            )}

            <div className={showCta ? '' : 'border-t border-border'}>
                <div className="page-shell py-14 flex flex-col gap-12">
                    <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-[1.7fr_1.3fr_1fr_1.1fr_1.2fr_1fr] gap-x-8 gap-y-10 text-sm">
                        <div className="col-span-2 md:col-span-3 xl:col-span-1 flex flex-col items-start gap-5">
                            <a
                                href={isSubPage ? '/' : '#top'}
                                className="inline-flex items-center gap-2 select-none no-underline"
                            >
                                <ShurikoMark size={22} />
                                <span className="inline-flex items-baseline gap-1.5">
                                    <span className="font-display text-lg font-bold tracking-[0.04em] text-text-primary">
                                        SHURIKO
                                    </span>
                                    <span className="font-display text-sm font-medium tracking-[0.04em] text-crimson-text">
                                        VPN
                                    </span>
                                </span>
                            </a>
                            <p className="m-0 max-w-[30ch] leading-relaxed text-text-secondary">
                                A small, independent VPN. No ads, no ad trackers, and no account
                                needed to start.
                            </p>
                            <ServiceStatusLink className="btn-md btn-secondary rounded-inner font-semibold" />
                        </div>

                        {FOOTER_COLUMNS.map((column) => (
                            <nav key={column.title} aria-label={column.title}>
                                <p className="m-0 mb-3 font-semibold text-text-primary">
                                    {column.title}
                                </p>
                                <ul className="m-0 p-0 list-none flex flex-col">
                                    {column.links.map((link) => (
                                        <li key={link.href}>
                                            <a
                                                href={resolveHref(link.href)}
                                                className="block py-1.5 text-text-secondary hover:text-text-primary no-underline"
                                            >
                                                {link.label}
                                            </a>
                                        </li>
                                    ))}
                                </ul>
                            </nav>
                        ))}
                    </div>

                    <div className="pt-6 border-t border-border flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-5 text-[13px] text-text-muted">
                        <p className="m-0 max-w-[80ch]">
                            Open-source apps under the GNU Affero General Public License v3.0.
                            WireGuard® is a registered trademark of Jason A. Donenfeld.
                        </p>
                        <div className="flex items-center gap-2 shrink-0">
                            {SOCIAL_LINKS.map(({ label, href, Icon }) => (
                                <a
                                    key={href}
                                    href={href}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    aria-label={label}
                                    className="btn-icon rounded-inner border border-border text-text-secondary hover:text-text-primary hover:border-border-emphasis no-underline"
                                >
                                    <Icon />
                                </a>
                            ))}
                        </div>
                    </div>
                </div>
            </div>
        </footer>
    );
}

export default FinalCtaFooter;
