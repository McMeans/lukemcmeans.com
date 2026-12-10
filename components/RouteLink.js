'use client';

import Link from 'next/link';
import { useNav } from './SiteChrome';

/* Next <Link> that routes through the shell's view-transition navigate(). */
export default function RouteLink({ href, onClick, ...rest }) {
  const nav = useNav();
  return (
    <Link
      href={href}
      onClick={(e) => {
        onClick?.(e);
        if (e.defaultPrevented || !nav) return;
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
        e.preventDefault();
        nav.navigate(href);
      }}
      {...rest}
    />
  );
}
