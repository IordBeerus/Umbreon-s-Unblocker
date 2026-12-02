import { app } from '../server';

// Vercel runs this file as a Node function. The Express app already contains every
// /api route (proxy, search, favicon, games, uploads, export), so the static frontend
// deployed next to it, or on GitHub Pages via VITE_API_BASE, gets the full backend.
export default app;
