// SPDX-License-Identifier: AGPL-3.0-only
/** @jsxImportSource react */
import { hydrateRoot } from 'react-dom/client';
import { INITIAL_LANDING_STATE, type LandingInitialState } from './data/landingData.ts';
import LandingApp from './LandingApp.tsx';

declare global {
    interface Window {
        __SHURIKO_INITIAL_STATE__?: LandingInitialState;
    }
}

const rootElement = document.getElementById('root');
if (rootElement) {
    const initialState = window.__SHURIKO_INITIAL_STATE__ ?? INITIAL_LANDING_STATE;
    hydrateRoot(rootElement, <LandingApp initialState={initialState} />);
}
