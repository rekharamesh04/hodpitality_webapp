import { Phone } from 'lucide-react';

/** Marks an appointment the Phone AI test line booked (TEMPORARY, see lib/phone-ai.ts). */
export function PhoneAiChip() {
  return (
    <span
      title="Booked by the Phone AI test line"
      className="inline-flex shrink-0 items-center gap-0.5 rounded-full border border-info/30 bg-info/10 px-1.5 py-0 text-[10px] font-semibold leading-tight text-info"
    >
      <Phone className="h-2.5 w-2.5" aria-hidden="true" />
      AI
    </span>
  );
}
