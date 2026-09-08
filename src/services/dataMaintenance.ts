// Reserve synchronously, drain existing work, then run one destructive mutation.
// New user writes fail visibly; delayed pre-maintenance work is invalidated.
let generation = 0;
let reserved = false;
export function getDataGeneration() {
  return generation;
}
export function isDataGenerationCurrent(value: number) {
  return value === generation && !reserved;
}
export function assertDataWritable() {
  if (reserved) throw new Error("DATA_MAINTENANCE_IN_PROGRESS");
}
export async function runDataMaintenance<T>(drain: () => Promise<void>, task: () => Promise<T>): Promise<T> {
  assertDataWritable();
  reserved = true;
  generation += 1;
  try {
    await drain();
    return await task();
  } finally {
    reserved = false;
  }
}
