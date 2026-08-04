import { redirect } from "next/navigation";
import { Suspense } from "react";
import { getCurrentProfile } from "@/lib/profile/queries";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { EmptyState } from "@/components/crm/empty-state";
import { UserCog } from "lucide-react";
import { ProfileInfoSection } from "./_components/profile-info-section";
import { SecuritySection } from "./_components/security-section";
import { GoogleCalendarSection } from "./_components/google-calendar-section";
import { isGoogleCalendarConfigured } from "@/lib/google-calendar/oauth";

export default async function ProfilPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const result = await getCurrentProfile();
  if (!result) redirect("/login");

  if ("migrationRequired" in result) {
    return (
      <div className="p-8">
        <EmptyState
          icon={UserCog}
          title="L'espace Profil nécessite la migration de base de données 0016"
          description="Exécute supabase/migrations/0016_profile_theme_avatar.sql dans le SQL Editor Supabase, puis recharge cette page."
        />
      </div>
    );
  }

  const { profile, authEmail } = result;
  const { tab } = await searchParams;
  const defaultTab = tab === "securite" ? "securite" : tab === "calendrier" ? "calendrier" : "informations";

  return (
    <div className="mx-auto max-w-2xl space-y-6 p-6">
      <div>
        <h1 className="font-heading text-2xl font-bold text-foreground">Mon profil</h1>
        <p className="text-sm text-muted-foreground">
          Gère tes informations personnelles, ta photo et ta sécurité de connexion.
        </p>
      </div>

      <Tabs defaultValue={defaultTab}>
        <TabsList>
          <TabsTrigger value="informations">Informations personnelles</TabsTrigger>
          <TabsTrigger value="securite">Sécurité</TabsTrigger>
          <TabsTrigger value="calendrier">Calendrier</TabsTrigger>
        </TabsList>

        <TabsContent value="informations" className="pt-6">
          <ProfileInfoSection profile={profile} />
        </TabsContent>

        <TabsContent value="securite" className="pt-6">
          <SecuritySection currentEmail={authEmail ?? profile.email} />
        </TabsContent>

        <TabsContent value="calendrier" className="pt-6">
          <Suspense fallback={null}>
            <GoogleCalendarSection isConfigured={isGoogleCalendarConfigured()} />
          </Suspense>
        </TabsContent>
      </Tabs>
    </div>
  );
}
