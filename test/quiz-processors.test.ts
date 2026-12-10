import { describe, it, expect } from 'vitest';
import { processQuiz, quizHelpers } from '@/lib/quiz-processors';
import type { QuizQuestion, StandardQuestion } from '@/types/quiz';

describe('processQuiz', () => {
  it('preserves every question, remaps the correct answer, and reorders the question array', () => {
    const questions: StandardQuestion[] = Array.from({ length: 12 }, (_, i) => ({
      type: 'standard',
      question: `Question ${i}?`,
      options: ['A', 'B', 'C', 'D'],
      correctAnswerIndex: i % 4,
    }));

    const quiz = processQuiz({ questions });

    expect(quiz.questions).toHaveLength(12);

    // The correct option text must match the original correct option text,
    // regardless of where it was shuffled to (question order is shuffled too,
    // so match by question text, not index).
    const original = new Map(questions.map(q => [q.question, q.options[q.correctAnswerIndex]]));
    quiz.questions.forEach((q) => {
      if (q.type === 'standard') {
        expect(q.options[q.correctAnswerIndex]).toBe(original.get(q.question));
        expect(q.correctAnswerIndex).toBeGreaterThanOrEqual(0);
        expect(q.correctAnswerIndex).toBeLessThan(q.options.length);
      }
    });

    // Regression guard for the "Practice Missed" bug: the processed quiz
    // shuffles the question array, so a raw-array index must not be used to
    // look up the question a user answered at a given processed position.
    let reorderedAtLeastOnce = false;
    for (let round = 0; round < 20 && !reorderedAtLeastOnce; round++) {
      const processed = processQuiz({ questions });
      reorderedAtLeastOnce = processed.questions.some((q, i) => q !== questions[i]);
    }
    expect(reorderedAtLeastOnce).toBe(true);
  });

  it('does not shuffle true/false questions', () => {
    const questions: QuizQuestion[] = [
      {
        type: 'standard',
        question: 'Water boils at 100°C?',
        options: ['True', 'False'],
        correctAnswerIndex: 0,
      },
    ];

    const quiz = processQuiz({ questions });
    const q = quiz.questions[0];
    if (q.type === 'standard') {
      expect(q.options).toEqual(['True', 'False']);
      expect(q.correctAnswerIndex).toBe(0);
    }
  });

  it('shuffles matching response columns into a permutation', () => {
    const questions: QuizQuestion[] = [
      {
        type: 'matching',
        question: 'Match terms.',
        pairs: [
          { premise: 'A', response: '1' },
          { premise: 'B', response: '2' },
          { premise: 'C', response: '3' },
          { premise: 'D', response: '4' },
          { premise: 'E', response: '5' },
        ],
      },
    ];

    const quiz = processQuiz({ questions });
    const q = quiz.questions[0];
    if (q.type === 'matching' && q.shuffledResponseIndices) {
      const indices = [...q.shuffledResponseIndices].sort((a, b) => a - b);
      expect(indices).toEqual([0, 1, 2, 3, 4]);
      expect(new Set(q.shuffledResponseIndices).size).toBe(5);
    }
  });
});

describe('quizHelpers', () => {
  it('validates input length and question count bounds', () => {
    expect(quizHelpers.isValidInput('x'.repeat(100), 10)).toBe(true);
    expect(quizHelpers.isValidInput('short', 10)).toBe(false);
    expect(quizHelpers.isValidInput('x'.repeat(100), 0)).toBe(false);
    expect(quizHelpers.isValidInput('x'.repeat(100), 51)).toBe(false);
    expect(quizHelpers.isValidInput('x'.repeat(100), '')).toBe(false);
  });
});
