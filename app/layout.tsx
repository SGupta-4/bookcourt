import "@fontsource-variable/dm-sans";
import "@fontsource-variable/source-serif-4";
import "@fontsource/eb-garamond/latin-400.css";
import "@fontsource/eb-garamond/latin-500.css";
import "@fontsource/eb-garamond/latin-600.css";
import "@fontsource/eb-garamond/latin-400-italic.css";
import "./style.css";
import { Header } from "@/components/Frame";
export const metadata = {
  title: "BookCourt | Frankenstein",
  description:
    "Read the evidence, question counsel and rule on a literary case.",
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <Header />
        {children}
      </body>
    </html>
  );
}
