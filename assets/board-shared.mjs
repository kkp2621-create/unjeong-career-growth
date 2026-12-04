export const categories = Object.entries({ about: 7, counseling: 8, career: 6, programs: 7, stories: 7, contact: 6 })
  .flatMap(([name, count]) => Array.from({ length: count }, (_, index) => `${name}-${index + 1}`))
  .concat('still-active');

export const postIdPattern = /^[a-z0-9][a-z0-9-]{0,79}$/;

export function orderedPosts(posts) {
  return [...posts].reverse().sort((a, b) => Number(b.dataset.order || 0) - Number(a.dataset.order || 0) || (b.dataset.published || '').localeCompare(a.dataset.published || ''));
}
