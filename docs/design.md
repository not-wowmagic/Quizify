# Quizify design direction

This is the visual contract. Quizify is a focused study tool with its own point of view, not a generic AI dashboard. If a new component does not help a learner read, answer, review, or recover from an interruption, it should not compete for attention.

## North star

Paper in light, ink in dark: clear marks, warm encouragement, small moments of feedback. Never perform "AI magic" through decoration or a wall of uniform rounded containers.

Dial: ENERGY 2 / RHYTHM 2 / MOTION 1

## Visual language

Both modes share one editorial structure: paper sheets, ink borders, hard offset shadows, and a quiet dot-screen canvas. Color is reserved for action, state, and data; do not introduce an accent without an interaction that needs it.

- Treat the page canvas as a desk and cards as paper placed on it.
- Primary sheets get an ink border and a hard offset shadow; secondary cards stay lighter so the hierarchy reads at a glance.
- Surfaces are opaque. Reserve translucency for overlays and transient states; blur must never reduce text contrast.
- The dot screen is the identity motif, a printed study-sheet texture. Keep it quiet enough that question text always wins.

State must be understandable through label, icon, and border, not color alone.

## Typography

Typography does the hierarchy work: strong ink headings, comfortable question text, small uppercase labels only for metadata. No display font, all-caps paragraphs, or arbitrary size jumps. Monospace marks literal labels and exported technical content.

## Layout

The experience is a readable single column, not a marketing hero surrounded by cards. Keep the reading measure around 60 to 72rem and let the question list own the page.

- Setup shows source input first, then question parameters, then the generate action.
- The runner header stays compact; secondary actions move into a More menu on small screens while the question stays primary.
- Preserve the current quiz while regeneration runs, with progress, cancel, and retry in context instead of an empty setup state.
- On mobile, content sizes to its contents. Never give a column child a desktop flex basis that creates a tall empty card.
- Use real links for navigation and buttons for state changes or submissions.

## Component behavior

**Setup** accepts upload, paste, web, and camera sources. Each has one clear next action, and loading distinguishes reading a file from generating a quiz. Cancel is available during generation; failure keeps the input and offers retry.

**Runner** keeps the title, count, format, and language in the header. The active question never disappears while a replacement is generated.

**History** makes destructive intent clear and explains what happened, and what to do next, in empty, loading, error, and filtered states.

**Completion** leads with the result and next useful actions. No celebration icon, emoji, rotating quote, or green halo. Feedback uses text, border, and contrast so it survives without color.

## Motion and accessibility

Motion should reveal a new summary, acknowledge an action, or show asynchronous work. It should never be ambient or transition every property. Accessibility is part of the design, not a final pass: keyboard order, readable focus, touch targets, contrast, and text resizing are design inputs.

## Review

Run the CI gates. For UI work also run `npm run test:e2e`, which carries the accessibility, layout, and metadata checks.
