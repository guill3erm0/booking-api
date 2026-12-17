export type Interval = {
  readonly startsAt: Date;
  readonly endsAt: Date;
};

export function overlaps(a: Interval, b: Interval): boolean {
  return a.startsAt < b.endsAt && b.startsAt < a.endsAt;
}
