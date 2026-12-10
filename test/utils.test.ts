import { describe, it, expect } from 'vitest';
import { formatTopicLabel } from '@/lib/utils';

describe('formatTopicLabel', () => {
  it('humanizes AI topic slugs without breaking acronyms, whitespace, or digits', () => {
    const cases: Array<[string | null | undefined, string]> = [
      ['PhotosynthesisOverview', 'Photosynthesis Overview'],
      ['Light-DependentReactions', 'Light-Dependent Reactions'],
      ['PhotosyntheticOrganisms', 'Photosynthetic Organisms'],
      ['Calvin Cycle', 'Calvin Cycle'],
      ['', ''],
      [undefined, ''],
      [null, ''],
      ['   ', ''],
      ['DNA', 'DNA'],
      ['Chloroplasts', 'Chloroplasts'],
      ['  Cell   Division  ', 'Cell Division'],
      ['Cell\tDivision', 'Cell Division'],
      ['USHistory', 'USHistory'],
      ['HTTPRequests', 'HTTPRequests'],
      ['WorldWarII', 'World War II'],
      ['Cellular Respiration', 'Cellular Respiration'],
      ['The French Revolution', 'The French Revolution'],
      ['Chapter12Review', 'Chapter12 Review'],
    ];

    for (const [input, expected] of cases) {
      expect(formatTopicLabel(input)).toBe(expected);
    }
  });
});
