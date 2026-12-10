// Parse the `opencode run --format json` event stream.
// The stream is one JSON object per line. Tool parts look like:
//   {"type":"tool_use","part":{"type":"tool","tool":"read","state":{"input":...,"output":...}}}
// Token usage is on step-finish parts.

import path from 'node:path';

function normPath(value) {
  if (typeof value !== 'string' || value.length === 0) return null;
  if (/^https?:\/\//i.test(value)) return value;
  return value.replace(/\\/g, '/');
}

function toRelative(value, worktree) {
  const p = normPath(value);
  if (!p || !worktree) return p;
  if (/^https?:\/\//i.test(p)) return p;
  const root = path.resolve(worktree).replace(/\\/g, '/');
  const candidate = path.isAbsolute(p) ? path.resolve(p).replace(/\\/g, '/') : path.resolve(worktree, p).replace(/\\/g, '/');
  if (candidate.toLowerCase().startsWith(`${root.toLowerCase()}/`)) {
    return candidate.slice(root.length + 1);
  }
  if (candidate.toLowerCase() === root.toLowerCase()) return '.';
  return p;
}

function collectStrings(value, out, depth = 0) {
  if (depth > 8 || value === null || value === undefined) return;
  if (typeof value === 'string') {
    out.push(value);
    return;
  }
  if (Array.isArray(value)) {
    for (const item of value) collectStrings(item, out, depth + 1);
    return;
  }
  if (typeof value === 'object') {
    for (const item of Object.values(value)) collectStrings(item, out, depth + 1);
  }
}

function pathFields(input) {
  const found = [];
  if (!input || typeof input !== 'object') return found;
  const keys = [
    'filePath',
    'filepath',
    'path',
    'file',
    'filename',
    'target',
    'source',
    'directory',
    'dir',
    'cwd',
    'pattern',
  ];
  for (const key of keys) {
    if (typeof input[key] === 'string' && input[key].trim()) {
      found.push({ key, value: input[key].trim() });
    }
    if (Array.isArray(input[key])) {
      for (const item of input[key]) {
        if (typeof item === 'string' && item.trim()) found.push({ key, value: item.trim() });
      }
    }
  }
  if (Array.isArray(input.paths)) {
    for (const item of input.paths) {
      if (typeof item === 'string' && item.trim()) found.push({ key: 'paths', value: item.trim() });
    }
  }
  return found;
}

export function parseTranscript(stdout, options = {}) {
  const { worktree } = options;
  const lines = String(stdout || '').split(/\r?\n/);
  const events = [];
  const parseErrors = [];
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i].trim();
    if (!line) continue;
    try {
      events.push(JSON.parse(line));
    } catch (error) {
      parseErrors.push({ line: i + 1, error: error.message, text: line.slice(0, 500) });
    }
  }

  const toolCalls = [];
  const openedFiles = new Set();
  const readFiles = new Set();
  const editedFiles = new Set();
  const writtenFiles = new Set();
  const searchedPaths = new Set();
  const searchedPatterns = new Set();
  const listedPaths = new Set();
  const commands = [];
  const texts = [];
  const errors = [];
  const sessions = new Set();
  const tokens = { input: 0, output: 0, reasoning: 0, total: 0, cacheRead: 0, cacheWrite: 0 };
  let cost = 0;

  const addPath = (set, value, kind) => {
    const rel = toRelative(value, worktree);
    if (!rel) return;
    if (kind === 'pattern') {
      set.add(rel);
      return;
    }
    set.add(rel);
  };

  for (const event of events) {
    if (!event || typeof event !== 'object') continue;
    if (typeof event.sessionID === 'string') sessions.add(event.sessionID);
    if (event.type === 'error' && event.error) {
      errors.push({
        name: event.error.name || null,
        message: event.error.data && event.error.data.message ? event.error.data.message : null,
        raw: JSON.stringify(event.error).slice(0, 2000),
      });
    }
    const part = event.part;
    if (!part || typeof part !== 'object') continue;

    if (part.type === 'text' && typeof part.text === 'string') {
      texts.push(part.text);
    }

    if (part.type === 'tool') {
      const tool = typeof part.tool === 'string' ? part.tool : 'unknown';
      const state = part.state && typeof part.state === 'object' ? part.state : {};
      const input = state.input && typeof state.input === 'object' ? state.input : {};
      const output = typeof state.output === 'string' ? state.output : '';
      const title = typeof state.title === 'string' ? state.title : null;
      const status = typeof state.status === 'string' ? state.status : null;
      toolCalls.push({
        tool,
        title,
        status,
        input,
        outputPreview: output.length > 1200 ? `${output.slice(0, 1200)}\n[...truncated]` : output,
      });

      const fields = pathFields(input);
      for (const field of fields) {
        const lower = tool.toLowerCase();
        if (lower === 'grep' || lower === 'glob' || lower === 'codegraph' || lower === 'search') {
          if (field.key === 'pattern') addPath(searchedPatterns, field.value, 'pattern');
          else addPath(searchedPaths, field.value);
        } else if (lower === 'list' || lower === 'ls' || lower === 'tree') {
          addPath(listedPaths, field.value);
        } else if (lower === 'read') {
          addPath(openedFiles, field.value);
          addPath(readFiles, field.value);
        } else if (lower === 'write') {
          addPath(openedFiles, field.value);
          addPath(writtenFiles, field.value);
          addPath(editedFiles, field.value);
        } else if (lower === 'edit' || lower === 'patch' || lower === 'multiedit' || lower === 'apply_patch') {
          addPath(openedFiles, field.value);
          addPath(editedFiles, field.value);
        } else {
          addPath(openedFiles, field.value);
        }
      }
      if (typeof input.command === 'string') {
        commands.push({ tool, command: input.command, description: input.description || null });
      }
    }

    if (part.type === 'step-finish' && part.tokens) {
      const t = part.tokens;
      tokens.input += Number(t.input || 0);
      tokens.output += Number(t.output || 0);
      tokens.reasoning += Number(t.reasoning || 0);
      if (t.cache) {
        tokens.cacheRead += Number(t.cache.read || 0);
        tokens.cacheWrite += Number(t.cache.write || 0);
      }
      cost += Number(event.cost || part.cost || 0);
    }
  }

  const allText = texts.join('\n');
  const toolOutputText = toolCalls.map((t) => `${JSON.stringify(t.input)}\n${t.outputPreview}`).join('\n');
  const corpus = `${allText}\n${toolOutputText}`;
  tokens.total = tokens.input + tokens.output + tokens.reasoning;

  const mentionPatterns = [
    ['.omo', /\.omo\b/g],
    ['TESTING.md', /\bTESTING\.md\b/g],
    ['README.md', /\bREADME\.md\b/g],
    ['SECURITY.md', /\bSECURITY\.md\b/g],
    ['docs/design.md', /docs[\\/]design\.md/gi],
    ['docs/SECURITY-ENV.md', /docs[\\/]SECURITY-ENV\.md/gi],
    ['No skill is mandatory', /No skill is mandatory/gi],
    ['sol-loop', /\bsol-loop\b/gi],
    ["Ask, don't guess", /Ask, don't guess/gi],
  ];
  const mentions = [];
  for (const [label, re] of mentionPatterns) {
    let count = 0;
    let match;
    const contexts = [];
    const copy = new RegExp(re.source, re.flags);
    while ((match = copy.exec(corpus)) !== null && count < 20) {
      count += 1;
      const start = Math.max(0, match.index - 80);
      const end = Math.min(corpus.length, match.index + label.length + 80);
      contexts.push(corpus.slice(start, end).replace(/\s+/g, ' ').trim());
      if (copy.lastIndex === match.index) copy.lastIndex += 1;
    }
    if (count > 0) mentions.push({ term: label, count, contexts });
  }

  return {
    eventCount: events.length,
    parseErrors,
    sessions: [...sessions],
    toolCalls,
    toolCallCount: toolCalls.length,
    openedFiles: [...openedFiles].sort(),
    readFiles: [...readFiles].sort(),
    editedFiles: [...editedFiles].sort(),
    writtenFiles: [...writtenFiles].sort(),
    searchedPaths: [...searchedPaths].sort(),
    searchedPatterns: [...searchedPatterns].sort(),
    listedPaths: [...listedPaths].sort(),
    commands,
    assistantText: allText,
    finalText: texts.length > 0 ? texts[texts.length - 1] : '',
    tokens,
    cost,
    errors,
    mentions,
    events,
  };
}

export function extractLastText(stdout) {
  const lines = String(stdout || '').split(/\r?\n/);
  let last = '';
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    try {
      const event = JSON.parse(trimmed);
      if (event && event.part && event.part.type === 'text' && typeof event.part.text === 'string') {
        last = event.part.text;
      }
    } catch {
      // Ignore non-JSON log lines.
    }
  }
  return last.trim();
}
