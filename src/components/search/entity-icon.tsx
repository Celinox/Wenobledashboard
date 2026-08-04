import {
  Briefcase,
  User,
  FolderKanban,
  CheckSquare,
  Flag,
  FileText,
  Users as UsersIcon,
  Calendar,
  CreditCard,
  Repeat,
  UserCircle,
} from "lucide-react";
import type { SearchEntityType } from "@/lib/search/types";

export const SEARCH_ENTITY_ICONS: Record<SearchEntityType, React.ComponentType<{ className?: string }>> = {
  deal: Briefcase,
  prospect: User,
  client_project: FolderKanban,
  client_task: CheckSquare,
  client_milestone: Flag,
  client_document: FileText,
  internal_project: FolderKanban,
  internal_task: CheckSquare,
  meeting: Calendar,
  subscription: Repeat,
  payment: CreditCard,
  user: UserCircle,
};

export { UsersIcon };
