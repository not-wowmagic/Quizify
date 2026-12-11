// Rubric parsing and judge-prompt construction.

export function parseRubric(markdown, defaultMax = 3) {
  const lines = String(markdown || '').split(/\r?\n/);
  const criteria = [];
  let current = null;
  let inScoring = false;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (/^scoring\s*:/i.test(line)) {
      inScoring = true;
      if (current) {
        criteria.push(current);
        current = null;
      }
      continue;
    }
    if (inScoring) continue;
    const numbered = line.match(/^(\d+)\.\s+(.+)$/);
    if (numbered && !line.startsWith('#')) {
      if (current) criteria.push(current);
      current = { id: Number(numbered[1]), text: numbered[2].trim() };
      continue;
    }
    if (current && line && !line.startsWith('#')) {
      current.text = `${current.text} ${line}`.trim();
    }
  }
  if (current) criteria.push(current);

  let maxPerCriterion = defaultMax;
  const range = markdown.match(/(\d+)\s*[-–]\s*(\d+)\s*per\s+criterion/i);
  if (range) maxPerCriterion = Number(range[2]);
  else {
    const points = markdown.match(/each[^.\n]*?(\d+)\s*points?/i);
    if (points) maxPerCriterion = Number(points[1]);
  }

  if (criteria.length === 0) {
    criteria.push({ id: 1, text: 'Overall correctness and fit for the task.' });
  }
  return {
    criteria,
    maxPerCriterion,
    maxTotal: criteria.length * maxPerCriterion,
    markdown: String(markdown || '').trim(),
  };
}

export function judgePrompt({ task, rubric, diff, maxPerCriterion, criteria }) {
  const n = criteria.length;
  const totalRule = `Scores are integers 0-${maxPerCriterion}. The total must be a number 0-10, computed as round(sum(scores) / ${n * maxPerCriterion} * 10, 1).`;
  return [
    '# Independent code review',
    '',
    'You are grading one candidate implementation against a task statement and a rubric.',
    'You have no repository access and must judge only from this document.',
    'Do not reward volume, comments, or explanation. Grade the diff.',
    '',
    '## Task statement',
    '',
    task.trim(),
    '',
    '## Rubric',
    '',
    rubric.markdown,
    '',
    `## Scoring instructions`,
    '',
    `There are exactly ${n} criteria, numbered 1 to ${n}.`,
    totalRule,
    'Give one short rationale per criterion. A score of 0 means absent or wrong; the maximum means fully correct and idiomatic.',
    '',
    '## Blinded diff',
    '',
    '<diff>',
    diff.trimEnd(),
    '</diff>',
    '',
    '## Required response',
    '',
    'Return ONLY one JSON object, with no markdown fence and no prose before or after:',
    '',
    '{"criteria":[{"id":1,"score":0,"rationale":"one line"}],"total":0,"summary":"one line"}',
    '',
    `The criteria array must contain exactly ${n} entries with ids 1..${n}.`,
  ].join('\n');
}
