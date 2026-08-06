// Une partie des notes importées de Pipedrive stocke son contenu en HTML
// brut ("<p>...</p>", "&nbsp;"...) alors que l'app ne l'a jamais traité que
// comme du texte simple : affiché tel quel, les balises et entités
// apparaissent littéralement à l'écran. Cette fonction ne touche jamais aux
// données stockées, seulement à l'affichage — une note déjà en texte brut
// (aucune balise détectée) ressort strictement inchangée.
export function cleanNoteText(raw: string): string {
  if (!raw) return "";
  const looksLikeHtml = /<[a-z][\s\S]*>/i.test(raw);
  if (!looksLikeHtml) return raw;

  let text = raw
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/p>/gi, "\n\n")
    .replace(/<\/div>/gi, "\n")
    .replace(/<\/li>/gi, "\n")
    .replace(/<li[^>]*>/gi, "• ")
    .replace(/<[^>]+>/g, "");

  text = text
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'");

  return text.replace(/\n{3,}/g, "\n\n").trim();
}
