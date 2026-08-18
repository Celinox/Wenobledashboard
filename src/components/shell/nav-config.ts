import {
  Home,
  Briefcase,
  LifeBuoy,
  Users,
  ListChecks,
  TrendingUp,
  BarChart3,
  LayoutDashboard,
  Repeat,
  Wallet,
  SlidersHorizontal,
  UserCog,
  Plug,
  ShieldCheck,
  Database,
  CreditCard,
  FolderKanban,
  FolderOpen,
  ListTodo,
  Video,
  AlertTriangle,
  Gavel,
  Archive,
  LayoutTemplate,
  KeyRound,
  ScrollText,
  CheckSquare,
  UsersRound,
  CalendarCheck2,
  Calendar,
  ArrowLeftRight,
  FileText,
  Timer,
  Settings,
  History,
  Mail,
  FileClock,
  type LucideIcon,
} from "lucide-react";

// Un NavLeaf (barre 2) peut lui-même porter des `children` (barre 3) — c'est
// le cas de "Vente" sous CRM : le clic navigue vers `href` (sa route par
// défaut, ex. Pipeline Vente) ET ouvre la troisième barre listant ses
// propres enfants, sans jamais dérouler ces enfants dans la barre 2.
export type NavLeaf = {
  href: string;
  label: string;
  icon: LucideIcon;
  badgeKey?: string;
  children?: NavLeaf[];
};

// Un module principal (barre 1) ouvre une barre secondaire (barre 2) listant
// `children` — sauf si `children` est vide/absent, auquel cas le module est
// un lien direct sans barre secondaire (ex : Accueil, Calendrier, section 13
// du prompt "Calendrier peut rester un module sans barre secondaire complexe").
// `defaultHref` est TOUJOURS écrit explicitement ici, jamais déduit de
// `children[0]` par du code — un module vide, réordonné ou dont le premier
// enfant change de route ne doit jamais faire varier silencieusement la
// route d'entrée (section 3 du prompt).
export type NavModule = {
  id: string;
  label: string;
  icon: LucideIcon;
  defaultHref: string;
  children?: NavLeaf[];
};

export const navModules: NavModule[] = [
  {
    id: "accueil",
    label: "Accueil",
    icon: Home,
    defaultHref: "/",
  },
  {
    id: "mon-travail",
    label: "Mon travail",
    icon: ListChecks,
    defaultHref: "/mon-travail/commercial",
    children: [
      { href: "/mon-travail/commercial", label: "Commercial", icon: TrendingUp },
      { href: "/mon-travail/interne", label: "Interne", icon: ListTodo },
      { href: "/mon-travail/client", label: "Client", icon: Briefcase },
    ],
  },
  {
    id: "productivity",
    label: "Productivity",
    icon: Timer,
    defaultHref: "/productivity",
    children: [
      { href: "/productivity", label: "Ma semaine", icon: CheckSquare },
      { href: "/productivity/equipe", label: "Équipe", icon: UsersRound },
      { href: "/productivity/termine", label: "Historique", icon: CalendarCheck2 },
    ],
  },
  {
    id: "crm",
    label: "CRM",
    icon: Briefcase,
    defaultHref: "/crm/affaires",
    children: [
      { href: "/crm/affaires", label: "Affaires", icon: Briefcase },
      { href: "/crm/prospects", label: "Prospects", icon: Users },
      { href: "/crm/database", label: "Database", icon: Database },
      {
        href: "/ventes",
        label: "Vente",
        icon: TrendingUp,
        badgeKey: "sales-overdue",
        children: [
          { href: "/ventes", label: "Pipeline Vente", icon: TrendingUp },
          { href: "/ventes/statistiques", label: "Statistiques", icon: BarChart3 },
          { href: "/ventes/historique", label: "Historique", icon: History },
        ],
      },
      { href: "/crm/historique", label: "Historique CRM", icon: History },
    ],
  },
  {
    id: "calendrier",
    label: "Calendrier",
    icon: Calendar,
    defaultHref: "/calendrier",
  },
  {
    id: "support",
    label: "Support",
    icon: LifeBuoy,
    defaultHref: "/support",
  },
  {
    id: "finance",
    label: "Finance",
    icon: Wallet,
    defaultHref: "/finance",
    children: [
      { href: "/finance", label: "Vue d'ensemble", icon: LayoutDashboard },
      { href: "/finance/analyse-mensuelle", label: "Analyse mensuelle", icon: BarChart3 },
      { href: "/finance/tendances", label: "Tendances", icon: TrendingUp },
      { href: "/finance/historique", label: "Historique", icon: History },
      { href: "/finance/transactions", label: "Transactions", icon: ArrowLeftRight },
      { href: "/finance/charges", label: "Charges", icon: FileText },
      { href: "/finance/charges-recurrentes", label: "Charges récurrentes", icon: Repeat },
      { href: "/finance/previsionnel", label: "Prévisionnel", icon: LayoutDashboard },
      { href: "/finance/parametres", label: "Paramètres financiers", icon: SlidersHorizontal },
    ],
  },
  {
    id: "projets-internes",
    label: "Projets internes",
    icon: FolderKanban,
    defaultHref: "/projets-internes",
    children: [
      { href: "/projets-internes", label: "Vue d'ensemble", icon: LayoutDashboard },
      { href: "/projets-internes/equipe", label: "Équipe", icon: Users },
      { href: "/projets-internes/projets", label: "Projets", icon: FolderKanban },
      { href: "/projets-internes/reunions", label: "Réunions", icon: Video },
      { href: "/projets-internes/blocages", label: "Blocages", icon: AlertTriangle },
      { href: "/projets-internes/decisions", label: "Décisions", icon: Gavel },
      { href: "/projets-internes/archives", label: "Archives", icon: Archive },
    ],
  },
  {
    id: "projets-clients",
    label: "Projets clients",
    icon: FolderOpen,
    defaultHref: "/projets-clients/projets",
    children: [
      { href: "/projets-clients/projets", label: "Tous les projets", icon: FolderOpen },
      { href: "/projets-clients/modeles", label: "Modèles", icon: LayoutTemplate },
    ],
  },
  {
    id: "admin",
    label: "Admin",
    icon: ShieldCheck,
    defaultHref: "/admin",
    children: [
      { href: "/admin", label: "Vue d'ensemble", icon: LayoutDashboard },
      { href: "/admin/abonnements", label: "Abonnements", icon: Repeat },
      { href: "/admin/paiements", label: "Paiements", icon: Wallet },
      { href: "/admin/journal-activite", label: "Journal d'activité", icon: FileClock },
    ],
  },
  {
    id: "parametres",
    label: "Paramètres",
    icon: Settings,
    defaultHref: "/parametres/general",
    children: [
      { href: "/parametres/general", label: "Général", icon: SlidersHorizontal },
      { href: "/parametres/membres", label: "Membres", icon: UserCog },
      { href: "/parametres/roles", label: "Rôles et permissions", icon: KeyRound },
      { href: "/parametres/audit", label: "Journal d'audit", icon: ScrollText },
      { href: "/parametres/connexions", label: "Connexions", icon: Plug },
      { href: "/parametres/email", label: "E-mail", icon: Mail },
      { href: "/parametres/securite", label: "Sécurité", icon: ShieldCheck },
      { href: "/parametres/donnees", label: "Données", icon: Database },
      { href: "/parametres/facturation", label: "Facturation", icon: CreditCard },
    ],
  },
];

function collectLeafHrefs(leaves: NavLeaf[], into: Set<string>) {
  for (const leaf of leaves) {
    into.add(leaf.href);
    if (leaf.children) collectLeafHrefs(leaf.children, into);
  }
}

function allNavHrefs(): string[] {
  const hrefs = new Set<string>();
  for (const mod of navModules) {
    hrefs.add(mod.defaultHref);
    collectLeafHrefs(mod.children ?? [], hrefs);
  }
  return Array.from(hrefs);
}

// Un href n'est actif par préfixe (ex. "/admin" pour "/admin/paiements") que
// si aucun AUTRE href déclaré n'est une correspondance plus spécifique pour
// la même URL — un seul lien de navigation est actif à la fois, y compris
// sur des routes profondes (fiche détail, onglet interne, query string : la
// query string n'entre jamais dans la comparaison de pathname).
export function isHrefActive(pathname: string, href: string): boolean {
  if (href === "/") return pathname === "/";
  if (pathname === href) return true;
  if (!pathname.startsWith(`${href}/`)) return false;

  const moreSpecificMatchExists = allNavHrefs().some(
    (other) =>
      other !== href &&
      other.length > href.length &&
      (pathname === other || pathname.startsWith(`${other}/`))
  );
  return !moreSpecificMatchExists;
}

export function isLeafActive(pathname: string, leaf: NavLeaf): boolean {
  if (isHrefActive(pathname, leaf.href)) return true;
  return (leaf.children ?? []).some((child) => isHrefActive(pathname, child.href));
}

export function isModuleActive(pathname: string, mod: NavModule): boolean {
  if (isHrefActive(pathname, mod.defaultHref)) return true;
  return (mod.children ?? []).some((leaf) => isLeafActive(pathname, leaf));
}

export function getActiveModule(pathname: string): NavModule | undefined {
  return navModules.find((mod) => isModuleActive(pathname, mod));
}

// La barre 2 active dans le module courant (ex. "Vente" sous CRM) — si elle
// a des `children`, la barre 3 doit s'afficher (§3/§6 du prompt).
export function getActiveLeaf(pathname: string, mod: NavModule | undefined): NavLeaf | undefined {
  return mod?.children?.find((leaf) => isLeafActive(pathname, leaf));
}
