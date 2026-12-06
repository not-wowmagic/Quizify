import { describe, it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { readFileSync } from 'node:fs';
import { SessionStats } from '@/components/quiz/session-stats';

describe('probe: session stats', () => {
  it('renders the three stats with rounded accuracy', () => {
    const html = renderToStaticMarkup(
      <SessionStats answered={4} correct={3} bestStreak={5} currentStreak={2} />,
    );
    expect(html).toMatch(/Accuracy/);
    expect(html).toMatch(/75%/);
    expect(html).toMatch(/Current streak/);
    expect(html).toMatch(/Best streak/);
    expect(html).toMatch(/>5</);
    expect(html).toMatch(/>2</);
  });

  it('renders the empty state instead of the stats', () => {
    const html = renderToStaticMarkup(
      <SessionStats answered={0} correct={0} bestStreak={0} currentStreak={0} />,
    );
    expect(html).toContain('Answer questions to see your session stats.');
    expect(html).not.toMatch(/Accuracy/);
  });

  it('has an accessible group name and real text values', () => {
    const html = renderToStaticMarkup(
      <SessionStats answered={1} correct={1} bestStreak={1} currentStreak={1} />,
    );
    expect(html).toMatch(/role="group"/);
    expect(html).toMatch(/aria-label="[^"]+"/);
    expect(html).not.toMatch(/<img/i);
  });

  it('reuses semantic tokens and avoids decorative styling', () => {
    const source = readFileSync('src/components/quiz/session-stats.tsx', 'utf8');
    expect(source).toMatch(/text-muted-foreground|text-foreground|bg-card|bg-background/);
    expect(source).not.toMatch(/gradient|drop-shadow|shadow-\[0_0/);
    expect(source).not.toMatch(/#[0-9a-fA-F]{3,6}\b/);
    expect(source).not.toMatch(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u);
  });
});

describe('probe: score card integration', () => {
  it('takes a stats prop and renders SessionStats', () => {
    const source = readFileSync('src/components/quiz/score-card.tsx', 'utf8');
    expect(source).toMatch(/stats/);
    expect(source).toMatch(/SessionStats/);
  });
});

