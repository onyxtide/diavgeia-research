import "./globals.css";
export const metadata = {
  title: "Diavgeia Research",
  description: "Σύνθετη αναζήτηση πράξεων και φορέων της Διαύγειας.",
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="el">
      <body>{children}</body>
    </html>
  );
}
