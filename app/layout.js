import localFont from 'next/font/local';
import '../styles/globals.css';
import { META_DESCRIPTION } from '../content/agentNote';
import { IDENTITY, SITE_URL } from '../content/home';

const publicSans = localFont({
  src: '../public/fonts/PublicSans.woff2',
  weight: '100 900',
  display: 'swap',
  variable: '--font-public',
});

export const metadata = {
  metadataBase: new URL(SITE_URL),
  title: IDENTITY.name,
  description: META_DESCRIPTION,
  openGraph: { type: 'website', siteName: IDENTITY.name },
  twitter: { card: 'summary_large_image' },
};

export const viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
};

export default function RootLayout({ children }) {
  return (
    <html lang="en" className={publicSans.variable} suppressHydrationWarning>
      <head>
        <link rel="alternate" type="text/plain" href="/llms.txt" title="Summary for AI agents" />
      </head>
      {/* Browser extensions add attributes here before React starts */}
      <body suppressHydrationWarning>{children}</body>
    </html>
  );
}
