// card.unplayed.wtf: member link previews, on Vercel (project Root Directory: share/, framework: Other,
// no build). vercel.json sends every path here as ?path=. All the logic is in src/lib/share-card.ts
// (tested there). Setup and checks: docs/runbooks/member-cards-2026-12.md.
import { handleShareRequest, SHARE_HOST } from '../../src/lib/share-card';

export const config = { runtime: 'edge' };

// The public ("anon") key, the same one the web app ships with: it can only read what visitors can.
const ANON_KEY =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imd3bXlndGhhbnl5Y3ZleXFxc3ByIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NDY3NTAxMjUsImV4cCI6MjA2MjMyNjEyNX0.zrL5sYy8LE4ErMRL-W-yuZZR10EYyrgIS9Kj-EfUw80';

const ROBOTS = '# Link previews need these pages readable; each one also says noindex.\nUser-agent: *\nAllow: /\n';

export default function handler(request: Request): Response | Promise<Response> {
  const url = new URL(request.url);
  const raw = url.searchParams.get('path') ?? url.pathname;
  const path = raw.startsWith('/') ? raw : `/${raw}`;
  if (path === '/robots.txt') return new Response(ROBOTS, { headers: { 'content-type': 'text/plain; charset=utf-8' } });
  return handleShareRequest(new Request(SHARE_HOST + path, { method: request.method }), { fetch, anonKey: ANON_KEY });
}
