import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { buildQuizMarkdown } from '@/lib/quiz-export';
import type { Quiz } from '@/types/quiz';

const standard: Quiz = {
  title: 'My Quiz',
  questions: [{ type: 'standard', question: 'What is 2 + 2?', options: ['3', '4', '5'], correctAnswerIndex: 1 }],
};

describe('probe: markdown export', () => {
  it('uses the title with a fallback', () => {
    expect(buildQuizMarkdown(standard).split('\n')[0]).toBe('# My Quiz');
    const untitled: Quiz = { questions: [] };
    expect(buildQuizMarkdown(untitled).split('\n')[0]).toBe('# Study Quiz');
  });

  it('renders a standard question exactly', () => {
    expect(buildQuizMarkdown(standard)).toBe(
      '# My Quiz\n\n## 1. What is 2 + 2?\n\n- **A.** 3\n- **B.** 4\n- **C.** 5\n**Answer:** B. 4',
    );
  });

  it('renders a matching question exactly', () => {
    const quiz: Quiz = {
      title: 'Bio',
      questions: [
        {
          type: 'matching',
          question: 'Match',
          pairs: [
            { premise: 'Photosynthesis', response: 'plants' },
            { premise: 'Respiration', response: 'cells' },
          ],
        },
      ],
    };
    expect(buildQuizMarkdown(quiz)).toBe(
      '# Bio\n\n## 1. Match\n\n- Photosynthesis ↔ plants\n- Respiration ↔ cells\n**Answer key:** 1. Photosynthesis ↔ plants; 2. Respiration ↔ cells',
    );
  });

  it('escapes leading hashes in user content', () => {
    const quiz: Quiz = {
      title: 'T',
      questions: [{ type: 'standard', question: '## Sneaky', options: ['# one'], correctAnswerIndex: 0 }],
    };
    const out = buildQuizMarkdown(quiz);
    const headingLine = out.split('\n').find((line) => line.includes('Sneaky')) ?? '';
    // Escaping just the first hash is valid Markdown and prevents a heading.
    expect(headingLine.startsWith('## 1. \\#')).toBe(true);
    expect(headingLine.startsWith('## 1. #')).toBe(false);
    expect(out).toContain('- **A.** \\# one');
  });

  it('survives an empty question without printing undefined', () => {
    const quiz: Quiz = {
      questions: [{ type: 'standard', question: 'Empty', options: [], correctAnswerIndex: 0 }],
    };
    const out = buildQuizMarkdown(quiz);
    expect(out).toContain('## 1. Empty');
    expect(out).not.toContain('undefined');
  });

  it('separates questions with one blank line and has no trailing newline', () => {
    const out = buildQuizMarkdown({
      title: 'Two',
      questions: [
        { type: 'standard', question: 'One', options: ['a'], correctAnswerIndex: 0 },
        { type: 'standard', question: 'Two', options: ['b'], correctAnswerIndex: 0 },
      ],
    });
    expect(out).toContain('**Answer:** A. a\n\n## 2. Two');
    expect(out.endsWith('\n')).toBe(false);
  });
});

describe('probe: markdown wiring', () => {
  it('adds markdown to the export union and handles it', () => {
    const runner = readFileSync('src/components/quiz/quiz-runner.tsx', 'utf8');
    const client = readFileSync('src/components/quiz-client.tsx', 'utf8');
    expect(runner).toMatch(/'markdown'/);
    expect(client).toMatch(/===\s*'markdown'|case\s+'markdown'/);
    expect(client).toMatch(/\.md/);
    expect(client).toMatch(/text\/markdown/);
  });

  it('adds the markdown menu item', () => {
    const card = readFileSync('src/components/quiz/score-card.tsx', 'utf8');
    expect(card).toMatch(/Markdown \(\.md\)/);
  });
});
