import type { Metadata } from 'next'
import './globals.css'

export const metadata: Metadata = {
  title: 'ShortContent.ai - AI-Powered Short Form Content Generator',
  description: 'Transform long videos into engaging short-form content using AI',
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="en">
      <body className="bg-gray-50 min-h-screen">
        <main>{children}</main>
      </body>
    </html>
  )
}