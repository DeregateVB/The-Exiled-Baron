import { content, validateContent } from '@exiled-baron/content';

const problems = validateContent(content);
if (problems.length > 0) {
  console.error(`Content is invalid:\n${problems.map((problem) => `- ${problem}`).join('\n')}`);
  process.exitCode = 1;
} else {
  const lists = ['activities', 'items', 'needs', 'traits', 'jobs', 'routines', 'cast', 'zones', 'buildings', 'modules'] as const;
  const counts = lists.map(
    (list) => `${content[list].length} ${list}`,
  );
  const planned = Object.entries(content.planned).map(([list, entries]) => `${entries.length} ${list}`);
  console.log(`Content is valid: ${counts.join(', ')}. Not playable yet: ${planned.join(', ')}.`);
}
