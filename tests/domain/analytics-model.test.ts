import { describe, expect, it } from 'vitest'
import { buildAnalyticsEvent, safePage, safeReferrer } from '../../app/lib/analytics-model'

const origin = 'https://studio.example'

describe('safe GA4 metadata', () => {
  it('templates private routes and excludes capabilities', () => {
    expect(safePage('/album/a-private-id', origin)).toEqual({
      path: '/album/:albumId', title: 'Album khách', location: `${origin}/album/:albumId`,
    })
    expect(safePage('/guest/albums/a-private-id/results', origin).location).toBe(`${origin}/guest/albums/:albumId/results`)
    expect(safePage('/unrecognized/a-private-id', origin).location).toBe(`${origin}/other`)
    expect(safeReferrer(`${origin}/album/a-private-id?token=secret`, origin)).toBe(`${origin}/album/:albumId`)
    expect(safeReferrer('https://referrer.example/path?email=secret', origin)).toBe('https://referrer.example/')
    expect(safePage('/admin/analytics?token=secret', origin).location).toBe(`${origin}/admin/analytics`)
    expect(safePage('/studio/analytics?studio=private', origin).location).toBe(`${origin}/studio/analytics`)
  })

  it('reports a localized page as its unprefixed page', () => {
    expect(safePage('/ja/create', origin)).toEqual(safePage('/create', origin))
    expect(safePage('/vi', origin).path).toBe('/')
    expect(safePage('/ja/studio', origin).path).toBe('/other')
  })

  it('allowlists event properties and discards injected fields', () => {
    const analytics = { albumId: `alb_${'a'.repeat(64)}` }
    const event = { name: 'album_shared', share_method: 'clipboard', share_content: 'link', share_channel: 'copy_link', analytics, albumId: 'secret' } as const
    expect(buildAnalyticsEvent(event)?.params).toEqual({ album_id: analytics.albumId, share_method: 'clipboard', share_content: 'link', share_channel: 'copy_link' })
    expect(buildAnalyticsEvent({ name: 'photo_selected', analytics, selected_count: -1 })).toBeNull()
    const native = { ...event, share_method: 'native', share_content: 'message', share_channel: 'system_sheet' } as const
    expect(buildAnalyticsEvent(native)?.params).toEqual({ album_id: analytics.albumId, share_method: 'native', share_content: 'message', share_channel: 'system_sheet' })
  })

  it('rejects a share method paired with the other channel', () => {
    const event = { name: 'album_shared', share_content: 'message', analytics: { albumId: `alb_${'a'.repeat(64)}` } } as const
    expect(buildAnalyticsEvent({ ...event, share_method: 'clipboard', share_channel: 'system_sheet' })).toBeNull()
    expect(buildAnalyticsEvent({ ...event, share_method: 'native', share_channel: 'copy_link' })).toBeNull()
  })
})
