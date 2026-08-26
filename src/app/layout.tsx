import type { Metadata, Viewport } from 'next';
import './globals.css';
import { Providers } from '@/components/Providers';

export const metadata: Metadata = {
  metadataBase: new URL('https://www.mcidocs.xyz'),
  title: {
    default: 'MCI Carta',
    template: '%s | MCI Carta',
  },
  description: 'MCI document development and management',
  applicationName: 'MCI Carta',
  openGraph: {
    title: 'MCI Carta',
    description: 'MCI document development and management',
    url: 'https://www.mcidocs.xyz',
    siteName: 'MCI Carta',
    type: 'website',
  },
  twitter: {
    card: 'summary',
    title: 'MCI Carta',
    description: 'MCI document development and management',
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 5,
  viewportFit: 'cover',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body className="min-h-screen antialiased">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
