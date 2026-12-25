import { ORGANIZATION } from '~~/shared/site'

// Each builder returns one node of a schema.org `@graph`. Describe only what the page shows.
const company = { '@type': 'Organization', name: ORGANIZATION.name, url: ORGANIZATION.url }

export function breadcrumbNode(items: Array<{ name: string; url: string }>): object {
  return {
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, index) => ({ '@type': 'ListItem', position: index + 1, name: item.name, item: item.url })),
  }
}

export function articleNode(input: { url: string; heading: string; description: string; image: string; published: string; updated: string; inLanguage: string }): object {
  return {
    '@type': 'Article',
    headline: input.heading,
    description: input.description,
    image: input.image,
    mainEntityOfPage: input.url,
    datePublished: input.published,
    dateModified: input.updated,
    inLanguage: input.inLanguage,
    author: company,
    publisher: company,
  }
}

export function webApplicationNode(input: { url: string; name: string; description: string; inLanguage: string }): object {
  return {
    '@type': 'WebApplication',
    name: input.name,
    url: input.url,
    description: input.description,
    applicationCategory: 'BusinessApplication',
    operatingSystem: 'Web',
    inLanguage: input.inLanguage,
    publisher: company,
  }
}
