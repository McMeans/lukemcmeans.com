'use client';

import Link from 'next/link';
import { useNavigate } from './NavContext';

/* A link to another part of the site that keeps the island in place. Modified clicks are left to the browser. */
export default function RouteLink({ href, ...rest }) {
  const go = useNavigate();
  const onClick = (e) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    go(href, e.currentTarget);
  };
  return <Link href={href} prefetch={false} scroll={false} onClick={onClick} {...rest} />;
}
