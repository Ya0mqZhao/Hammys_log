export type EntryType = 'water' | 'wheel' | 'food' | 'sleep' | 'work' | 'feeling';
export type Activity = EntryType | 'idle';

export interface Entry {
  id: string;
  type: EntryType;
  title: string;
  details: string;
  rating: number | null;
  occurredAt: string;
  localDate: string;
  weekStart: string;
  timeLabel: string;
  photoUrl: string | null;
}

export interface DayLog {
  date: string;
  entries: Entry[];
}

export interface WeekResponse {
  weekStart: string;
  weekEnd: string;
  today: string;
  currentWeekStart: string;
  nowHour: number;
  nowMinute: number;
  days: DayLog[];
  latestEntry: Entry | null;
}

export interface EntryTypeInfo {
  label: string;
  action: string;
  hint: string;
  activity: string;
  color: string;
  soft: string;
}

export const ENTRY_ORDER: EntryType[] = ['water', 'wheel', 'food', 'sleep', 'work', 'feeling'];

export const ENTRY_INFO: Record<EntryType, EntryTypeInfo> = {
  water: {
    label: 'Water',
    action: 'Drink',
    hint: 'Water bottle',
    activity: 'Sipping from the water bottle',
    color: '#8fd3e3',
    soft: '#234552',
  },
  wheel: {
    label: 'Wheel',
    action: 'Wheel',
    hint: 'On my way to…',
    activity: 'Running on the wheel',
    color: '#f4a24e',
    soft: '#4d3524',
  },
  food: {
    label: 'Bowl',
    action: 'Eat',
    hint: 'Something tasty',
    activity: 'Nibbling from the bowl',
    color: '#f6c97a',
    soft: '#4a3a24',
  },
  sleep: {
    label: 'Sleep',
    action: 'Sleep',
    hint: 'Sleepy time',
    activity: 'Tucked in for a nap',
    color: '#b9b4e8',
    soft: '#2f2c4f',
  },
  work: {
    label: 'Table',
    action: 'Work',
    hint: 'Busy at the table',
    activity: 'Working at the little table',
    color: '#a6d78b',
    soft: '#2c4430',
  },
  feeling: {
    label: 'Feelings',
    action: 'Feeling',
    hint: 'A quiet mood',
    activity: 'Having a quiet moment',
    color: '#f29aae',
    soft: '#4b2b3a',
  },
};

export const PACIFIC_TIME_ZONE = 'America/Los_Angeles';

export function isEntryType(value: unknown): value is EntryType {
  return typeof value === 'string' && (ENTRY_ORDER as string[]).includes(value);
}
