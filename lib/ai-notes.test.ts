import { describe, expect, it } from 'vitest';
import {
  clock, confidencePct, downsample, floatTo16BitPcm, isLowConfidence, isPending, level, noteToText, sectionTitle,
} from './ai-notes';

describe('AI notes audio', () => {
  it('averages 48 kHz down to 16 kHz', () => {
    const input = Float32Array.from([0.3, 0.3, 0.3, -0.6, -0.6, -0.6, 0.9]);
    const out = downsample(input, 48000);
    expect(out.length).toBe(2);
    expect(out[0]).toBeCloseTo(0.3);
    expect(out[1]).toBeCloseTo(-0.6);
    expect(downsample(input, 16000)).toBe(input);
    expect(() => downsample(input, 8000)).toThrow();
  });

  it('handles 44.1 kHz too', () => {
    const out = downsample(new Float32Array(44100).fill(0.5), 44100);
    expect(out.length).toBe(16000);
    expect(out[15999]).toBeCloseTo(0.5);
  });

  it('turns samples into 16-bit integers, clipping anything too loud', () => {
    expect(Array.from(floatTo16BitPcm(Float32Array.from([0, 1, -1, 2, -2, 0.5])))).toEqual([0, 32767, -32768, 32767, -32768, 16384]);
  });

  it('measures loudness for the meter', () => {
    expect(level(new Float32Array(10))).toBe(0);
    expect(level(new Float32Array(10).fill(1))).toBe(1);
    expect(level(new Float32Array(0))).toBe(0);
  });
});

describe('AI notes text', () => {
  it('writes the draft as plain notes', () => {
    expect(sectionTitle('HISTORY_OF_PRESENT_ILLNESS')).toBe('History of present illness');
    expect(noteToText([
      { section: 'SUBJECTIVE', lines: ['Sore throat', 'REVIEW_OF_SYSTEMS', 'HEENT: sore throat'] },
      { section: 'ASSESSMENT', lines: ['1. Viral URI'] },
    ])).toBe('Subjective:\nSore throat\nReview of systems:\nHEENT: sore throat\n\nAssessment:\n1. Viral URI');
    expect(noteToText([])).toBe('');
  });

  it('labels codes and states', () => {
    const code = { system: 'ICD10', code: 'J06.9', description: '', confidence: 0.92, evidence: [] };
    expect(confidencePct(code)).toBe(92);
    expect(isLowConfidence(code)).toBe(false);
    expect(isLowConfidence({ ...code, confidence: 0.15 })).toBe(true);
    expect(isPending('processing')).toBe(true);
    expect(isPending('ready')).toBe(false);
    expect(clock(65)).toBe('1:05');
    expect(clock(-1)).toBe('0:00');
  });
});
