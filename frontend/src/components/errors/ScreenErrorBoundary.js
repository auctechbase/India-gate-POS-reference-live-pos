import React from 'react';
import { reportToLog } from '../../helpers/errorLog';

/**
 * When a screen crashes while drawing (e.g. "Failed to execute 'removeChild' on 'Node'", seen on
 * the shop's till on 2026-12-05), React used to remove the whole page: a blank POS that had to be
 * restarted. Now the crash is written to the POS log with the screen it happened on, and the
 * cashier gets two buttons. The cart is kept (it is saved in the browser storage).
 * Without a crash it only passes its children through. After one, moving to another screen
 * (e.g. Back to home) clears it, so that screen draws normally.
 */
export default class ScreenErrorBoundary extends React.Component {
    constructor(props) {
        super(props);
        this.state = { error: null };
    }

    static getDerivedStateFromError(error) {
        return { error };
    }

    componentDidUpdate(previous) {
        if (this.state.error && previous.screen !== this.props.screen) this.setState({ error: null });
    }

    componentDidCatch(error, info) {
        reportToLog('crash', `The screen ${this.props.screen || '?'} crashed: ${error?.message || error}`, `${error?.stack || ''}\n${info?.componentStack || ''}`);
    }

    render() {
        if (!this.state.error) return this.props.children;
        // Moving to the home screen clears the error (componentDidUpdate); clearing it first would
        // draw the broken screen once more.
        const home = () => {
            window.location.hash = '#/dashboard';
        };
        return (
            <div style={{ minHeight: '80vh', display: 'grid', placeItems: 'center', padding: 24 }}>
                <div style={{ maxWidth: 520, width: '100%', background: '#fff', borderRadius: 16, padding: '28px 28px 24px', boxShadow: '0 8px 30px rgba(0,0,0,0.12)', textAlign: 'center' }}>
                    <h3 style={{ fontWeight: 800, marginBottom: 8 }}>This screen had a problem</h3>
                    <p style={{ color: '#555', marginBottom: 22 }}>Nothing is lost: the cart and the sales are kept. Go back to the home screen, or reload this screen.</p>
                    <div style={{ display: 'flex', gap: 12, justifyContent: 'center' }}>
                        <button type="button" className="btn btn-light btn-lg" onClick={home}>Back to home</button>
                        <button type="button" className="btn btn-success btn-lg text-white" onClick={() => window.location.reload()}>Reload</button>
                    </div>
                </div>
            </div>
        );
    }
}
