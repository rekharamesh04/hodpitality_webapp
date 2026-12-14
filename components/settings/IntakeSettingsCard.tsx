'use client';

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Separator } from '@/components/ui/separator';
import { Switch } from '@/components/ui/switch';
import { useIntakeSettings, useUpdateIntakeSettings } from '@/hooks/useIntake';
import type { IntakeSettings, IntakeSettingsKey } from '@/services/intake.service';

type Key = IntakeSettingsKey;

const ROWS: { key: Key; label: string; detail: string }[] = [
  {
    key: 'requireId',
    label: 'Government ID',
    detail: "Scan a driver's license, state ID or passport when none is on file or it has expired. Staff then verify it on the patient's record.",
  },
  {
    key: 'readIdBarcode',
    label: "Read the barcode on driver's licenses",
    detail: "At the desk only (the kiosk always takes photos of the ID, which staff see on the record): scanning or adding an ID reads the barcode on the back of a US driver's license or state ID and checks the name and birth date against the record, so staff confirm with one click instead of typing. Only the ID type, expiry, last 4 and state are kept. Patients can ask for a check by hand instead. Some states limit barcode reading: check yours.",
  },
  {
    key: 'fillFromIdBarcode',
    label: "Fill in patient details from a driver's license",
    detail: "At the desk, \"Scan driver's license\" in the patient form fills in the name, date of birth and address from the license's barcode, with a handheld scanner, this computer's camera or a photo. Staff check the details before saving. Unlike the ID check, this keeps what the barcode says. California's law (Civil Code 1798.90.1) limits that to set purposes: switch this off there unless your counsel agrees. Some other states limit it too: check yours.",
  },
  {
    key: 'requireInsurance',
    label: 'Insurance card',
    detail: 'Scan the insurance card, or choose "I do not have insurance". With a card on file the kiosk asks whether it has changed, once a day.',
  },
  {
    key: 'requireQuestionnaire',
    label: 'Medical questionnaire',
    detail: 'Reason for the visit, symptoms, conditions, medications and allergies, at every check-in. The doctor sees the answers in the consultation room.',
  },
];

/**
 * What the reception kiosk asks a patient for before it checks them in. Check-in at the desk is
 * never blocked: the patient's record shows what is missing, and the desk can complete it there.
 */
export function IntakeSettingsCard() {
  const { data, isLoading } = useIntakeSettings();
  const save = useUpdateIntakeSettings();
  if (!isLoading && data && !data.available) return null;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Check-in intake</CardTitle>
        <CardDescription>
          What the reception kiosk asks patients for before it checks them in. The desk sees anything missing on the patient&rsquo;s record.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {ROWS.map((row, i) => (
          <div key={row.key}>
            {i > 0 && <Separator className="mb-4" />}
            <div className="flex items-start justify-between gap-4">
              <div className="space-y-0.5">
                <Label htmlFor={`intake-${row.key}`}>{row.label}</Label>
                <p className="text-sm text-muted-foreground">{row.detail}</p>
              </div>
              <Switch
                id={`intake-${row.key}`}
                checked={!!data?.[row.key as keyof IntakeSettings]}
                disabled={isLoading || save.isPending}
                onCheckedChange={(checked) => save.mutate({ [row.key]: checked })}
              />
            </div>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}
