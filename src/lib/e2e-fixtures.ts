/**
 * Deterministic AI fixtures shared by the Playwright mock (src/ai/llm.ts) and
 * the browser-test helpers (test/e2e/helpers.ts).
 *
 * Keeping one source prevents the helper answer key from drifting away from
 * what mockLLM actually returns. This module is plain data: no Node APIs, no
 * `server-only`, so both the server mock and the Playwright process can import it.
 */

export interface MockStandardQuestion {
  question: string;
  options: string[];
  correctAnswerIndex: number;
  topic: string;
  supportingText?: string;
}

export interface MockMatchingQuestion {
  question: string;
  pairs: Array<{ premise: string; response: string }>;
  topic: string;
}

export const MOCK_STANDARD: MockStandardQuestion[] = [
  {
    question: 'Which organelle is responsible for photosynthesis?',
    options: ['Chloroplast', 'Mitochondria', 'Nucleus', 'Ribosome'],
    correctAnswerIndex: 0,
    topic: 'PhotosynthesisOverview',
    supportingText: 'Photosynthesis occurs in the chloroplast.',
  },
  {
    question: 'What is the main pigment that captures light energy in plants?',
    options: ['Chlorophyll', 'Melanin', 'Hemoglobin', 'Carotene'],
    correctAnswerIndex: 0,
    topic: 'Light-DependentReactions',
  },
  {
    question: 'The Calvin cycle produces which molecule?',
    options: ['Glucose', 'ATP only', 'Oxygen', 'Water'],
    correctAnswerIndex: 0,
    topic: 'CalvinCycle',
  },
  {
    question: 'True or False: Photosynthesis converts light energy into chemical energy.',
    options: ['True', 'False'],
    correctAnswerIndex: 0,
    topic: 'EnergyConversion',
  },
  {
    question: 'Which gas do plants absorb from the atmosphere for photosynthesis?',
    options: ['Carbon dioxide', 'Oxygen', 'Nitrogen', 'Helium'],
    correctAnswerIndex: 0,
    topic: 'GasExchange',
  },
  {
    question: 'Where do the light-dependent reactions take place?',
    options: ['Thylakoid membrane', 'Stroma', 'Cytoplasm', 'Cell wall'],
    correctAnswerIndex: 0,
    topic: 'Light-DependentReactions',
  },
  {
    question: 'Which molecule carries energy from the light reactions to the Calvin cycle?',
    options: ['ATP and NADPH', 'Glucose and O2', 'Water and CO2', 'Ribulose and starch'],
    correctAnswerIndex: 0,
    topic: 'CalvinCycle',
  },
  {
    question: 'What happens to oxygen produced during photosynthesis?',
    options: ['Released as a byproduct', 'Stored in the vacuole', 'Used to make glucose', 'Converted to carbon dioxide'],
    correctAnswerIndex: 0,
    topic: 'GasExchange',
  },
];

export const MOCK_MATCHING: MockMatchingQuestion = {
  question: 'Match each stage of photosynthesis with its location:',
  pairs: [
    { premise: 'Light-dependent reactions', response: 'Thylakoid membrane' },
    { premise: 'Calvin cycle', response: 'Stroma' },
    { premise: 'Water splitting', response: 'Photosystem II' },
    { premise: 'Glucose synthesis', response: 'RuBisCO' },
  ],
  topic: 'PhotosynthesisOverview',
};

/** Question text to the correct option text, derived from MOCK_STANDARD. */
export const STANDARD_ANSWERS: Record<string, string> = Object.fromEntries(
  MOCK_STANDARD.map((item): [string, string] => [
    item.question,
    item.options[item.correctAnswerIndex],
  ]),
);

/** Premise to correct response, derived from MOCK_MATCHING. */
export const MATCHING_PAIRS: Array<[string, string]> = MOCK_MATCHING.pairs.map(
  (pair): [string, string] => [pair.premise, pair.response],
);
