// Formatted text written by an organizer, made safe to render.
//
// A project file is passed between people, and its regulation is shown as HTML in
// the preview, in the PDF and in the editor. Only the tags the editor can produce
// survive; everything else is shown as the text it is.
const TAGS = new Set(['p', 'br', 'div', 'span', 'b', 'strong', 'i', 'em', 'u', 'h1', 'h2', 'h3', 'h4', 'ul', 'ol', 'li', 'a', 'img', 'blockquote']);
const ATTR = /([a-z-]+)\s*=\s*("([^"]*)"|'([^']*)')/gi;

function attributes(tag: string, raw: string): string {
  let out = '';
  for (const [, name = '', , dq, sq] of raw.matchAll(ATTR)) {
    const key = name.toLowerCase();
    const value = (dq ?? sq ?? '').replace(/"/g, '&quot;').replace(/</g, '&lt;');
    const ok = (tag === 'a' && key === 'href' && /^(https?:|mailto:)/i.test(value.trim()))
      || (tag === 'img' && key === 'src' && /^data:image\/(png|jpeg|webp|gif);base64,[a-z0-9+/=]+$/i.test(value))
      || (tag === 'img' && key === 'alt')
      || (key === 'style' && /^text-align:\s*(left|center|right);?$/i.test(value.trim()))
      || (key === 'align' && /^(left|center|right)$/i.test(value));
    if (ok) out += ` ${key}="${value}"`;
  }
  return out;
}

export function safeHtml(input: string): string {
  // Text typed before the editor existed has no tags at all, only line breaks.
  const plain = !/<\/?[a-z][^>]*>/i.test(input);
  const cleaned = input
    .replace(/<(script|style|iframe|object|template)\b[\s\S]*?(<\/\1\s*>|$)/gi, '')
    .replace(/<!--[\s\S]*?(-->|$)/g, '')
    .replace(/<(\/?)([a-z][a-z0-9]*)((?:"[^"]*"|'[^']*'|[^'">])*)>|</gi, (_all, slash: string | undefined, name?: string, attrs = '') => {
      if (!name) return '&lt;';
      const tag = name.toLowerCase();
      if (!TAGS.has(tag)) return '';
      return slash ? `</${tag}>` : `<${tag}${attributes(tag, attrs)}>`;
    });
  return plain ? cleaned.replace(/\r?\n/g, '<br>') : cleaned;
}
