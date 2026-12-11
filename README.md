# Quizify - Turn Any Notes into a Quiz in Seconds

[![CI](https://github.com/not-wowmagic/Quizify/actions/workflows/ci.yml/badge.svg?branch=master)](https://github.com/not-wowmagic/Quizify/actions/workflows/ci.yml)

Stop re-reading. Start remembering. Quizify turns study material into interactive quizzes powered by AI.

## What it is

Upload a PDF or DOCX, paste lecture notes, load a URL, or scan a page. Quizify generates multiple choice, matching, true/false, fill-in-the-blank, situational, or mixed questions, with adjustable difficulty, explanations, and a study summary.

History, sharing, and analytics are optional and depend on deployment configuration; exports work locally. Incognito mode leaves no database footprint, and the installable app shell opens offline.

## Run locally

Node 22 or newer. Copy `.env.local.example` to `.env.local`, add an AI key, then run the dev script from `package.json`:

```bash
npm run dev
```

Scripts are listed in `package.json`. Environment variables and defaults are in `.env.local.example`.

## Tips

- Give the model a few paragraphs or a complete section, not a fragment.
- One topic or chapter produces sharper questions than a pile of unrelated notes.
- Mix question formats, and use the tutor when a question blocks you.

## Notice

This project was largely generated with AI. The codebase and documentation were machine-generated.
