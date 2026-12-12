'use client';

import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Wifi } from 'lucide-react';
import { wifiQrText, type WifiDetails } from '@/constants/hotel-checkin';
import { cn } from '@/lib/utils';

/**
 * The hotel's guest Wi-Fi: network, password, the hotel's note, and a QR code a phone camera joins
 * with. Renders nothing when the hotel has not set a network (Settings → Guest check-in).
 */
export function WifiPanel({ wifi, large = false, className }: { wifi?: WifiDetails | null; large?: boolean; className?: string }) {
  const text = wifiQrText(wifi);
  const [qr, setQr] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setQr(null);
    if (!text) return;
    QRCode.toDataURL(text, { errorCorrectionLevel: 'M', margin: 1, width: large ? 220 : 140 })
      .then((url) => { if (!cancelled) setQr(url); })
      .catch(() => { /* the network and password are still shown as text */ });
    return () => { cancelled = true; };
  }, [text, large]);

  if (!wifi?.network) return null;

  return (
    <div className={cn('flex w-full items-center gap-5 rounded-2xl border bg-muted/40 text-left', large ? 'p-6' : 'p-4', className)}>
      <div className="min-w-0 flex-1 space-y-2">
        <p className={cn('flex items-center gap-2 font-semibold', large ? 'text-xl' : 'text-sm')}>
          <Wifi className={cn('shrink-0 text-primary', large ? 'h-6 w-6' : 'h-4 w-4')} aria-hidden="true" /> Guest Wi-Fi
        </p>
        <dl className={cn('grid grid-cols-[auto_1fr] gap-x-3 gap-y-1', large ? 'text-xl' : 'text-sm')}>
          <dt className="text-muted-foreground">Network</dt>
          <dd className="break-all font-semibold">{wifi.network}</dd>
          <dt className="text-muted-foreground">Password</dt>
          <dd className="break-all font-mono font-semibold">{wifi.password || 'None needed'}</dd>
        </dl>
        {wifi.note && <p className={cn('text-muted-foreground', large ? 'text-base' : 'text-xs')}>{wifi.note}</p>}
      </div>
      {qr && (
        <div className="shrink-0 text-center">
          {/* eslint-disable-next-line @next/next/no-img-element -- a QR code drawn here, as a data URL */}
          <img src={qr} alt="QR code to join the guest Wi-Fi" className={cn('rounded-lg bg-white p-1', large ? 'h-40 w-40' : 'h-24 w-24')} />
          <p className={cn('mt-1 text-muted-foreground', large ? 'text-sm' : 'text-[11px]')}>Scan to join</p>
        </div>
      )}
    </div>
  );
}
