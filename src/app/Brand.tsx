import Image from "next/image";
export function Brand() {
  const logo = process.env.NEXT_PUBLIC_JMD_LOGO;
  return (
    <span className="brand">
      {logo?.startsWith("/") && !logo.startsWith("//") ? (
        <Image
          src={logo}
          unoptimized
          width={150}
          height={44}
          style={{ objectFit: "contain" }}
          alt="JMD Vacations"
        />
      ) : (
        <span>
          JMD <strong>Vacations</strong>
        </span>
      )}
      <small>Travel Intelligence</small>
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
