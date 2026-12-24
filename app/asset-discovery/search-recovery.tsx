import styles from "./page.module.css";

// Offer a less restrictive query without claiming it has results.
export function simplerQuery(input: string) {
  const words = input.trim().split(/\s+/);
  const withoutYear = words.filter(word => !/^(19|20)\d{2}$/.test(word));
  if (withoutYear.length < words.length) return withoutYear.join(" ");
  if (words.length > 1) return words.slice(0, -1).join(" ");
  return input.trim().match(/^([a-z]*\d{2,})[a-z]+$/i)?.[1] ?? "";
}

export function SearchRecovery({ query, change, removeFilters }: {
  query: string;
  change: (value: string) => void;
  removeFilters?: () => void;
}) {
  const suggestion = simplerQuery(query);
  return <>
    {suggestion && <button type="button" className={styles.resetResults}
      onClick={() => change(suggestion)}>Try “{suggestion}”</button>}
    {removeFilters && <button type="button" className={styles.resetResults}
      onClick={removeFilters}>Search without filters</button>}
    {!suggestion && !removeFilters && <span> Check the spelling or try just the brand.</span>}
  </>;
}
