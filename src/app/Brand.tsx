export function Brand() {
  return (
    <span className="brand">
      <svg aria-hidden="true" viewBox="0 0 44 44" width="42" height="42">
        <rect width="44" height="44" rx="14" fill="#5956ea" />
        <path fill="#fff" d="M6 24 36 9l-8 26-7-9 10-12-14 10Z" />
        <path fill="#9ef3da" d="m17 26 3 2-5 6z" />
      </svg>
      <span>
        JMD <strong>Vacations</strong>
      </span>
    </span>
  );
}

export function Avatar({ name }: { name: string }) {
  const words = name.trim().split(/\s+/);
  const letters =
    (words[0]?.[0] ?? "") + (words.length > 1 ? words.at(-1)?.[0] : "");
  const tone = Array.from(name).reduce((v, ch) => v + ch.charCodeAt(0), 0) % 5;
  return (
    <span className={"avatar tone" + tone} aria-hidden="true">
      {letters.toUpperCase() || "?"}
    </span>
  );
}
