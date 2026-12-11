/**
 * A train *run* is identified by (departureDate, trainNumber): train 1 runs every day,
 * so the number alone is not unique. Everything in the system keys on this.
 */
export type TrainKey = `${string}:${number}`;

export const toTrainKey = (departureDate: string, trainNumber: number): TrainKey =>
  `${departureDate}:${trainNumber}`;

export function parseTrainKey(key: string): { departureDate: string; trainNumber: number } {
  const [departureDate, num] = key.split(':');
  const trainNumber = Number(num);
  if (!departureDate || !Number.isInteger(trainNumber)) throw new Error(`Invalid train key: ${key}`);
  return { departureDate, trainNumber };
}
