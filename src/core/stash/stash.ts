/** Threads the stitcher owns, keyed by threadKey ('DMC:310'). */
export interface StashItem {
  key: string;
  skeins: number;
  updatedAt: number;
}
