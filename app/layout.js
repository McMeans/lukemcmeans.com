import '../styles/globals.css';
import AppearanceProvider from '../components/AppearanceProvider';
import { META_DESCRIPTION } from '../content/agentNote';
import { BOOT_SCRIPT } from '../lib/theme';

export const metadata = {
  title: 'Luke McMeans',
  description: META_DESCRIPTION,
};

export const viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
};

export default function RootLayout({ children }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: BOOT_SCRIPT }} />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link rel="alternate" type="text/plain" href="/llms.txt" title="Summary for AI agents" />
      </head>
      <body>
        <AppearanceProvider>{children}</AppearanceProvider>
      </body>
    </html>
  );
}
