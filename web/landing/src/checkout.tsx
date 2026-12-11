// SPDX-License-Identifier: AGPL-3.0-only
/** @jsxImportSource react */
import { hydrateRoot } from 'react-dom/client';
import CheckoutApp, { type CheckoutInitialState } from './components/checkout/CheckoutApp.tsx';

declare global {
    interface Window {
        __SHURIKO_CHECKOUT_STATE__?: CheckoutInitialState;
    }
}

const rootElement = document.getElementById('root');
if (rootElement) {
    const initialState: CheckoutInitialState = window.__SHURIKO_CHECKOUT_STATE__ ?? {
        sessionToken: null,
        interval: 'yearly',
        packageId: null,
    };
    hydrateRoot(rootElement, <CheckoutApp initialState={initialState} />);
}
