import { describe, expect, it } from 'vitest'
import { parseDriveFolderLink, withDriveScheme } from '../../shared/domain/drive-link'

describe('Drive folder link check shared by the homepage, /create and the server', () => {
  it('accepts the forms a browser address bar gives', () => {
    for (const link of [
      'https://drive.google.com/drive/folders/abc123',
      'https://drive.google.com/drive/u/1/folders/abc123?usp=sharing',
      'drive.google.com/drive/folders/abc123',
      ' Drive.Google.com/drive/u/0/folders/abc123 ',
    ]) expect(parseDriveFolderLink(withDriveScheme(link.trim()))?.folderId, link).toBe('abc123')
  })

  it('keeps the resource key', () => {
    expect(parseDriveFolderLink('https://drive.google.com/drive/folders/abc123?resourcekey=k1')).toEqual({ folderId: 'abc123', resourceKey: 'k1' })
  })

  it('refuses anything that is not a Drive folder', () => {
    for (const link of ['', 'abc', 'https://example.com/drive/folders/abc123', 'http://drive.google.com/drive/folders/abc123', 'https://drive.google.com/file/d/abc123/view', 'https://drive.google.com/drive/folders/a']) {
      expect(parseDriveFolderLink(withDriveScheme(link)), link).toBeNull()
    }
  })
})
