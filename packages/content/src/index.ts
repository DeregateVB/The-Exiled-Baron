import { activities } from './activities.ts';
import { items } from './items.ts';
import type { ContentPack } from './types.ts';

export type { ActivityDef, ActivityId, ContentPack, ItemDef, ItemId } from './types.ts';
export { validateContent } from './validate.ts';

export const content: ContentPack = { activities, items };
