'use client';

import { useEffect, useState } from 'react';
import { Wifi } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Separator } from '@/components/ui/separator';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { PasswordInput } from '@/components/ui/password-input';
import { useHotelSettings, useUpdateHotelSettings } from '@/hooks/useHotelCheckin';
import { useBillingSettings } from '@/hooks/usePharmacies';
import { HOLD_MAX, TERMS_MAX, WIFI_LIMITS } from '@/constants/hotel-checkin';
import type { HotelSettings } from '@/services/hotel-checkin.service';

type Key = 'requireId' | 'requireCard' | 'requireVehicle' | 'requireSignature';

const ROWS: { key: Key; label: string; detail: string }[] = [
  {
    key: 'requireId',
    label: "Driver's license or photo ID",
    detail: 'Scan it when none is on file or it has expired. Staff then verify it on the guest’s record.',
  },
  {
    key: 'requireCard',
    label: 'Card for incidentals',
    detail: 'The guest agrees to a hold on their card. The front desk takes the card on its own terminal and records only the brand and last 4 digits — no card number is ever typed or stored here.',
  },
  {
    key: 'requireVehicle',
    label: 'Car details',
    detail: 'Whether the guest brought a car, and its make, model and license plate.',
  },
  {
    key: 'requireSignature',
    label: 'Signature',
    detail: 'The guest signs the registration card (the wording below) on the screen.',
  },
];

/**
 * What a hotel's check-in asks guests for, and the Wi-Fi details guests are shown at the end. The
 * four choices save as they are switched; the hold, Wi-Fi and wording save with their button.
 */
export function HotelCheckinSettingsCard() {
  const { data, isLoading } = useHotelSettings();
  const save = useUpdateHotelSettings();
  const { data: billing } = useBillingSettings();
  const currency = billing?.currency ?? 'USD';

  const [hold, setHold] = useState('');
  const [network, setNetwork] = useState('');
  const [password, setPassword] = useState('');
  const [note, setNote] = useState('');
  const [terms, setTerms] = useState('');
  const [error, setError] = useState<string | null>(null);

  // Load what is saved; again after each save, so the form shows what the server kept.
  useEffect(() => {
    if (!data?.available) return;
    setHold(data.incidentalsHold != null ? String(data.incidentalsHold) : '');
    setNetwork(data.wifi.network);
    setPassword(data.wifi.password);
    setNote(data.wifi.note);
    setTerms(data.terms);
    setError(null);
  }, [data]);

  if (!isLoading && data && (!data.available || data.kind !== 'hotel')) return null;

  function saveDetails(settings: HotelSettings) {
    const amount = hold.trim();
    if (amount && (!Number.isFinite(Number(amount)) || Number(amount) < 0 || Number(amount) > HOLD_MAX)) {
      setError(`The hold must be an amount between 0 and ${HOLD_MAX.toLocaleString()}.`);
      return;
    }
    if ((password.trim() || note.trim()) && !network.trim()) {
      setError('Enter the Wi-Fi network name guests look for on their phone.');
      return;
    }
    setError(null);
    const wording = terms.trim();
    save.mutate({
      incidentalsHold: amount ? Number(amount) : null,
      wifi: { network: network.trim(), password: password.trim(), note: note.trim() },
      // Unchanged default wording stays the default, so a later default change reaches this hotel.
      terms: !wording || (settings.termsIsDefault && wording === settings.terms.trim()) ? null : wording,
    });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Guest check-in</CardTitle>
        <CardDescription>
          What the self check-in kiosk asks guests for, and the Wi-Fi details they see at the end. The front desk sees anything
          missing on the guest&rsquo;s record.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {ROWS.map((row, i) => (
          <div key={row.key}>
            {i > 0 && <Separator className="mb-4" />}
            <div className="flex items-start justify-between gap-4">
              <div className="space-y-0.5">
                <Label htmlFor={`hotel-${row.key}`}>{row.label}</Label>
                <p className="text-sm text-muted-foreground">{row.detail}</p>
              </div>
              <Switch
                id={`hotel-${row.key}`}
                checked={!!data?.[row.key]}
                disabled={isLoading || save.isPending}
                onCheckedChange={(checked) => save.mutate({ [row.key]: checked })}
              />
            </div>
            {row.key === 'requireId' && (
              <div className="ml-4 mt-3 flex items-start justify-between gap-4 border-l-2 pl-4">
                <div className="space-y-0.5">
                  <Label htmlFor="hotel-readIdBarcode">Read the barcode on US driver&rsquo;s licenses</Label>
                  <p className="text-sm text-muted-foreground">
                    At the front desk only: &ldquo;Scan license barcode&rdquo; and ID photos added there read the barcode on the
                    back of a US driver&rsquo;s license or state ID, so staff confirm with one click instead of typing. The kiosk
                    always takes photos of the front and back, which staff see on the guest&rsquo;s record.
                  </p>
                  <p className="text-xs text-amber-700 dark:text-amber-400">
                    Off unless you turn it on: some states limit reading license barcodes (for example Texas and California).
                    Check your state&rsquo;s rule first.
                  </p>
                </div>
                <Switch
                  id="hotel-readIdBarcode"
                  checked={!!data?.readIdBarcode}
                  disabled={isLoading || save.isPending || !data?.requireId}
                  onCheckedChange={(checked) => save.mutate({ readIdBarcode: checked })}
                />
              </div>
            )}
          </div>
        ))}

        <Separator />

        <div className="space-y-1.5">
          <Label htmlFor="hotel-hold">Incidentals hold <span className="font-normal text-muted-foreground">({currency}, optional)</span></Label>
          <Input id="hotel-hold" type="number" min={0} max={HOLD_MAX} step="0.01" inputMode="decimal" className="max-w-[200px]"
            value={hold} onChange={(e) => setHold(e.target.value)} disabled={isLoading || save.isPending} placeholder="e.g. 150" />
          <p className="text-xs text-muted-foreground">Shown to the guest before they agree. Leave empty to say “a hold” without an amount.</p>
        </div>

        <div className="space-y-3 rounded-lg border p-4">
          <p className="flex items-center gap-2 text-sm font-semibold"><Wifi className="h-4 w-4 text-primary" aria-hidden="true" /> Guest Wi-Fi</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="hotel-wifi-network">Network name</Label>
              <Input id="hotel-wifi-network" maxLength={WIFI_LIMITS.network} autoComplete="off" value={network}
                onChange={(e) => setNetwork(e.target.value)} disabled={isLoading || save.isPending} placeholder="e.g. GrandHotel-Guest" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="hotel-wifi-password">Password <span className="font-normal text-muted-foreground">(empty for an open network)</span></Label>
              <PasswordInput id="hotel-wifi-password" maxLength={WIFI_LIMITS.password} autoComplete="off" value={password}
                onChange={(e) => setPassword(e.target.value)} disabled={isLoading || save.isPending} />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="hotel-wifi-note">Note for guests <span className="font-normal text-muted-foreground">(optional)</span></Label>
            <Input id="hotel-wifi-note" maxLength={WIFI_LIMITS.note} value={note}
              onChange={(e) => setNote(e.target.value)} disabled={isLoading || save.isPending}
              placeholder="e.g. Faster Wi-Fi in rooms: GrandHotel-Premium, ask the front desk." />
          </div>
          <p className="text-xs text-muted-foreground">
            Shown with a scan-to-join QR code when a guest checks in at the kiosk, and on the Front Desk board. Leave the
            network empty to show no Wi-Fi.
          </p>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="hotel-terms">Registration card wording</Label>
          <Textarea id="hotel-terms" rows={5} maxLength={TERMS_MAX} value={terms}
            onChange={(e) => setTerms(e.target.value)} disabled={isLoading || save.isPending} />
          <p className="text-xs text-muted-foreground">
            What the guest agrees to when they sign. Each signature is kept with the exact wording it was given under.
            Empty goes back to the standard wording.
          </p>
        </div>

        {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
        <div className="flex justify-end">
          <Button onClick={() => data && saveDetails(data)} loading={save.isPending} disabled={isLoading || !data}>
            Save hold, Wi-Fi and wording
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
