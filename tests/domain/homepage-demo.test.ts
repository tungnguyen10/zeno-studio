import { statSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { DEMO_PHOTOS } from '../../app/lib/homepage-demo/photos'
import { storyPhotoIds, toggleDemoPhoto } from '../../app/lib/homepage-demo/selection'
import { TOUR, TOUR_CALM_SELECTION } from '../../app/lib/homepage-demo/tour'
import en from '../../i18n/locales/en/home.json'
import ja from '../../i18n/locales/ja/home.json'
import vi from '../../i18n/locales/vi/home.json'

const publicFile = (src: string) => new URL(`../../public${src}`, import.meta.url)

describe('homepage hero sample', () => {
  const lookup = (dictionary: object, key: string) => key.split('.').slice(1).reduce<any>((node, part) => node?.[part], dictionary)

  it('has the ten photos of the design, in its order, with real assets and their true sizes', () => {
    expect(DEMO_PHOTOS.map(photo => photo.filename)).toEqual(['0412', '0415', '0421', '0427', '0430', '0436', '0442', '0448', '0451', '0457'].map(number => `DSC_${number}.jpg`))
    expect(DEMO_PHOTOS.map(photo => photo.src)).toEqual([
      '/images/hero/bride.jpg', '/images/demo/zeno-0003.webp', '/images/demo/zeno-0001.webp', '/images/hero/bouquet.jpg', '/images/demo/zeno-0004.webp',
      '/images/demo/zeno-0006.webp', '/images/demo/zeno-0013.webp', '/images/demo/zeno-0007.webp', '/images/demo/zeno-0005.webp', '/images/demo/zeno-0012.webp',
    ])
    for (const photo of DEMO_PHOTOS) expect(statSync(publicFile(photo.src)).size, photo.src).toBeGreaterThan(0)
    expect(new Set(DEMO_PHOTOS.map(photo => photo.id)).size).toBe(10)
  })

  it('names a text for every photo in every language, with notes only where the design has them', () => {
    expect(DEMO_PHOTOS.filter(photo => photo.noteKey).map(photo => photo.id)).toEqual(['bride', 'rocks', 'lake', 'veil', 'rings'])
    for (const dictionary of [en, vi, ja]) {
      for (const photo of DEMO_PHOTOS) {
        expect(lookup(dictionary, photo.altKey), photo.altKey).toBeTruthy()
        if (photo.noteKey) expect(lookup(dictionary, photo.noteKey), photo.noteKey).toBeTruthy()
      }
    }
  })

  it('follows the script of the design', () => {
    expect(TOUR.map(step => [step.wait, step.action, step.photo])).toEqual([
      [1500, 'move', 2], [680, 'tap', 2], [1500, 'move', 3], [680, 'tap', 3], [1300, 'scroll', 7], [900, 'move', 7], [680, 'tap', 7],
      [1600, 'move', 8], [680, 'tap', 8], [1500, 'finish', undefined], [500, 'scroll', undefined],
    ])
    expect(TOUR_CALM_SELECTION).toEqual([0, 2, 3, 7, 8])
  })

  it('adds a tapped photo at the end and takes it out on the next tap', () => {
    expect(toggleDemoPhoto(['bride'], 'veil')).toEqual(['bride', 'veil'])
    expect(toggleDemoPhoto(['bride', 'veil'], 'bride')).toEqual(['veil'])
  })
})

describe('homepage story photos', () => {
  it('follows the last three choices, filled up from the photos of the design', () => {
    expect(storyPhotoIds(['bride'])).toEqual(['bride', 'rocks', 'bouquet'])
    expect(storyPhotoIds([])).toEqual(['bride', 'rocks', 'bouquet'])
    expect(storyPhotoIds(['rocks'])).toEqual(['rocks', 'bride', 'bouquet'])
    expect(storyPhotoIds(['veil', 'rings'])).toEqual(['veil', 'rings', 'bride'])
    expect(storyPhotoIds(['bride', 'rocks', 'bouquet', 'veil', 'rings'])).toEqual(['bouquet', 'veil', 'rings'])
  })
})
