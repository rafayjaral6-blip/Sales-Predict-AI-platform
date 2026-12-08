import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'SalesPredict AI | Understand Your Sales. Predict Your Future. Grow Smarter.',
  description:
    'AI-powered Sales and Business Prediction Platform for historical analytics, time-series revenue forecasting, product demand prediction, RFM customer segmentation, and executive reporting.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-slate-50 font-sans text-slate-900 antialiased selection:bg-blue-600/20 selection:text-blue-900">
        {children}
      </body>
    </html>
  );
}
