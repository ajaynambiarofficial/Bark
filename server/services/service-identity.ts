export function serviceIdentity(name: string): string {
  return name.trim().toLowerCase().replace(/[–—]/g, "-").replace(/\s+/g, " ").replace(/\s* - \s*(?:dog\s*\/\s*cat|dog|cat)$/i, "").trim();
}
