/** A tag is shown the way it was written, and compared without capitals. */
export const isSameTag = (one: string, other: string): boolean => one.toLowerCase() === other.toLowerCase();
export const withoutTwins = (tags: readonly string[]): string[] => tags.filter((tag, at) => tags.findIndex((other) => isSameTag(other, tag)) === at);
