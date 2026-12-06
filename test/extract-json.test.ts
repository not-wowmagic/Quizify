import { describe, it, expect } from 'vitest';
import { extractJSON } from '@/ai/llm';

describe('extractJSON', () => {
  it('parses objects and arrays, including JSON embedded in prose', () => {
    expect(extractJSON('{"a": 1}')).toEqual({ a: 1 });
    expect(extractJSON('[1, 2, 3]')).toEqual([1, 2, 3]);
    const prose = 'Here is your quiz:\n\n```json\n{"questions": [{"q": "What?"}]}\n```\n\nGood luck!';
    expect(extractJSON(prose)).toEqual({ questions: [{ q: 'What?' }] });
  });

  it('handles nested braces and escaped quotes inside strings', () => {
    const nested = '{"text": "a {nested} brace", "n": {"deep": [1, {"x": "}"}]}}';
    expect(extractJSON(nested)).toEqual({ text: 'a {nested} brace', n: { deep: [1, { x: '}' }] } });
    const escaped = '{"msg": "say \\"hi\\" \\\\ now"}';
    expect(extractJSON(escaped)).toEqual({ msg: 'say "hi" \\ now' });
  });

  it('throws when no balanced JSON structure exists', () => {
    expect(() => extractJSON('no json here at all')).toThrow();
    expect(() => extractJSON('{"a": 1')).toThrow();
  });
});
