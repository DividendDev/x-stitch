/** Unlimited linear undo/redo stack. */
export class History<T> {
  private past: T[] = [];
  private future: T[] = [];

  push(entry: T) {
    this.past.push(entry);
    this.future.length = 0;
  }

  /** Returns the entry to revert, or undefined. */
  undo(): T | undefined {
    const e = this.past.pop();
    if (e !== undefined) this.future.push(e);
    return e;
  }

  /** Returns the entry to re-apply, or undefined. */
  redo(): T | undefined {
    const e = this.future.pop();
    if (e !== undefined) this.past.push(e);
    return e;
  }

  get canUndo() {
    return this.past.length > 0;
  }
  get canRedo() {
    return this.future.length > 0;
  }

  clear() {
    this.past = [];
    this.future = [];
  }
}
