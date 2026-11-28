import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Compintel: own your intelligence",
  description: "Turn your frontier-API workflows into evals, training data and owned models that get better as your business learns.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}
