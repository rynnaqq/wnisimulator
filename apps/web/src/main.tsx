import React, { lazy, Suspense } from 'react';
import ReactDOM from 'react-dom/client';
import '@fontsource-variable/outfit';
import '@fontsource-variable/dm-sans';
import './styles.css';
import './readability.css';
import { AuthBoundary, AuthProvider } from './Auth';
import { PreferencesProvider } from './Preferences';
import './appearance.css';

const App = lazy(() => import('./App'));
const BroadcastAnnouncement = lazy(() => import('./BroadcastAnnouncement'));

ReactDOM.createRoot(document.getElementById('root')!).render(<React.StrictMode><PreferencesProvider><AuthProvider><AuthBoundary><Suspense fallback={<main className="main-content" role="status">Menyiapkan meja bermain…</main>}><App /></Suspense></AuthBoundary><Suspense fallback={null}><BroadcastAnnouncement /></Suspense></AuthProvider></PreferencesProvider></React.StrictMode>);
