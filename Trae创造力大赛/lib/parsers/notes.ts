export function splitNoteParagraphs(notes: string): string[] {
  return notes
    .replace(/\r\n/g, "\n")
    .split(/\n{2,}|(?=\n#{1,6}\s)|(?=\n[-*]\s)/)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean);
}
