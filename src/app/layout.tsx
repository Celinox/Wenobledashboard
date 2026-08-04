import type { Metadata } from "next";
import { Host_Grotesk, Jost } from "next/font/google";
import "./globals.css";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { ThemeProvider } from "@/components/theme-provider";
import { NoFlashScript } from "@/components/no-flash-script";
import { createClient } from "@/lib/supabase/server";

const hostGrotesk = Host_Grotesk({
  variable: "--font-host-grotesk",
  subsets: ["latin"],
});

const jost = Jost({
  variable: "--font-jost",
  weight: ["600", "700", "800"],
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Wenoble Outils",
  description: "Projet Next.js avec authentification et base de données Supabase",
};

// La préférence de thème enregistrée sur le profil sert de valeur de départ
// (seedée avant hydratation) : elle est prioritaire sur la première visite
// d'un nouvel appareil, mais un choix explicite déjà fait dans ce navigateur
// (localStorage, géré par ThemeProvider) reste ensuite respecté sur cet
// appareil précis — les deux convergent car chaque changement de thème
// réenregistre aussi la préférence sur le profil.
async function getProfileThemePreference() {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return null;
    const { data } = await supabase
      .from("profiles")
      .select("theme_preference")
      .eq("id", user.id)
      .single();
    return data?.theme_preference ?? null;
  } catch {
    return null;
  }
}

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const profileTheme = await getProfileThemePreference();

  return (
    <html
      lang="fr"
      className={`${hostGrotesk.variable} ${jost.variable} antialiased`}
      suppressHydrationWarning
    >
      <body>
        <NoFlashScript profileTheme={profileTheme ?? "system"} />
        <ThemeProvider defaultTheme={(profileTheme as "light" | "dark" | "system") ?? "system"}>
          <TooltipProvider>{children}</TooltipProvider>
          <Toaster />
        </ThemeProvider>
      </body>
    </html>
  );
}
