import { describe, it, expect } from 'vitest';
import {
  QuizQuestionSchema,
  validateQuestions,
  dedupeQuestionOptions,
  stringSimilarity,
  SIMILARITY_THRESHOLD,
} from '@/ai/flows/generate-quiz';
import type { QuizQuestion } from '@/types/quiz';

// Deterministic golden fixture, "recorded" from a model response. It anchors
// the validators against realistic output without any network calls.
const goldenQuestions: QuizQuestion[] = [
  { type: 'standard', question: 'Which organelle is the site of ATP production?', options: ['Mitochondrion', 'Ribosome', 'Golgi apparatus', 'Nucleus'], correctAnswerIndex: 0, topic: 'Cell Biology' },
  { type: 'standard', question: 'What does the R in RICE stand for?', options: ['Rest', 'Run', 'Repeat', 'React'], correctAnswerIndex: 0, topic: 'First Aid' },
  { type: 'standard', question: 'Which blood cells fight infection?', options: ['Red blood cells', 'White blood cells', 'Platelets', 'Plasma cells'], correctAnswerIndex: 1, topic: 'Hematology' },
  { type: 'standard', question: 'Which part of the brain controls balance?', options: ['Cerebellum', 'Cerebrum', 'Brainstem', 'Thalamus'], correctAnswerIndex: 0, topic: 'Neuroscience' },
  { type: 'standard', question: 'What vitamin is produced by sunlight?', options: ['Vitamin A', 'Vitamin D', 'Vitamin C', 'Vitamin E'], correctAnswerIndex: 1, topic: 'Nutrition' },
];

describe('golden fixture, deterministic validators (no network)', () => {
  it('every recorded question conforms to QuizQuestionSchema', () => {
    for (const q of goldenQuestions) {
      expect(QuizQuestionSchema.safeParse(q).success).toBe(true);
    }
  });

  it('has zero near-duplicate options (incl. vs the correct answer)', () => {
    const standard = goldenQuestions.filter((q): q is Extract<QuizQuestion, { type: 'standard' }> => q.type === 'standard');
    for (const q of standard) {
      for (let i = 0; i < q.options.length; i++) {
        for (let j = i + 1; j < q.options.length; j++) {
          expect(stringSimilarity(q.options[i], q.options[j])).toBeLessThanOrEqual(SIMILARITY_THRESHOLD);
        }
        if (i === q.correctAnswerIndex) continue;
        expect(stringSimilarity(q.options[i], q.options[q.correctAnswerIndex])).toBeLessThanOrEqual(SIMILARITY_THRESHOLD);
      }
    }
  });
});

describe('similarity + dedup behavior', () => {
  it('flags near-identical phrasing while keeping genuinely different options distinct', () => {
    expect(stringSimilarity('In 1945', 'In 1945.')).toBeGreaterThan(SIMILARITY_THRESHOLD);
    expect(stringSimilarity('Moby-Dick', 'Moby Dick')).toBeGreaterThan(SIMILARITY_THRESHOLD);
    expect(stringSimilarity('world war II', 'World War II')).toBeGreaterThan(SIMILARITY_THRESHOLD);
    expect(stringSimilarity('Mitochondrion', 'Ribosome')).toBeLessThan(SIMILARITY_THRESHOLD);
  });

  it('keeps distinct options that share a descriptive suffix', () => {
    const kept = dedupeQuestionOptions([
      {
        type: 'standard',
        question: 'Which nursing specialty focuses on children?',
        options: ['Pediatric Nursing', 'Geriatric Nursing', 'Neonatal Nursing', 'Community Health Nursing'],
        correctAnswerIndex: 0,
        topic: 'Nursing',
      },
    ]);

    expect(kept).toHaveLength(1);
  });

  it('drops questions whose distractor duplicates the correct answer', () => {
    const bad: Parameters<typeof dedupeQuestionOptions>[0] = [
      { type: 'standard', question: 'Q?', options: ['Answer A', 'Answer B', 'Answer A'], correctAnswerIndex: 0, topic: 'T' },
      { type: 'standard', question: 'Q2?', options: ['X', 'Y', 'Z'], correctAnswerIndex: 1, topic: 'T' },
    ];
    const kept = dedupeQuestionOptions(bad);
    expect(kept).toHaveLength(1);
    expect(kept[0].question).toBe('Q2?');
  });

  it('validateQuestions drops malformed and duplicate-heavy questions together', () => {
    const raw: Parameters<typeof validateQuestions>[0] = [
      { type: 'standard', question: 'Q1?', options: ['A', 'B', 'C'], correctAnswerIndex: 9, topic: 'T' },
      { type: 'standard', question: 'Q2?', options: ['Same', 'Same', 'Other'], correctAnswerIndex: 0, topic: 'T' },
      { type: 'standard', question: 'Q3?', options: ['Good', 'Better', 'Best'], correctAnswerIndex: 2, topic: 'T' },
    ];
    const valid = validateQuestions(raw, 'test');
    expect(valid).toHaveLength(1);
    expect(valid[0].question).toBe('Q3?');
  });
});
