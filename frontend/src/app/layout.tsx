import type { Metadata } from 'next';
import './globals.css';
import { AuthProvider } from '@/lib/auth-context';
import { SoftphoneProvider } from '@/components/softphone/softphone-context';

export const metadata: Metadata = {
  title: 'Augnexis Cloud Connect — Enterprise Cloud Telephony & IVR',
  description: 'Self-hosted Asterisk Cloud Telephony, WebRTC Softphone, Visual IVR, and ACD Platform',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="dark" suppressHydrationWarning>
      <body>
        <AuthProvider>
          <SoftphoneProvider>{children}</SoftphoneProvider>
        </AuthProvider>
      </body>
    </html>
  );
}
