import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Practice Infrastructure",
  description: "Docker / Redis / LocalStack 動作検証ダッシュボード",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="ja">
      <body>{children}</body>
    </html>
  );
}
