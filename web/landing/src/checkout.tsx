// SPDX-License-Identifier: AGPL-3.0-only
/** @jsxImportSource react */
import { hydrateRoot } from 'react-dom/client';
import CheckoutApp, { type CheckoutInitialState } from './components/checkout/CheckoutApp.tsx';
import { ServiceStatusProvider } from './components/ServiceStatus.tsx';
import { startErrorReporting } from './errorReporting.ts';
import type { ServiceStatusView } from './serviceStatus.ts';

declare global {
    interface Window {
        __SHURIKO_CHECKOUT_STATE__?: CheckoutInitialState;
        __SHURIKO_SERVICE_STATUS__?: ServiceStatusView;
    }
}

startErrorReporting();

const rootElement = document.getElementById('root');
if (rootElement) {
    const initialState: CheckoutInitialState = window.__SHURIKO_CHECKOUT_STATE__ ?? {
        sessionToken: null,
        interval: 'yearly',
        packageId: null,
    };
    hydrateRoot(
        rootElement,
        <ServiceStatusProvider status={window.__SHURIKO_SERVICE_STATUS__}>
            <CheckoutApp initialState={initialState} />
        </ServiceStatusProvider>,
    );
}
