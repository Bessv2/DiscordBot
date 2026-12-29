// Pure checks behind /embed: turns what was typed into the form into an
// embed's parts, or says what's wrong. Unit tested (tests/embedForm.test.ts).

export interface EmbedParts {
  title: string | null;
  description: string | null;
  color: number | null;
  imageUrl: string | null;
  footer: string | null;
}

const NAMED: Record<string, number> = {
  red: 0xed4245,
  green: 0x57f287,
  blue: 0x5865f2,
  yellow: 0xfee75c,
  orange: 0xe67e22,
  purple: 0x9b59b6,
  pink: 0xeb459e,
  white: 0xffffff,
  black: 0x23272a,
  grey: 0x99aab5,
  gray: 0x99aab5,
};

export function parseColor(text: string): number | null | 'invalid' {
  const t = text.trim().toLowerCase();
  if (!t) return null;
  if (t in NAMED) return NAMED[t]!;
  const m = /^#?([0-9a-f]{6}|[0-9a-f]{3})$/.exec(t);
  if (!m) return 'invalid';
  const hex = m[1]!.length === 3 ? [...m[1]!].map((c) => c + c).join('') : m[1]!;
  return parseInt(hex, 16);
}

export function readEmbedForm(form: {
  title: string;
  description: string;
  color: string;
  image: string;
  footer: string;
}): { parts: EmbedParts; error: string | null } {
  const clean = (s: string) => s.trim() || null;
  const parts: EmbedParts = {
    title: clean(form.title),
    description: clean(form.description),
    color: null,
    imageUrl: clean(form.image),
    footer: clean(form.footer),
  };
  if (!parts.title && !parts.description && !parts.imageUrl)
    return { parts, error: 'Give it at least a title, some text, or an image.' };
  const color = parseColor(form.color);
  if (color === 'invalid')
    return { parts, error: 'Colour should be a name like `blue` or a hex code like `#5865F2`.' };
  parts.color = color;
  if (parts.imageUrl && !/^https:\/\/\S+$/i.test(parts.imageUrl))
    return { parts, error: 'The image has to be a link starting with https://.' };
  return { parts, error: null };
}

/** A message link → its channel and message IDs, if it's a link to this server. */
export function parseMessageLink(
  link: string,
  guildId: string,
): { channelId: string; messageId: string } | null {
  const m =
    /^https:\/\/(?:(?:ptb|canary)\.)?discord(?:app)?\.com\/channels\/(\d+)\/(\d+)\/(\d+)\/?$/.exec(
      link.trim(),
    );
  if (!m || m[1] !== guildId) return null;
  return { channelId: m[2]!, messageId: m[3]! };
}
