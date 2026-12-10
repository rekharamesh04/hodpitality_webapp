import { describe, expect, it } from 'vitest';
import {
  DETAILS_MAX, REASON_MAX, URGENT_SYMPTOMS, YES_NO_QUESTIONS,
  answerProblem, emptyDraft, formatPlainDate, isIntakeDocument, reasonProblem, toAnswers, urgentLabel,
  type QuestionnaireDraft,
} from './intake';

function filled(): QuestionnaireDraft {
  const d = emptyDraft();
  d.reason = '  Fever for three days  ';
  d.answers.symptoms = { has: true, details: ' Fever, cough ' };
  d.answers.conditions = { has: false, details: 'ignored' };
  d.answers.medications = { has: false, details: '' };
  d.answers.allergies = { has: true, details: 'Penicillin' };
  return d;
}

describe('questionnaire answers', () => {
  it('turns a finished form into what the API takes', () => {
    const { answers, problem } = toAnswers(filled());
    expect(problem).toBeUndefined();
    expect(answers).toEqual({
      reason: 'Fever for three days',
      symptoms: { has: true, details: 'Fever, cough' },
      conditions: { has: false },
      medications: { has: false },
      allergies: { has: true, details: 'Penicillin' },
      urgent: [],
    });
  });

  it('keeps urgent symptoms in a fixed order', () => {
    const d = filled();
    d.urgent = ['severe_pain', 'chest_pain'];
    expect(toAnswers(d).answers?.urgent).toEqual(['chest_pain', 'severe_pain']);
  });

  it('asks for the reason first', () => {
    const d = filled();
    d.reason = '   ';
    expect(toAnswers(d)).toEqual({ problem: 'Please tell us the reason for your visit.' });
    expect(reasonProblem('x'.repeat(REASON_MAX + 1))).toMatch(/under 500/);
    expect(reasonProblem('x'.repeat(REASON_MAX))).toBeNull();
  });

  it('needs every question answered, with details for a yes', () => {
    const d = filled();
    d.answers.medications = { has: null, details: '' };
    expect(toAnswers(d).problem).toContain('Please answer yes or no.');
    expect(answerProblem({ has: true, details: '  ' })).toBe('Please tell us a little more.');
    expect(answerProblem({ has: true, details: 'x'.repeat(DETAILS_MAX + 1) })).toMatch(/under 1000/);
    expect(answerProblem({ has: false, details: '' })).toBeNull();
  });

  it('starts empty', () => {
    const d = emptyDraft();
    expect(d.reason).toBe('');
    expect(d.urgent).toEqual([]);
    expect(YES_NO_QUESTIONS.every((q) => d.answers[q.key].has === null)).toBe(true);
  });
});

describe('labels', () => {
  it('names urgent symptoms, and leaves an unknown code as it is', () => {
    expect(urgentLabel('breathing')).toBe('Trouble breathing');
    expect(urgentLabel('something_new')).toBe('something_new');
    expect(new Set(URGENT_SYMPTOMS.map((u) => u.value)).size).toBe(URGENT_SYMPTOMS.length);
  });

  it('recognises the documents check-in files', () => {
    expect(isIntakeDocument('government_id')).toBe(true);
    expect(isIntakeDocument('insurance_card')).toBe(true);
    expect(isIntakeDocument('lab_report')).toBe(false);
    expect(isIntakeDocument(undefined)).toBe(false);
    expect(isIntakeDocument('constructor')).toBe(false);
  });

  it('formats a plain date without shifting it a day', () => {
    expect(formatPlainDate('2027-03-01')).toContain('2027');
    expect(formatPlainDate('2027-03-01')).toMatch(/1/);
    expect(formatPlainDate('not a date')).toBe('');
    expect(formatPlainDate(null)).toBe('');
  });
});
