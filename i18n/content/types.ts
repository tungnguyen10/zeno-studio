import type { ContentImageName } from '../../shared/content-images'

/** `link` is the short name other pages use for this one. */
export interface ContentMeta { title: string; description: string; link: string }
export interface ContentImage { name: ContentImageName; alt: string; caption: string }
export type ContentBlock =
  | { type: 'text'; text: string }
  | { type: 'list'; items: string[] }
  | { type: 'steps'; items: Array<{ title: string; body: string }> }
  | { type: 'image'; image: ContentImage }
  | { type: 'message'; text: string }
  | { type: 'table'; head: string[]; rows: string[][] }
  | { type: 'faq'; items: Array<{ q: string; a: string }> }
export interface ContentSection { id: string; title: string; blocks: ContentBlock[] }
export interface ContentBody { heading: string; answer: string; sections: ContentSection[] }
export interface ContentLink { path: string; link: string; description: string }
export interface PageContent { meta: ContentMeta; body: ContentBody; related: ContentLink[] }
