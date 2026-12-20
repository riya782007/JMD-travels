import localFont from "next/font/local";
import { memory } from "@/server/session";
import "./style.css";
import "./console.css";
const inter = localFont({
  src: [
    {
      path: "../../node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2",
      weight: "100 900",
    },
  ],
});
const hindi = localFont({
  src: "../../node_modules/@fontsource-variable/noto-sans-devanagari/files/noto-sans-devanagari-devanagari-wght-normal.woff2",
});
export const metadata = { title: "JMD Travel Intelligence · Owner Console" };
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body
        style={{
          fontFamily:
            inter.style.fontFamily.split(",")[0] +
            "," +
            hindi.style.fontFamily +
            ",sans-serif",
        }}
      >
        {(memory || process.env.JMD_WORKSPACE === "synthetic") && (
          <aside aria-label="Demo notice" className="banner">
            Synthetic demo data – not for real customer records
          </aside>
        )}
        {children}
      </body>
    </html>
  );
}
