import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './ui/App';
import './ui/styles.css';
import { startAppUpdateMonitoring } from './appUpdates';

createRoot(document.getElementById('root')!).render(<React.StrictMode><App /></React.StrictMode>);

if (import.meta.env.PROD) void startAppUpdateMonitoring(`${import.meta.env.BASE_URL}sw.js`);
