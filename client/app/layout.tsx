import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Jigyasa",
  description: "Real-time multiplayer quizzes.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}