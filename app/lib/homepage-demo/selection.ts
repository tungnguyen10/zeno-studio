import { DEMO_PHOTOS } from './photos'

/** A heart tap in the hero: the chosen ids stay in the order they were picked. */
export function toggleDemoPhoto(selected: readonly string[], id: string): string[] {
  return selected.includes(id) ? selected.filter(other => other !== id) : [...selected, id]
}

// The photos the story falls back on, in the order of the design.
const STORY_DEFAULTS = [0, 2, 3, 4].map(index => DEMO_PHOTOS[index]!.id)

/** The three photos the story follows: the latest choices first in line, then the design's own. */
export function storyPhotoIds(selected: readonly string[]): string[] {
  return [...new Set([...selected.slice(-3), ...STORY_DEFAULTS])].slice(0, 3)
}
