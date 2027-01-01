import { content, validateContent } from '@exiled-baron/content';

const problems = validateContent(content);
if (problems.length > 0) {
  console.error(`Content is invalid:\n${problems.map((problem) => `- ${problem}`).join('\n')}`);
  process.exitCode = 1;
} else {
  console.log(`Content is valid: ${content.activities.length} activities, ${content.items.length} items.`);
}
