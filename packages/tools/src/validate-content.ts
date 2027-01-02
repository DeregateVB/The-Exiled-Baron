import { content, validateContent } from '@exiled-baron/content';
import { list2, validateList2 } from '@exiled-baron/content/list-2';

const problems = [...validateContent(content), ...validateList2(list2, content)];
if (problems.length > 0) {
  console.error(`Content is invalid:\n${problems.map((problem) => `- ${problem}`).join('\n')}`);
  process.exitCode = 1;
} else {
  const lists = ['activities', 'items', 'needs', 'traits', 'jobs', 'routines', 'cast', 'zones', 'buildings', 'modules'] as const;
  const counts = lists.map(
    (list) => `${content[list].length} ${list}`,
  );
  const planned = Object.entries(content.planned).map(([list, entries]) => `${entries.length} ${list}`);
  const later = Object.entries(list2).map(([list, entries]) => `${entries.length} ${list}`);
  console.log(`Content is valid: ${counts.join(', ')}. Not playable yet: ${planned.join(', ')}.`);
  console.log(`List 2 is valid, and not playable yet: ${later.join(', ')}.`);
}
