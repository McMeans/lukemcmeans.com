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
        {/* Safari soft-focus kernels for Channel/Retro; see "Safari blur" in globals.css. */}
        <svg width="0" height="0" aria-hidden="true" focusable="false" style={{ position: 'absolute' }}>
          <filter id="lm-soft-wii" x="0" y="0" width="1" height="1" colorInterpolationFilters="sRGB">
            <feConvolveMatrix order="5" divisor="1" edgeMode="duplicate" kernelMatrix="0.00027 0.00364 0.00864 0.00364 0.00027 0.00364 0.04883 0.11604 0.04883 0.00364 0.00864 0.11604 0.27577 0.11604 0.00864 0.00364 0.04883 0.11604 0.04883 0.00364 0.00027 0.00364 0.00864 0.00364 0.00027" />
          </filter>
          <filter id="lm-soft-mac" x="0" y="0" width="1" height="1" colorInterpolationFilters="sRGB">
            <feConvolveMatrix order="5" divisor="1" edgeMode="duplicate" kernelMatrix="0.00078 0.00655 0.01329 0.00655 0.00078 0.00655 0.05485 0.11141 0.05485 0.00655 0.01329 0.11141 0.22629 0.11141 0.01329 0.00655 0.05485 0.11141 0.05485 0.00655 0.00078 0.00655 0.01329 0.00655 0.00078" />
          </filter>
        </svg>
        <AppearanceProvider>{children}</AppearanceProvider>
      </body>
    </html>
  );
}
