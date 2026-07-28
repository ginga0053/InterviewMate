import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "InterviewMate | AI模擬面接",
  description: "OpenAI Realtime API を使った音声のAI模擬面接（MVP）",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="ja">
      <body>{children}</body>
    </html>
  );
}
