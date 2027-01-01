import { activities } from './activities.ts';
import type { ContentPack } from './types.ts';

export type { ActivityDef, ActivityId, ContentPack } from './types.ts';
export { validateContent } from './validate.ts';

export const content: ContentPack = { activities };
