import type { ReactNode } from 'react';
import { Helmet } from 'react-helmet-async';
import { SITE_DESCRIPTION, SITE_TITLE, SITE_URL, pageTitle, siteUrl } from '@/lib/site-meta';

/**
 * A page's tab title, and what search engines and link previews should say about it. Public pages pass
 * `path` for their canonical address and a `description` of their own; pages behind sign-in pass `noindex`.
 * Members' pages and stores pass both: link previews still name the page, search engines leave it out (Sam,
 * 2026-12-23). Keep their addresses out of robots.txt's Disallow, or crawlers never get to read the noindex.
 *
 * The tags here replace the ones index.html marks data-rh="true" (same tags, so no duplicates). Lovable
 * runs this code for search engines and link previews; anything else reads index.html as it is.
 */
export default function PageMeta({ title, description = SITE_DESCRIPTION, path, noindex, children }: {
  title?: string;
  description?: string;
  path?: string;
  noindex?: boolean;
  children?: ReactNode;
}) {
  const shareTitle = title ? pageTitle(title) : SITE_TITLE;
  return (
    <Helmet>
      <title>{pageTitle(title)}</title>
      <meta name="description" content={description} />
      <meta property="og:url" content={path ? siteUrl(path) : `${SITE_URL}/`} />
      <meta property="og:title" content={shareTitle} />
      <meta property="og:description" content={description} />
      <meta name="twitter:title" content={shareTitle} />
      <meta name="twitter:description" content={description} />
      {path && !noindex && <link rel="canonical" href={siteUrl(path)} />}
      {noindex && <meta name="robots" content="noindex" />}
      {children}
    </Helmet>
  );
}
