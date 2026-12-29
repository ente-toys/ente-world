export {prepareIsland,islandReady} from './rendering/pixi/art/whole-svg-loader.js';
import './app/ui.css';   // first: the shared values and parts every other stylesheet builds on
import React from 'react';
import { createRoot } from 'react-dom/client';
import LandingGate from './landing/Landing.jsx';
import './index.css';

const Page = import.meta.env.DEV && new URLSearchParams(location.search).has('arena')
  ? (await import('./features/bog-combat/BogReview.jsx')).default : LandingGate;
createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <Page />
  </React.StrictMode>,
);
