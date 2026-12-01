import 'server-only';
import { Parser } from 'htmlparser2';
import { isPublicAddress, publicUrl, safeHttp } from './safe-http';
import ipaddr from 'ipaddr.js';

const text = (value: string, max: number) =>
  value
    .replace(/[\u0000-\u001f\s]+/g, ' ')
    .trim()
    .slice(0, max);

/** Extract plain text only; page markup is never interpreted as application instructions. */
export function parseCaptureMetadata(html: string, source: string) {
  let title = '',
    author = '',
    image = '',
    pageTitle = '',
    insideTitle = false;
  const parser = new Parser(
    {
      onopentag(name, attrs) {
        if (name === 'title') insideTitle = true;
        if (name !== 'meta') return;
        const key = (attrs.property || attrs.name || '').toLowerCase();
        const content = attrs.content || '';
        if (!title && (key === 'og:title' || key === 'twitter:title')) title = text(content, 500);
        if (!author && (key === 'author' || key === 'article:author')) author = text(content, 500);
        if (!image && (key === 'og:image' || key === 'twitter:image')) image = content;
      },
      ontext(value) {
        if (insideTitle && pageTitle.length < 2000) pageTitle += value;
      },
      onclosetag(name) {
        if (name === 'title') insideTitle = false;
      },
    },
    { decodeEntities: true },
  );
  parser.end(html);
  let coverUrl: string | null = null;
  if (image) {
    try {
      const url = new URL(image, source);
      url.hash = '';
      publicUrl(url.href);
      const hostname = url.hostname.replace(/^\[|\]$/g, '');
      if (ipaddr.isValid(hostname) && !isPublicAddress(hostname))
        throw new Error('private address');
      coverUrl = url.href.slice(0, 4000);
    } catch {
      /* Ignore invalid or private URLs. */
    }
  }
  return { title: title || text(pageTitle, 500), author, coverUrl };
}

export async function fetchCaptureMetadata(raw: string) {
  const url = new URL(raw);
  url.hash = '';
  const response = await safeHttp(url.href, { timeout: 6000, maxBytes: 512000, redirects: 2 });
  if (
    response.status < 200 ||
    response.status >= 300 ||
    !/^(text\/html|application\/xhtml\+xml)\b/i.test(response.headers['content-type'] || '')
  )
    throw new Error('Trang không cung cấp metadata HTML.');
  return parseCaptureMetadata(response.body, url.href);
}
