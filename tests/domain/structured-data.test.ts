import { describe, expect, it } from 'vitest'
import { articleNode, breadcrumbNode, webApplicationNode } from '../../app/lib/structured-data'

describe('structured data', () => {
  it('numbers breadcrumbs from 1', () => {
    expect(breadcrumbNode([{ name: 'Home', url: 'https://x.test/' }, { name: 'Guide', url: 'https://x.test/guides' }])).toEqual({
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Home', item: 'https://x.test/' },
        { '@type': 'ListItem', position: 2, name: 'Guide', item: 'https://x.test/guides' },
      ],
    })
  })

  it('describes a guide written by the company', () => {
    expect(articleNode({
      url: 'https://x.test/guides/a', heading: 'A', description: 'B', image: 'https://x.test/a.jpg',
      published: '2026-12-25', updated: '2026-12-26', inLanguage: 'ja-JP',
    })).toMatchObject({
      '@type': 'Article', headline: 'A', description: 'B', image: 'https://x.test/a.jpg',
      mainEntityOfPage: 'https://x.test/guides/a', datePublished: '2026-12-25', dateModified: '2026-12-26', inLanguage: 'ja-JP',
      author: { '@type': 'Organization', name: 'Zeno Corp' }, publisher: { '@type': 'Organization', name: 'Zeno Corp' },
    })
  })

  it('describes a browser tool', () => {
    expect(webApplicationNode({ url: 'https://x.test/tools', name: 'Tool', description: 'B', inLanguage: 'en-US' })).toMatchObject({
      '@type': 'WebApplication', name: 'Tool', url: 'https://x.test/tools', operatingSystem: 'Web', inLanguage: 'en-US',
    })
  })
})
