import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "NoteStream AI — Video Summarizer & Meeting Notes Assistant",
  description:
    "Turn YouTube videos, uploaded media, and live meetings into structured executive notes, action items, decisions, and grounded Q&A.",
};

export const viewport: Viewport = {
  colorScheme: "light dark",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full flex flex-col bg-zinc-50 text-zinc-900 dark:bg-zinc-950 dark:text-zinc-100 font-sans selection:bg-indigo-500/20">
        {children}
      </body>
    </html>
  );
}
