// The sample customer in the hero: move to a heart, tap it, scroll on, finish.
export interface TourStep {
  /** Milliseconds after the step before. */
  wait: number
  action: 'move' | 'tap' | 'scroll' | 'finish'
  /** Index in `DEMO_PHOTOS`. A scroll with a photo goes on to the end of the album, without one back to the start. */
  photo?: number
}

export const TOUR: readonly TourStep[] = [
  { wait: 1500, action: 'move', photo: 2 },
  { wait: 680, action: 'tap', photo: 2 },
  { wait: 1500, action: 'move', photo: 3 },
  { wait: 680, action: 'tap', photo: 3 },
  { wait: 1300, action: 'scroll', photo: 7 },
  { wait: 900, action: 'move', photo: 7 },
  { wait: 680, action: 'tap', photo: 7 },
  { wait: 1600, action: 'move', photo: 8 },
  { wait: 680, action: 'tap', photo: 8 },
  { wait: 1500, action: 'finish' },
  { wait: 500, action: 'scroll' },
]

/** What visitors who asked for less motion see straight away: the tour's end result. */
export const TOUR_CALM_SELECTION: readonly number[] = [0, 2, 3, 7, 8]
