import { content, validateContent } from '@exiled-baron/content';

const problems = validateContent(content);
if (problems.length > 0) {
  console.error(`Content is invalid:\n${problems.map((problem) => `- ${problem}`).join('\n')}`);
  process.exitCode = 1;
} else {
  const counts = (['activities', 'items', 'needs', 'traits', 'jobs', 'routines', 'cast'] as const).map(
    (list) => `${content[list].length} ${list}`,
  );
  console.log(`Content is valid: ${counts.join(', ')}.`);
}
