import type { Metadata } from "next";
import "./globals.css";
import { ThemeProvider } from "@/components/layout/ThemeProvider";
import { AppStateProvider } from "@/components/layout/AppStateProvider";
import { Navbar } from "@/components/layout/Navbar";

export const metadata: Metadata = {
  title: "Twiggy Genie — AI-Native Food Commerce",
  description:
    "Order safely across 6 Indian cities with deterministic diet, allergen, budget guardrails, remote MCP server, and Genie AI.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className="min-h-screen antialiased">
        <ThemeProvider>
          <AppStateProvider>
            <Navbar />
            <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6">{children}</main>
          </AppStateProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
