export type SaveErrorReason =
  /** Not JSON, or JSON that did not come from this game. */
  | 'not-a-save'
  /** Written by a newer build than this one. */
  | 'newer-version'
  /** Damaged or edited after it was written. */
  | 'checksum-mismatch'
  /** Intact, but its contents break the rules for world state. */
  | 'invalid-data';

export class SaveError extends Error {
  readonly reason: SaveErrorReason;

  constructor(reason: SaveErrorReason, message: string) {
    super(message);
    this.name = 'SaveError';
    this.reason = reason;
  }
}
