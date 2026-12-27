/**
 * Convert Unity/game rich-text markup into clean multiline plain text.
 * Replaces <br> tags with newlines and strips <size>, <color>, <b>, <i>, etc.
 */
export function formatGameText(text: string | undefined | null): string {
    if (!text) return '';
    return text
        .replace(/<br\s*\/?>/gi, '\n')
        .replace(/<\/?(?:size|color|b|i|u|mark|align|voffset|space|line-height)(?:=[^>]*)?>/gi, '')
        .trim();
}
