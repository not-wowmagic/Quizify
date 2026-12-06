import { describe, expect, it } from 'vitest';

import { mockLLM } from '@/ai/llm';
import {
  MATCHING_PAIRS,
  MOCK_MATCHING,
  MOCK_STANDARD,
  STANDARD_ANSWERS,
} from '@/lib/e2e-fixtures';

interface MockedQuestion {
  question: string;
  options?: string[];
  pairs?: Array<{ premise: string; response: string }>;
}

function questionsFrom(response: string): MockedQuestion[] {
  // SAFETY: mockLLM is a local function whose only outputs are JSON strings
  // with a `questions` array; the test asserts the shape it reads below.
  const parsed = JSON.parse(response) as { questions?: MockedQuestion[] };
  expect(Array.isArray(parsed.questions)).toBe(true);
  return parsed.questions ?? [];
}

describe('E2E mock fixtures', () => {
  it('derives the helper answer key from the canonical mock questions', () => {
    expect(Object.keys(STANDARD_ANSWERS)).toEqual(MOCK_STANDARD.map((item) => item.question));
    for (const item of MOCK_STANDARD) {
      expect(STANDARD_ANSWERS[item.question]).toBe(item.options[item.correctAnswerIndex]);
    }
  });

  it('derives the helper matching pairs from the canonical mock matching question', () => {
    expect(MATCHING_PAIRS).toEqual(
      MOCK_MATCHING.pairs.map((pair) => [pair.premise, pair.response]),
    );
  });

  it('serves the canonical standard questions through mockLLM', () => {
    const questions = questionsFrom(
      mockLLM('Generate 4 multiple choice questions about photosynthesis'),
    );
    expect(questions).toHaveLength(4);
    expect(questions).toEqual(MOCK_STANDARD.slice(0, 4));
  });

  it('serves the canonical matching question through mockLLM', () => {
    const questions = questionsFrom(
      mockLLM('Generate 2 matching questions with "pairs" about photosynthesis'),
    );
    expect(questions).toHaveLength(2);
    expect(questions).toEqual([MOCK_MATCHING, MOCK_MATCHING]);
  });

  it('caps the requested count at the same 1..50 bound the mock enforces', () => {
    expect(questionsFrom(mockLLM('Generate 99 questions about photosynthesis'))).toHaveLength(50);
    expect(questionsFrom(mockLLM('Generate 0 questions about photosynthesis'))).toHaveLength(1);
  });
});
