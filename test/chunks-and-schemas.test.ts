import { describe, it, expect } from 'vitest';
import {
  splitTextIntoChunks,
  computeChunkSize,
  GenerateQuizInputSchema,
  QUIZ_GENERATION_DEADLINE_MS,
} from '@/ai/flows/generate-quiz';

describe('splitTextIntoChunks', () => {
  it('splits long text into chunks within the max length and preserves content', () => {
    const text = Array.from({ length: 50 }, (_, i) => `Sentence number ${i} with some padding words.`).join(' ');
    const chunks = splitTextIntoChunks(text, 500);
    expect(chunks.length).toBeGreaterThan(1);
    for (const chunk of chunks) {
      expect(chunk.length).toBeLessThanOrEqual(500);
      expect(chunk.trim().length).toBeGreaterThan(0);
    }
    const joined = chunks.join(' ');
    expect(joined.replace(/\s+/g, ' ')).toBe(text.replace(/\s+/g, ' '));
  });

  it('hard-splits a single sentence longer than max length', () => {
    const longSentence = 'word '.repeat(1000).trim();
    const chunks = splitTextIntoChunks(longSentence, 300);
    expect(chunks.length).toBeGreaterThan(1);
    for (const chunk of chunks) {
      expect(chunk.length).toBeLessThanOrEqual(300);
    }
  });

  it('handles text without sentence punctuation', () => {
    const chunks = splitTextIntoChunks('one two three four five');
    expect(chunks.length).toBeGreaterThanOrEqual(1);
    expect(chunks.join(' ')).toBe('one two three four five');
  });
});

describe('computeChunkSize (adaptive chunking)', () => {
  it('keeps chunks between the minimum floor and the prompt cap', () => {
    const text = Array.from({ length: 2200 }, (_, i) => `Sentence ${i} about study material with enough words.`).join(' ');
    const chunkSize = computeChunkSize(text.length, 10);
    const chunks = splitTextIntoChunks(text, chunkSize);

    expect(computeChunkSize(5_000, 10)).toBe(8000);
    expect(computeChunkSize(100_000, 50)).toBeGreaterThanOrEqual(8000);
    expect(computeChunkSize(100_000, 50)).toBeLessThanOrEqual(16_000);
    expect(computeChunkSize(100_000, 50)).toBeLessThan(computeChunkSize(100_000, 10));
    expect(chunks.length).toBeLessThanOrEqual(Math.ceil(text.length / chunkSize) + 1);
    for (const chunk of chunks) {
      expect(chunk.length).toBeLessThanOrEqual(chunkSize);
    }
  });
});

describe('GenerateQuizInputSchema (strict input validation)', () => {
  const validInput = {
    lectureText: 'x'.repeat(150),
    numQuestions: 10,
    difficulty: 'medium',
    questionType: 'mixed',
  };

  it('defaults language to English, trims an explicit language, and rejects empty/overlong ones', () => {
    expect(GenerateQuizInputSchema.strict().parse(validInput).language).toBe('English');
    expect(GenerateQuizInputSchema.strict().parse({ ...validInput, language: '  Español  ' }).language).toBe('Español');
    expect(GenerateQuizInputSchema.strict().safeParse({ ...validInput, language: '  ' }).success).toBe(false);
    expect(GenerateQuizInputSchema.strict().safeParse({ ...validInput, language: 'x'.repeat(51) }).success).toBe(false);
  });

  it('trims lectureText and enforces the 100-char minimum', () => {
    const tooShort = GenerateQuizInputSchema.strict().safeParse({ ...validInput, lectureText: '   short   ' });
    expect(tooShort.success).toBe(false);
    const trimmed = GenerateQuizInputSchema.strict().parse({ ...validInput, lectureText: '  ' + 'x'.repeat(150) + '  ' });
    expect(trimmed.lectureText.startsWith(' ')).toBe(false);
    expect(trimmed.lectureText.length).toBe(150);
  });

  it('rejects out-of-range question counts', () => {
    expect(GenerateQuizInputSchema.strict().safeParse({ ...validInput, numQuestions: 0 }).success).toBe(false);
    expect(GenerateQuizInputSchema.strict().safeParse({ ...validInput, numQuestions: 51 }).success).toBe(false);
    expect(GenerateQuizInputSchema.strict().safeParse({ ...validInput, numQuestions: 2.5 }).success).toBe(false);
  });

  it('rejects invalid enum values', () => {
    expect(GenerateQuizInputSchema.strict().safeParse({ ...validInput, difficulty: 'extreme' }).success).toBe(false);
    expect(GenerateQuizInputSchema.strict().safeParse({ ...validInput, questionType: '<script>' }).success).toBe(false);
  });

  it('keeps the generation deadline below Netlify’s 60-second function ceiling', () => {
    expect(QUIZ_GENERATION_DEADLINE_MS).toBeLessThan(60_000);
  });
});
