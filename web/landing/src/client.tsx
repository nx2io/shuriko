// SPDX-License-Identifier: AGPL-3.0-only
/** @jsxImportSource react */
import { hydrateRoot } from 'react-dom/client';
import LegalApp from './components/legal/LegalApp.tsx';
import { INITIAL_LANDING_STATE, type LandingInitialState } from './data/landingData.ts';
import LandingApp from './LandingApp.tsx';
import type { LegalPageInitialState } from './render.tsx';

declare global {
    interface Window {
        __SHURIKO_INITIAL_STATE__?: LandingInitialState;
        __SHURIKO_LEGAL_STATE__?: LegalPageInitialState;
    }
}

const rootElement = document.getElementById('root');
if (rootElement) {
    if (window.__SHURIKO_LEGAL_STATE__) {
        const { docType, operatorConfig } = window.__SHURIKO_LEGAL_STATE__;
        hydrateRoot(rootElement, <LegalApp docType={docType} operatorConfig={operatorConfig} />);
    } else {
        const initialState = window.__SHURIKO_INITIAL_STATE__ ?? INITIAL_LANDING_STATE;
        hydrateRoot(rootElement, <LandingApp initialState={initialState} />);
    }
}
