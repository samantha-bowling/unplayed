// card.unplayed.wtf: member link previews, on Deno Deploy (entrypoint: share/deno.ts, no build step).
// All the logic is in src/lib/share-card.ts (tested there); this only hands each request to it.
// Setup and checks: docs/runbooks/member-cards-2026-12.md.
import { handleShareRequest } from '../src/lib/share-card.ts';

// The public ("anon") key, the same one the web app ships with: it can only read what visitors can.
const ANON_KEY =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imd3bXlndGhhbnl5Y3ZleXFxc3ByIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NDY3NTAxMjUsImV4cCI6MjA2MjMyNjEyNX0.zrL5sYy8LE4ErMRL-W-yuZZR10EYyrgIS9Kj-EfUw80';

const ROBOTS = '# Link previews need these pages readable; each one also says noindex.\nUser-agent: *\nAllow: /\n';

Deno.serve((request: Request) => {
  if (new URL(request.url).pathname === '/robots.txt') return new Response(ROBOTS, { headers: { 'content-type': 'text/plain; charset=utf-8' } });
  return handleShareRequest(request, { fetch, anonKey: ANON_KEY });
});
