import type { ReactNode } from 'react';
import { Helmet } from 'react-helmet-async';
import { pageTitle, siteUrl } from '@/lib/site-meta';

/**
 * A page's tab title, and what search engines should do with it. Public pages pass `path` for their
 * canonical address; pages behind sign-in pass `noindex`. Description and share tags stay site-wide in
 * index.html (link previews never run this code, and repeating them here would only make duplicates).
 */
export default function PageMeta({ title, path, noindex, children }: {
  title?: string;
  path?: string;
  noindex?: boolean;
  children?: ReactNode;
}) {
  return (
    <Helmet>
      <title>{pageTitle(title)}</title>
      {path && !noindex && <link rel="canonical" href={siteUrl(path)} />}
      {noindex && <meta name="robots" content="noindex" />}
      {children}
    </Helmet>
  );
}
