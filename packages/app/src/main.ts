import { content } from '@exiled-baron/content';
import { TICKS_PER_SECOND } from '@exiled-baron/sim';

// Placeholder page. The simulation host and the activity list arrive in Batch 3.
const status = document.querySelector('#status');
if (status) {
  status.textContent = `Skeleton build: ${TICKS_PER_SECOND} ticks per second, ${content.activities.length} activities.`;
}
