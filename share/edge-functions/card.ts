// card.unplayed.wtf: member link previews. All the logic is in src/lib/share-card.ts (tested there);
// this file only hands Netlify's request to it. Setup and checks: docs/runbooks/member-cards-2026-12.md.
import { handleShareRequest } from '../../src/lib/share-card.ts';

// The public ("anon") key, the same one the web app ships with: it can only read what visitors can.
const ANON_KEY =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imd3bXlndGhhbnl5Y3ZleXFxc3ByIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NDY3NTAxMjUsImV4cCI6MjA2MjMyNjEyNX0.zrL5sYy8LE4ErMRL-W-yuZZR10EYyrgIS9Kj-EfUw80';

export default (request: Request) => handleShareRequest(request, { fetch, anonKey: ANON_KEY });

export const config = { path: '/*', excludedPath: ['/robots.txt'] };
