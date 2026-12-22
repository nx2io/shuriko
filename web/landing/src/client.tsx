// SPDX-License-Identifier: AGPL-3.0-only
/** @jsxImportSource react */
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
import { INITIAL_LANDING_STATE, type LandingInitialState } from './data/landingData.ts';
import LandingApp from './LandingApp.tsx';
import type { LegalPageInitialState } from './render.tsx';

declare global {
    interface Window {
        __SHURIKO_INITIAL_STATE__?: LandingInitialState;
        __SHURIKO_LEGAL_STATE__?: LegalPageInitialState;
        __SHURIKO_PLATFORM_STATE__?: PlatformPageInitialState;
        __SHURIKO_GUIDE_STATE__?: GuidePageInitialState;
        __SHURIKO_LOCATION_STATE__?: LocationPageInitialState;
    }
}

const rootElement = document.getElementById('root');
if (rootElement) {
    if (window.__SHURIKO_LEGAL_STATE__) {
        const { docType, operatorConfig } = window.__SHURIKO_LEGAL_STATE__;
        hydrateRoot(rootElement, <LegalApp docType={docType} operatorConfig={operatorConfig} />);
    } else if (window.__SHURIKO_PLATFORM_STATE__) {
        const { platformId, availableDownloads, releases } = window.__SHURIKO_PLATFORM_STATE__;
        hydrateRoot(
            rootElement,
            <PlatformPageApp
                platformId={platformId}
                availableDownloads={availableDownloads}
                releases={releases}
            />,
        );
    } else if (window.__SHURIKO_LOCATION_STATE__) {
        hydrateRoot(
            rootElement,
            <LocationPageApp slug={window.__SHURIKO_LOCATION_STATE__.slug} />,
        );
    } else if (window.__SHURIKO_GUIDE_STATE__) {
        const { slug } = window.__SHURIKO_GUIDE_STATE__;
        hydrateRoot(rootElement, <GuidePageApp slug={slug} />);
    } else {
        const initialState = window.__SHURIKO_INITIAL_STATE__ ?? INITIAL_LANDING_STATE;
        hydrateRoot(rootElement, <LandingApp initialState={initialState} />);
    }
}
