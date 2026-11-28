import data from './levels.json';
import { parseLevel, starsOf, type LevelDef, type Parsed } from './logic.ts';

export interface WorldDef {
  id: string;
  name: string;
  n: number;
  levels: LevelDef[];
}
export const WORLDS: WorldDef[] = data.map((w, i) => ({
  id: `W${i + 1}`,
  name: w.name,
  n: w.n,
  levels: w.levels as LevelDef[],
}));
export const ALL_LEVELS: LevelDef[] = WORLDS.flatMap((w) => w.levels);
export const getLevel = (id: string): LevelDef | undefined => ALL_LEVELS.find((l) => l.id === id);
export const nextLevelId = (id: string): string | null => {
  const i = ALL_LEVELS.findIndex((l) => l.id === id);
  return i >= 0 && i + 1 < ALL_LEVELS.length ? ALL_LEVELS[i + 1]!.id : null;
};
export const parsedOf = (l: LevelDef): Parsed => parseLevel(l);
export { starsOf };
