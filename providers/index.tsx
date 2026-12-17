'use client';

import { ThemeProvider } from './theme-provider';
import { QueryProvider } from './query-provider';
import { PopupHost } from '@/components/ui/popup';
import { MotionConfig } from 'framer-motion';

/** `nonce`: this response's CSP script nonce, for the theme script next-themes writes inline. */
export function Providers({ children, nonce }: { children: React.ReactNode; nonce?: string }) {
  return (
    <ThemeProvider
      nonce={nonce}
      attribute="class"
      defaultTheme="light"
      enableSystem
      disableTransitionOnChange
    >
      <QueryProvider>
        {/* Honour the OS "reduce motion" setting for every framer-motion animation. */}
        <MotionConfig reducedMotion="user">
          {children}
          {/* Every app message (success, failure, warning, info) surfaces here as a modal popup. */}
          <PopupHost />
        </MotionConfig>
      </QueryProvider>
    </ThemeProvider>
  );
}
