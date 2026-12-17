'use client';

/**
 * "Connect to call service" — TEMPORARY test button (see lib/phone-ai.ts).
 *
 * Calls the Phone AI test line from the browser: microphone in, the AI's voice out,
 * through Amazon Connect web calling (audio via the Amazon Chime SDK, loaded only
 * when the button is pressed). When the call ends, appointments and patients are
 * refreshed so what the AI saved shows up straight away.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useQueryClient } from '@tanstack/react-query';
import { Loader2, Mic, MicOff, Phone, PhoneOff, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import api from '@/lib/axios';
import { QUERY_KEYS } from '@/constants';
import { useAuthStore } from '@/store/auth-store';
import { useActingTenant } from '@/store/platform-scope-store';
import { PHONE_AI_CALL_URL, callClock, phoneAiCallAvailable } from '@/lib/phone-ai';

type Phase = 'idle' | 'connecting' | 'live' | 'ended' | 'error';

// Only the parts of the Chime session this component uses.
interface CallSession {
  audioVideo: {
    stop(): void;
    realtimeMuteLocalAudio(): void;
    realtimeUnmuteLocalAudio(): boolean;
  };
}

export function PhoneAiCallButton() {
  const tenant = useActingTenant();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [phase, setPhase] = useState<Phase>('idle');
  const [error, setError] = useState('');
  const [muted, setMuted] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const audioRef = useRef<HTMLAudioElement>(null);
  const sessionRef = useRef<CallSession | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const endedRef = useRef(false);

  const release = useCallback(() => {
    try {
      sessionRef.current?.audioVideo.stop();
    } catch {
      // already stopped
    }
    sessionRef.current = null;
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
  }, []);

  const finish = useCallback(() => {
    if (endedRef.current) return;
    endedRef.current = true;
    release();
    setPhase((p) => (p === 'error' ? p : 'ended'));
    // Show whatever the AI saved.
    qc.invalidateQueries({ queryKey: QUERY_KEYS.APPOINTMENTS });
    qc.invalidateQueries({ queryKey: QUERY_KEYS.GUESTS });
    // The call log is written a few seconds after the call ends.
    window.setTimeout(() => qc.invalidateQueries({ queryKey: ['phone-calls'] }), 5000);
  }, [qc, release]);

  // Hang up if the page is left mid-call.
  useEffect(() => release, [release]);

  useEffect(() => {
    if (phase !== 'live') return;
    const id = window.setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => window.clearInterval(id);
  }, [phase]);

  if (!phoneAiCallAvailable(tenant)) return null;

  async function start() {
    setError('');
    setMuted(false);
    setSeconds(0);
    endedRef.current = false;
    setPhase('connecting');
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('This browser cannot use a microphone.');
      streamRef.current = await navigator.mediaDevices.getUserMedia({ audio: true });

      // A cheap signed-in request first, so an expired token is refreshed before we send it on.
      await api.get('/auth/me');
      const token = useAuthStore.getState().token;
      const res = await fetch(PHONE_AI_CALL_URL, { method: 'POST', headers: { Authorization: `Bearer ${token}` } });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || `Could not start the call (${res.status}).`);

      const chime = await import('amazon-chime-sdk-js');
      const logger = new chime.ConsoleLogger('PhoneAI', chime.LogLevel.WARN);
      const config = new chime.MeetingSessionConfiguration(body.connectionData.Meeting, body.connectionData.Attendee);
      const session = new chime.DefaultMeetingSession(config, logger, new chime.DefaultDeviceController(logger));
      sessionRef.current = session;
      await session.audioVideo.startAudioInput(streamRef.current);
      if (audioRef.current) await session.audioVideo.bindAudioElement(audioRef.current);
      session.audioVideo.addObserver({
        audioVideoDidStart: () => setPhase('live'),
        audioVideoDidStop: () => finish(),
      });
      session.audioVideo.start();
    } catch (e) {
      const name = (e as { name?: string })?.name;
      setError(
        name === 'NotAllowedError'
          ? 'Microphone access was blocked. Allow the microphone for this site and try again.'
          : (e as Error)?.message || 'Could not start the call.',
      );
      setPhase('error');
      endedRef.current = true;
      release();
    }
  }

  function toggleMute() {
    const av = sessionRef.current?.audioVideo;
    if (!av) return;
    if (muted) av.realtimeUnmuteLocalAudio();
    else av.realtimeMuteLocalAudio();
    setMuted(!muted);
  }

  const busy = phase === 'connecting' || phase === 'live';

  return (
    <div className="fixed bottom-[calc(5rem+env(safe-area-inset-bottom))] right-4 z-40 md:bottom-6 md:right-6">
      {/* The AI's voice plays through this element. */}
      <audio ref={audioRef} autoPlay className="hidden" />

      {!open ? (
        <Button onClick={() => setOpen(true)} className="rounded-full shadow-lg" size="lg">
          <Phone className="mr-2 h-4 w-4" />
          Connect to call service
          <span className="ml-2 rounded bg-white/20 px-1.5 py-0.5 text-[10px] font-semibold uppercase">Test</span>
        </Button>
      ) : (
        <div className="w-[min(22rem,calc(100vw-2rem))] rounded-xl border bg-card p-4 text-card-foreground shadow-xl">
          <div className="mb-3 flex items-start justify-between gap-2">
            <div>
              <p className="text-sm font-semibold">Phone AI · test line</p>
              <p className="text-xs text-muted-foreground">Books into Zocdoc Test Clinic. Use made-up details.</p>
            </div>
            {!busy && (
              <button
                type="button"
                aria-label="Close"
                onClick={() => { setOpen(false); setPhase('idle'); }}
                className="rounded p-1 text-muted-foreground hover:bg-muted"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          <div className="mb-3 rounded-lg bg-muted/60 px-3 py-2 text-sm" aria-live="polite">
            {phase === 'idle' && 'Press Call, allow the microphone, then talk. Say "book an appointment".'}
            {phase === 'connecting' && (
              <span className="flex items-center gap-2"><Loader2 className="h-4 w-4 animate-spin" /> Connecting…</span>
            )}
            {phase === 'live' && (
              <span className="flex items-center justify-between">
                <span className="flex items-center gap-2">
                  <span className="h-2 w-2 animate-pulse rounded-full bg-green-500" /> On call{muted ? ' · muted' : ''}
                </span>
                <span className="tabular-nums text-muted-foreground">{callClock(seconds)}</span>
              </span>
            )}
            {phase === 'ended' && (
              <span>
                Call ended ({callClock(seconds)}). Calendar and patients refreshed —{' '}
                <Link href="/calendar" className="font-medium underline">open Calendar</Link> or the{' '}
                <Link href="/phone-calls" className="font-medium underline">call log</Link>.
              </span>
            )}
            {phase === 'error' && <span className="text-destructive">{error}</span>}
          </div>

          <div className="flex gap-2">
            {busy ? (
              <>
                <Button variant="outline" className="flex-1" onClick={toggleMute} disabled={phase !== 'live'}>
                  {muted ? <MicOff className="mr-2 h-4 w-4" /> : <Mic className="mr-2 h-4 w-4" />}
                  {muted ? 'Unmute' : 'Mute'}
                </Button>
                <Button variant="destructive" className="flex-1" onClick={finish}>
                  <PhoneOff className="mr-2 h-4 w-4" /> Hang up
                </Button>
              </>
            ) : (
              <Button className="flex-1" onClick={start}>
                <Phone className="mr-2 h-4 w-4" /> {phase === 'idle' ? 'Call' : 'Call again'}
              </Button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
