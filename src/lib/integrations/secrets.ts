// Chiffrement des secrets d'intégration (clés API, tokens...). Ce projet n'a
// pas de coffre-fort externe (vault/KMS) : la clé de chiffrement vit
// uniquement dans la variable d'environnement serveur INTEGRATION_SECRETS_KEY,
// jamais envoyée au client. Un secret n'est déchiffré qu'en mémoire, côté
// serveur, dans la seule action qui en a besoin (test de connexion) — jamais
// journalisé, jamais renvoyé dans une réponse.
import { createCipheriv, createDecipheriv, randomBytes } from "crypto";

function getKey(): Buffer {
  const raw = process.env.INTEGRATION_SECRETS_KEY;
  if (!raw) {
    throw new Error(
      "INTEGRATION_SECRETS_KEY manquante — impossible de chiffrer/déchiffrer un secret d'intégration."
    );
  }
  const key = Buffer.from(raw, "base64");
  if (key.length !== 32) {
    throw new Error("INTEGRATION_SECRETS_KEY doit être une clé de 32 octets encodée en base64.");
  }
  return key;
}

export type EncryptedSecret = {
  encryptedValue: string;
  iv: string;
  authTag: string;
};

export function encryptSecret(plaintext: string): EncryptedSecret {
  const key = getKey();
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  return {
    encryptedValue: encrypted.toString("base64"),
    iv: iv.toString("base64"),
    authTag: cipher.getAuthTag().toString("base64"),
  };
}

export function decryptSecret(encrypted: EncryptedSecret): string {
  const key = getKey();
  const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(encrypted.iv, "base64"));
  decipher.setAuthTag(Buffer.from(encrypted.authTag, "base64"));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(encrypted.encryptedValue, "base64")),
    decipher.final(),
  ]);
  return decrypted.toString("utf8");
}

// Pour l'affichage uniquement : ne jamais renvoyer un secret déchiffré au
// client — seulement ses 4 derniers caractères, façon "Clé API : ••••••••A7F2".
export function maskSecret(plaintext: string): string {
  const visible = plaintext.slice(-4);
  return `${"•".repeat(12)}${visible}`;
}
