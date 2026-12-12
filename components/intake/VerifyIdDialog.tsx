'use client';

import { useEffect, useState } from 'react';
import { ExternalLink, FileText } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { ID_TYPES, type IdType } from '@/constants/intake';
import { toLocalDateInput } from '@/lib/utils';
import type { IntakeFile } from '@/services/intake.service';

/**
 * Staff verify an ID by looking at it, and at the person in front of them: the photo matches, the
 * name and date of birth match the record, and it has not expired. They record the ID type and the
 * expiry date (so check-in asks again once it expires) and, if they like, the last four characters
 * of the number — never the whole number. When the kiosk read the ID's barcode, its details come
 * filled in, for staff to check against the card.
 */
export function VerifyIdDialog({
  open, onOpenChange, personName, documents, initialType, initialExpiry, initialLast4, isSubmitting, onSubmit,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  personName: string;
  documents: IntakeFile[];
  initialType?: IdType;
  initialExpiry?: string;
  initialLast4?: string;
  isSubmitting?: boolean;
  onSubmit: (input: { idType: IdType; expiresOn: string; idLast4?: string }) => void;
}) {
  const [idType, setIdType] = useState<IdType | ''>('');
  const [expiresOn, setExpiresOn] = useState('');
  const [last4, setLast4] = useState('');
  const [error, setError] = useState<string | null>(null);
  const today = toLocalDateInput();

  useEffect(() => {
    if (!open) return;
    setIdType(initialType ?? '');
    setExpiresOn(initialExpiry && initialExpiry >= today ? initialExpiry : '');
    setLast4(initialLast4 ?? '');
    setError(null);
  }, [open, initialType, initialExpiry, initialLast4, today]);

  function submit() {
    if (!idType) { setError('Choose the type of ID.'); return; }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(expiresOn)) { setError('Enter the expiry date printed on the ID.'); return; }
    if (expiresOn < today) { setError('This ID has expired. Ask for a valid government ID.'); return; }
    const digits = last4.trim();
    if (digits && !/^[A-Za-z0-9]{2,4}$/.test(digits)) { setError('Last 4: up to four letters or digits only.'); return; }
    setError(null);
    onSubmit({ idType, expiresOn, ...(digits ? { idLast4: digits } : {}) });
  }

  return (
    <Dialog open={open} onOpenChange={(v) => !isSubmitting && onOpenChange(v)}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-[640px]">
        <DialogHeader>
          <DialogTitle>Verify ID</DialogTitle>
          <DialogDescription>
            Compare the ID with {personName || 'the person'} in front of you: the photo, the name and the date of birth
            on their record. Verify only an ID that has not expired.
          </DialogDescription>
        </DialogHeader>

        {!documents.length && (
          <p className="rounded-md border border-dashed bg-muted/40 p-3 text-sm text-muted-foreground">
            No photos on file: the details below came from the ID&rsquo;s barcode. Look at the card the person is holding.
          </p>
        )}
        <div className="grid gap-3 sm:grid-cols-2">
          {documents.map((doc) => (
            <a
              key={doc.id}
              href={doc.url}
              target="_blank"
              rel="noopener noreferrer"
              className="group block overflow-hidden rounded-lg border bg-muted"
            >
              {doc.contentType?.startsWith('image/') && doc.url ? (
                // eslint-disable-next-line @next/next/no-img-element -- a short-lived signed link
                <img src={doc.url} alt={`ID, ${doc.side ?? 'side'}`} className="aspect-[4/3] w-full object-contain" />
              ) : (
                <div className="flex aspect-[4/3] w-full flex-col items-center justify-center gap-2 text-sm text-muted-foreground">
                  <FileText className="h-8 w-8" aria-hidden="true" /> {doc.fileName || 'Open file'}
                </div>
              )}
              <p className="flex items-center justify-between px-2 py-1 text-xs capitalize text-muted-foreground">
                {doc.side ?? 'file'} <ExternalLink className="h-3 w-3 opacity-60 group-hover:opacity-100" aria-hidden="true" />
              </p>
            </a>
          ))}
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <div className="space-y-1.5 sm:col-span-3">
            <Label htmlFor="verify-id-type">Type of ID</Label>
            <Select value={idType} onValueChange={(v) => setIdType(v as IdType)} disabled={isSubmitting}>
              <SelectTrigger id="verify-id-type"><SelectValue placeholder="Choose…" /></SelectTrigger>
              <SelectContent>
                {ID_TYPES.map((t) => <SelectItem key={t.value} value={t.value}>{t.label}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="verify-id-expiry">Expiry date</Label>
            <Input id="verify-id-expiry" type="date" min={today} value={expiresOn}
              onChange={(e) => setExpiresOn(e.target.value)} disabled={isSubmitting} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="verify-id-last4">Last 4 <span className="font-normal text-muted-foreground">(optional)</span></Label>
            <Input id="verify-id-last4" inputMode="text" maxLength={4} autoComplete="off" value={last4}
              onChange={(e) => setLast4(e.target.value)} disabled={isSubmitting} placeholder="e.g. 4821" />
          </div>
        </div>
        <p className="text-xs text-muted-foreground">The full ID number is never stored.</p>
        {error && <p className="text-sm text-destructive" role="alert">{error}</p>}

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={isSubmitting}>Cancel</Button>
          <Button onClick={submit} loading={isSubmitting}>Mark as verified</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
