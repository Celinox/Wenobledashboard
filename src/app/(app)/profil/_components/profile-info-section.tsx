"use client";

import { useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { Loader2, Trash2, Upload } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { updateProfileInfo, uploadAvatar, removeAvatar } from "@/lib/profile/actions";
import type { ProfileDetail } from "@/lib/profile/queries";

function initials(name: string) {
  return name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");
}

export function ProfileInfoSection({ profile }: { profile: ProfileDetail }) {
  const [fullName, setFullName] = useState(profile.full_name ?? "");
  const [avatarUrl, setAvatarUrl] = useState(profile.avatar_url);
  const [savingInfo, startSavingInfo] = useTransition();
  const [uploading, setUploading] = useState(false);
  const [removing, setRemoving] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  function handleSaveInfo() {
    const formData = new FormData();
    formData.set("fullName", fullName);
    startSavingInfo(async () => {
      const result = await updateProfileInfo(formData);
      if (result?.error) toast.error(result.error);
      else toast.success("Informations mises à jour.");
    });
  }

  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      toast.error("Format non supporté — utilise un JPEG, PNG ou WebP.");
      e.target.value = "";
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      toast.error("Le fichier dépasse la taille maximale (5 Mo).");
      e.target.value = "";
      return;
    }

    setUploading(true);
    const formData = new FormData();
    formData.set("file", file);
    const result = await uploadAvatar(formData);
    setUploading(false);
    e.target.value = "";

    if (result?.error) {
      toast.error(result.error);
      return;
    }
    if (result?.avatarUrl) {
      setAvatarUrl(result.avatarUrl);
      toast.success("Photo de profil mise à jour.");
    }
  }

  async function handleRemove() {
    setRemoving(true);
    const result = await removeAvatar();
    setRemoving(false);
    if (result?.error) {
      toast.error(result.error);
      return;
    }
    setAvatarUrl(null);
    toast.success("Photo de profil retirée.");
  }

  return (
    <div className="space-y-8">
      <section className="space-y-3">
        <h2 className="text-sm font-medium text-foreground">Photo de profil</h2>
        <div className="flex items-center gap-4">
          <Avatar size="lg">
            {avatarUrl && <AvatarImage src={avatarUrl} alt={fullName || "Avatar"} />}
            <AvatarFallback className="bg-accent-orange text-white">
              {initials(fullName || profile.email || "?")}
            </AvatarFallback>
          </Avatar>
          <div className="flex items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="hidden"
              onChange={handleFileChange}
            />
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={uploading}
              onClick={() => fileInputRef.current?.click()}
            >
              {uploading ? <Loader2 className="size-4 animate-spin" /> : <Upload className="size-4" />}
              {avatarUrl ? "Remplacer" : "Ajouter une photo"}
            </Button>
            {avatarUrl && (
              <Button type="button" variant="ghost" size="sm" disabled={removing} onClick={handleRemove}>
                {removing ? <Loader2 className="size-4 animate-spin" /> : <Trash2 className="size-4" />}
                Retirer
              </Button>
            )}
          </div>
        </div>
        <p className="text-xs text-muted-foreground">JPEG, PNG ou WebP — 5 Mo maximum.</p>
      </section>

      <section className="space-y-3">
        <h2 className="text-sm font-medium text-foreground">Informations personnelles</h2>
        <div className="space-y-2">
          <Label htmlFor="fullName">Nom complet</Label>
          <Input
            id="fullName"
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            maxLength={120}
          />
        </div>
        <Button type="button" onClick={handleSaveInfo} disabled={savingInfo || !fullName.trim()}>
          {savingInfo && <Loader2 className="size-4 animate-spin" />}
          Enregistrer
        </Button>
      </section>
    </div>
  );
}
