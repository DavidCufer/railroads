/**
 * The player profile (Phase 46): things that outlive any one game - best scenario stars and unlocked achievements. Kept in
 * localStorage, outside the game save; every access is wrapped because storage can be missing or blocked.
 */
import { renameAchievements } from "../data/achievements";

const KEY = "railroads.profile";

export interface Profile {
  /** Scenario id -> best stars (1-3). */
  scenarioStars: Record<string, number>;
  /** Phase 114: map (region id or "random") -> best Charter stars (0-3). */
  charterStars?: Record<string, number>;
  /** Achievement id -> the real date it was first unlocked (YYYY-MM-DD). */
  achievements: Record<string, string>;
}

export function loadProfile(): Profile {
  const empty: Profile = { scenarioStars: {}, achievements: {} };
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return empty;
    const parsed = JSON.parse(raw) as Partial<Profile>;
    return {
      scenarioStars: { ...parsed.scenarioStars },
      ...(parsed.charterStars ? { charterStars: { ...parsed.charterStars } } : {}),
      achievements: renameAchievements({ ...parsed.achievements }), // Phase 90: renamed ids follow
    };
  } catch {
    return empty;
  }
}

function saveProfile(profile: Profile): void {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(profile));
  } catch {
    // Storage unavailable: the profile just does not persist.
  }
}

/** Keeps the best result; returns true when `stars` beats the stored one. */
export function recordScenarioStars(id: string, stars: number): boolean {
  const profile = loadProfile();
  if ((profile.scenarioStars[id] ?? 0) >= stars) return false;
  profile.scenarioStars[id] = stars;
  saveProfile(profile);
  return true;
}

export function recordCharterStars(map: string, stars: number): void {
  const profile = loadProfile();
  const best = (profile.charterStars ??= {});
  if ((best[map] ?? -1) >= stars) return;
  best[map] = stars;
  saveProfile(profile);
}

/** Remembers an unlock (the first date wins). */
export function recordAchievement(id: string, date: string): void {
  const profile = loadProfile();
  if (profile.achievements[id]) return;
  profile.achievements[id] = date;
  saveProfile(profile);
}

export function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}
