import {
  Home,
  Briefcase,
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
  type LucideIcon,
} from "lucide-react";

export type NavItem = { href: string; label: string; icon: LucideIcon };
export type NavGroup = { id: string; label: string; items: NavItem[] };

// Item isolés, sans regroupement (section 5 : "Principal"). Le travail
// commercial (CRM) et le travail interne (Projets internes) sont deux
// espaces distincts avec leurs propres routes, données et caches — ne
// jamais les refusionner sous un même "Mon travail" ambigu.
export const topLevelItems: NavItem[] = [
  { href: "/", label: "Accueil", icon: Home },
  { href: "/mon-travail/commercial", label: "Mon travail commercial", icon: ListChecks },
  { href: "/mon-travail/interne", label: "Mon travail interne", icon: ListTodo },
  { href: "/mon-travail/client", label: "Mon travail client", icon: Briefcase },
  { href: "/calendrier", label: "Calendrier", icon: Calendar },
];

export const navGroups: NavGroup[] = [
  {
    id: "productivity",
    label: "Productivity",
    items: [
      { href: "/productivity", label: "Ma semaine", icon: CheckSquare },
      { href: "/productivity/equipe", label: "Équipe", icon: UsersRound },
      { href: "/productivity/termine", label: "Historique", icon: CalendarCheck2 },
    ],
  },
  {
    id: "crm",
    label: "CRM",
    items: [
      { href: "/crm/affaires", label: "Affaires", icon: Briefcase },
      { href: "/crm/prospects", label: "Prospects", icon: Users },
    ],
  },
  {
    id: "ventes",
    label: "Ventes",
    items: [
      { href: "/ventes", label: "Pipeline Vente", icon: TrendingUp },
      { href: "/ventes/statistiques", label: "Statistiques", icon: BarChart3 },
    ],
  },
  {
    id: "finance",
    label: "Finance",
    items: [
      { href: "/finance", label: "Vue d'ensemble", icon: LayoutDashboard },
      { href: "/finance/transactions", label: "Transactions", icon: ArrowLeftRight },
      { href: "/finance/charges", label: "Charges", icon: FileText },
      { href: "/finance/parametres", label: "Paramètres financiers", icon: SlidersHorizontal },
    ],
  },
  {
    id: "admin",
    label: "Admin",
    items: [
      { href: "/admin", label: "Vue d'ensemble", icon: LayoutDashboard },
      { href: "/admin/abonnements", label: "Abonnements", icon: Repeat },
      { href: "/admin/paiements", label: "Paiements", icon: Wallet },
    ],
  },
  {
    id: "projets-internes",
    label: "Projets internes",
    items: [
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
    items: [
      { href: "/projets-clients/projets", label: "Tous les projets", icon: FolderOpen },
      { href: "/projets-clients/modeles", label: "Modèles", icon: LayoutTemplate },
    ],
  },
  {
    id: "parametres",
    label: "Paramètres",
    items: [
      { href: "/parametres/general", label: "Général", icon: SlidersHorizontal },
      { href: "/parametres/membres", label: "Membres", icon: UserCog },
      { href: "/parametres/roles", label: "Rôles et permissions", icon: KeyRound },
      { href: "/parametres/audit", label: "Journal d'audit", icon: ScrollText },
      { href: "/parametres/connexions", label: "Connexions", icon: Plug },
      { href: "/parametres/securite", label: "Sécurité", icon: ShieldCheck },
      { href: "/parametres/donnees", label: "Données", icon: Database },
      { href: "/parametres/facturation", label: "Facturation", icon: CreditCard },
    ],
  },
];

function allNavHrefs(): string[] {
  return [...topLevelItems.map((i) => i.href), ...navGroups.flatMap((g) => g.items.map((i) => i.href))];
}

// Un href n'est actif par préfixe (ex. "/admin" pour "/admin/paiements")
// que si aucun AUTRE href déclaré n'est une correspondance plus spécifique
// pour la même URL — sinon "/admin" (Vue d'ensemble) resterait actif en
// même temps que n'importe quel sous-onglet ADMIN, qui commence lui aussi
// par "/admin/". Un seul item de navigation est actif à la fois.
export function isItemActive(pathname: string, href: string): boolean {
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

export function groupContainsActiveItem(pathname: string, group: NavGroup): boolean {
  return group.items.some((item) => isItemActive(pathname, item.href));
}
