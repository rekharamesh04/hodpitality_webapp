'use client';

import { motion } from 'framer-motion';
import { AppHeader } from '@/components/layout/AppHeader';
import { AppSidebar } from '@/components/layout/AppSidebar';
import { MobileNavDrawer, MobileTabBar } from '@/components/layout/MobileNav';
import { CommandPalette } from '@/components/common/CommandPalette';
import { PhoneAiCallButton } from '@/components/phone-ai/PhoneAiCallButton';
import { Loading } from '@/components/common/Loading';
import { ModuleGate } from '@/components/layout/ModuleGate';
import { useAuthStore } from '@/store';
import { useSyncIdentity } from '@/hooks';
import { isKioskActive } from '@/lib/kiosk-lock';
import { useActingTenant } from '@/store/platform-scope-store';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { SIGNED_OUT_PATH } from '@/lib/session-client';

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const router = useRouter();
  const { isAuthenticated, isLoading } = useAuthStore();
  const tenant = useActingTenant();
  // This device is a reception kiosk: the portal stays shut until staff enter the exit PIN there.
  const kioskLocked = !isLoading && isAuthenticated && isKioskActive(tenant);
  // Picks up a reclassification made while this session was open, so the
  // vocabulary does not stay stale until the next sign-in.
  useSyncIdentity();

  useEffect(() => {
    if (!isLoading && !isAuthenticated) {
      // The signed-out login URL also clears any session cookie left behind (middleware.ts).
      router.push(SIGNED_OUT_PATH);
    } else if (kioskLocked) {
      router.replace('/kiosk');
    }
  }, [isAuthenticated, isLoading, kioskLocked, router]);

  if (isLoading || kioskLocked) return <Loading />;
  if (!isAuthenticated) return null;

  return (
    <div className="min-h-screen bg-background lg:pl-64">
      <AppSidebar />
      <MobileNavDrawer />

      <div className="flex min-h-screen flex-col">
        <AppHeader />
        {/* Bottom padding on phones keeps content clear of the fixed tab bar. */}
        <main className="flex-1 pb-[calc(4.5rem+env(safe-area-inset-bottom))] md:pb-0">
          <motion.div
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.2 }}
            className="mx-auto w-full max-w-[1400px] p-4 sm:p-6 lg:p-8"
          >
            <ModuleGate>{children}</ModuleGate>
          </motion.div>
        </main>
      </div>

      <MobileTabBar />
      <CommandPalette />
      {/* TEMPORARY: Phone AI test call, shown only in the Zocdoc Test Clinic (lib/phone-ai.ts). */}
      <PhoneAiCallButton />
    </div>
  );
}
