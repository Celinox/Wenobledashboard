import Script from "next/script";

// Applique la classe .dark AVANT le premier rendu peint (stratégie
// beforeInteractive) pour éviter tout flash blanc/clair — passe par
// next/script plutôt que par un <script> rendu en JSX brut, seule méthode
// qui échappe à l'avertissement React 19 "Encountered a script tag while
// rendering React component".
export function NoFlashScript({ profileTheme }: { profileTheme: string }) {
  const code = `(function(){try{var stored=localStorage.getItem("theme")||${JSON.stringify(profileTheme)};var resolved=stored;if(stored==="system"||!stored){resolved=window.matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light";}if(resolved==="dark"){document.documentElement.classList.add("dark");document.documentElement.style.colorScheme="dark";}else{document.documentElement.style.colorScheme="light";}}catch(e){}})();`;

  return (
    <Script id="no-flash-theme" strategy="beforeInteractive">
      {code}
    </Script>
  );
}
