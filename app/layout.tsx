import { Analytics } from '@vercel/analytics/next'
import { Lily_Script_One, Roboto_Slab, Roboto_Flex } from 'next/font/google'
import type { Metadata, Viewport } from 'next'
import './globals.css'

const lilyScript = Lily_Script_One({
  weight: '400',
  subsets: ['latin'],
  variable: '--font-lily-script',
  display: 'swap',
})

const robotoSlab = Roboto_Slab({
  subsets: ['latin'],
  variable: '--font-roboto-slab',
  display: 'swap',
})

const robotoFlex = Roboto_Flex({
  subsets: ['latin'],
  variable: '--font-roboto-flex',
  display: 'swap',
})

export const metadata: Metadata = {
  title: 'Auditeca · Audiolivros sincronizados',
  description: 'Leia e ouça seus audiolivros com sincronização de palavras.',
  icons: {
    icon: [
      { url: '/icons/favicon_io/favicon-32x32.png', sizes: '32x32', type: 'image/png' },
      { url: '/icons/favicon_io/favicon-16x16.png', sizes: '16x16', type: 'image/png' },
      { url: '/icons/favicon_io/android-chrome-192x192.png', sizes: '192x192', type: 'image/png' },
    ],
    shortcut: '/icons/favicon_io/favicon.ico',
    apple: [{ url: '/icons/favicon_io/apple-touch-icon.png', sizes: '180x180', type: 'image/png' }],
  },
  manifest: '/icons/favicon_io/site.webmanifest',
}

export const viewport: Viewport = {
  colorScheme: 'dark',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#0C161C' },
    { media: '(prefers-color-scheme: dark)', color: '#0C161C' },
  ],
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html lang="pt-BR" className={`${lilyScript.variable} ${robotoSlab.variable} ${robotoFlex.variable}`}>
      <body className="antialiased">
        {children}
        {process.env.NODE_ENV === 'production' && <Analytics />}
      </body>
    </html>
  )
}
