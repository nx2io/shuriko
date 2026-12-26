// SPDX-License-Identifier: AGPL-3.0-only
/** @jsxImportSource react */
import type { ReactNode } from 'react';
import { hydrateRoot } from 'react-dom/client';
import LegalApp from './components/legal/LegalApp.tsx';
import GuidePageApp, { type GuidePageInitialState } from './components/pages/GuidePageApp.tsx';
import {
    LocationPageApp,
    type LocationPageInitialState,
} from './components/pages/LocationPageApp.tsx';
import PlatformPageApp, {
    type PlatformPageInitialState,
} from './components/pages/PlatformPageApp.tsx';
import { ServiceStatusProvider } from './components/ServiceStatus.tsx';
import { INITIAL_LANDING_STATE, type LandingInitialState } from './data/landingData.ts';
import { startErrorReporting } from './errorReporting.ts';
import LandingApp from './LandingApp.tsx';
import type { LegalPageInitialState } from './render.tsx';
import type { ServiceStatusView } from './serviceStatus.ts';

declare global {
    interface Window {
        __SHURIKO_INITIAL_STATE__?: LandingInitialState;
        __SHURIKO_LEGAL_STATE__?: LegalPageInitialState;
        __SHURIKO_PLATFORM_STATE__?: PlatformPageInitialState;
        __SHURIKO_GUIDE_STATE__?: GuidePageInitialState;
        __SHURIKO_LOCATION_STATE__?: LocationPageInitialState;
        __SHURIKO_SERVICE_STATUS__?: ServiceStatusView;
    }
}

startErrorReporting();

function resolvePage(): ReactNode {
    if (window.__SHURIKO_LEGAL_STATE__) {
        const { docType, operatorConfig } = window.__SHURIKO_LEGAL_STATE__;
        return <LegalApp docType={docType} operatorConfig={operatorConfig} />;
    }
    if (window.__SHURIKO_PLATFORM_STATE__) {
        const { platformId, availableDownloads, releases } = window.__SHURIKO_PLATFORM_STATE__;
        return (
            <PlatformPageApp
                platformId={platformId}
                availableDownloads={availableDownloads}
                releases={releases}
            />
        );
    }
    if (window.__SHURIKO_LOCATION_STATE__) {
        return <LocationPageApp slug={window.__SHURIKO_LOCATION_STATE__.slug} />;
    }
    if (window.__SHURIKO_GUIDE_STATE__) {
        return <GuidePageApp slug={window.__SHURIKO_GUIDE_STATE__.slug} />;
    }
    return <LandingApp initialState={window.__SHURIKO_INITIAL_STATE__ ?? INITIAL_LANDING_STATE} />;
}

const rootElement = document.getElementById('root');
if (rootElement) {
    hydrateRoot(
        rootElement,
        <ServiceStatusProvider status={window.__SHURIKO_SERVICE_STATUS__}>
            {resolvePage()}
        </ServiceStatusProvider>,
    );
}
