import { describe, expect, it } from 'vitest';
import {
  createGenerationTasks,
  MAX_GENERATION_CHUNK_SIZE,
} from '@/ai/flows/generate-quiz';

const largeStudyText = Array.from(
  { length: 1200 },
  (_, index) => `Section ${index} explains a distinct concept with supporting details and examples.`,
).join(' ');

describe('large-text generation batching', () => {
  it('keeps model prompts bounded while distributing every question across the document', () => {
    const ten = createGenerationTasks(largeStudyText, 10, 10);
    expect(ten).toHaveLength(2);
    expect(ten.reduce((total, task) => total + task.count, 0)).toBe(10);
    expect(ten.every(task => task.chunk.length <= MAX_GENERATION_CHUNK_SIZE)).toBe(true);
    expect(ten[0].chunk).not.toBe(ten[1].chunk);

    const fifty = createGenerationTasks(largeStudyText, 50, 10);
    expect(fifty).toHaveLength(5);
    expect(fifty.reduce((total, task) => total + task.count, 0)).toBe(50);
  });
});
