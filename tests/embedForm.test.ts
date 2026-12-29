import { describe, expect, it } from 'vitest';
import { parseColor, parseMessageLink, readEmbedForm } from '../src/lib/embedForm';

const blank = { title: '', description: '', color: '', image: '', footer: '' };

describe('/embed form', () => {
  it('reads colours by name or hex', () => {
    expect(parseColor('blue')).toBe(0x5865f2);
    expect(parseColor('#FF0000')).toBe(0xff0000);
    expect(parseColor('f00')).toBe(0xff0000);
    expect(parseColor('')).toBeNull();
    expect(parseColor('nope')).toBe('invalid');
  });

  it('needs something to show, a valid colour, and an https image', () => {
    expect(readEmbedForm(blank).error).toMatch(/at least/);
    expect(readEmbedForm({ ...blank, title: 'Hi', color: 'zzz' }).error).toMatch(/Colour/);
    expect(readEmbedForm({ ...blank, title: 'Hi', image: 'http://x/a.png' }).error).toMatch(
      /https/,
    );
    expect(
      readEmbedForm({ ...blank, title: ' Rules ', description: 'Be nice', color: 'red' }),
    ).toEqual({
      parts: {
        title: 'Rules',
        description: 'Be nice',
        color: 0xed4245,
        imageUrl: null,
        footer: null,
      },
      error: null,
    });
  });

  it('only accepts message links from this server', () => {
    expect(parseMessageLink('https://discord.com/channels/1/22/333', '1')).toEqual({
      channelId: '22',
      messageId: '333',
    });
    expect(parseMessageLink('https://discord.com/channels/9/22/333', '1')).toBeNull();
    expect(parseMessageLink('https://evil.example/channels/1/22/333', '1')).toBeNull();
  });
});
