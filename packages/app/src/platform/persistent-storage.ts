export type Persistence =
  /** The browser deletes the saves only if the player asks it to. */
  | 'granted'
  /** The browser may delete the saves, for example when the disk is nearly full. */
  | 'refused';

/**
 * Asks the browser not to delete this site's data. Only works on the page, not in a
 * worker, and some browsers ask the player, so call it after a click.
 */
export async function requestPersistentStorage(
  // Missing on pages that are not served over HTTPS or from localhost.
  storage: Pick<StorageManager, 'persist' | 'persisted'> | undefined = navigator.storage,
): Promise<Persistence> {
  try {
    return storage && ((await storage.persisted()) || (await storage.persist()))
      ? 'granted'
      : 'refused';
  } catch {
    return 'refused';
  }
}
