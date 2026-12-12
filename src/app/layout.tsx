import localFont from "next/font/local";
import { memory } from "@/server/session";
import "./style.css";
const noto = localFont({
  src: [
    {
      path: "../../node_modules/@fontsource-variable/noto-sans/files/noto-sans-latin-wght-normal.woff2",
      weight: "100 900",
    },
  ],
});
const hindi = localFont({
  src: "../../node_modules/@fontsource-variable/noto-sans-devanagari/files/noto-sans-devanagari-devanagari-wght-normal.woff2",
});
export const metadata = { title: "JMD Vacations · Contact workspace" };
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body
        style={{
          fontFamily:
            noto.style.fontFamily.split(",")[0] +
            "," +
            hindi.style.fontFamily +
            ",sans-serif",
        }}
      >
        {memory && (
          <aside aria-label="Demo notice" className="banner">
            Synthetic demo data – not for real customer records
          </aside>
        )}
        {children}
      </body>
    </html>
  );
}
