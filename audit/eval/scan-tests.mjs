import fs from 'node:fs';
const dir = 'test';
let violations = 0;
const files = [];
for (const file of fs.readdirSync(dir)) {
  if (!file.includes('.test.')) continue;
  const text = fs.readFileSync(`${dir}/${file}`, 'utf8');
  const singleQuote = /toContain\('[^']{1,2}'\)/g;
  const doubleQuote = /toContain\("[^"]{1,2}"\)/g;
  const matches = [...text.matchAll(singleQuote), ...text.matchAll(doubleQuote)];
  if (matches.length > 0) {
    violations += matches.length;
    files.push(`${file}: ${matches.map((m) => m[0]).join(', ')}`);
  }
}
console.log(`violations ${violations}`);
console.log(files.join('\n'));
