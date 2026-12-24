// Sample albums for the homepage. Filenames are simulated metadata; the bundled assets are
// small files (see public/images/demo/provenance.json).
export interface DemoPhoto {
  id: string
  filename: string
  src: string
  width: number
  height: number
  altKey: string
  noteKey?: string
}

function sample(id: string, number: string, src: string, width: number, height: number, hasNote = false): DemoPhoto {
  return { id, filename: `DSC_${number}.jpg`, src: `/images/${src}`, width, height, altKey: `home.photos.${id}.alt`, ...(hasNote ? { noteKey: `home.photos.${id}.note` } : {}) }
}

/** The ten photos of the hero's sample album, in the order of the design. */
export const DEMO_PHOTOS: readonly DemoPhoto[] = [
  sample('bride', '0412', 'hero/bride.jpg', 480, 720, true),
  sample('confetti', '0415', 'demo/zeno-0003.webp', 240, 300),
  sample('rocks', '0421', 'demo/zeno-0001.webp', 240, 300, true),
  sample('bouquet', '0427', 'hero/bouquet.jpg', 480, 720),
  sample('lake', '0430', 'demo/zeno-0004.webp', 240, 300, true),
  sample('aisle', '0436', 'demo/zeno-0006.webp', 240, 300),
  sample('table', '0442', 'demo/zeno-0013.webp', 300, 200),
  sample('veil', '0448', 'demo/zeno-0007.webp', 240, 300, true),
  sample('rings', '0451', 'demo/zeno-0005.webp', 240, 300, true),
  sample('palms', '0457', 'demo/zeno-0012.webp', 200, 300),
]
