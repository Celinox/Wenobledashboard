import {
  $getRoot,
  $createParagraphNode,
  $createTextNode,
  type LexicalEditor,
  type EditorThemeClasses,
  type Klass,
  type LexicalNode,
} from "lexical";
import { HeadingNode, QuoteNode } from "@lexical/rich-text";
import { ListNode, ListItemNode } from "@lexical/list";
import { LinkNode } from "@lexical/link";
import { $generateNodesFromDOM } from "@lexical/html";
import { cleanNoteText } from "./note-format";

// Éditeur riche des notes CRM (Lexical — successeur officiel de Draft.js,
// archivé par Meta depuis 2022). Un seul jeu de nœuds/thème partagé entre
// RichTextNoteEditor et RichTextNoteViewer pour garantir un rendu identique
// en édition et en lecture.
export const RICH_TEXT_NODES: Klass<LexicalNode>[] = [HeadingNode, QuoteNode, ListNode, ListItemNode, LinkNode];

export const RICH_TEXT_THEME: EditorThemeClasses = {
  heading: {
    h1: "mt-3 mb-1.5 text-xl font-bold first:mt-0",
    h2: "mt-3 mb-1.5 text-lg font-bold first:mt-0",
    h3: "mt-2 mb-1 text-base font-semibold first:mt-0",
  },
  list: {
    ul: "list-disc pl-5 my-1",
    ol: "list-decimal pl-5 my-1",
    listitem: "my-0.5",
  },
  quote: "my-2 border-l-2 border-border pl-3 italic text-muted-foreground",
  link: "text-accent-orange underline underline-offset-2",
  text: {
    bold: "font-bold",
    italic: "italic",
    underline: "underline",
  },
  paragraph: "mb-2 last:mb-0",
};

// Nettoyage minimal avant de faire entrer du HTML historique (notes
// importées de Pipedrive) dans le DOM parser de Lexical : retire scripts,
// gestionnaires d'événements et liens javascript:/data: dangereux. Les notes
// CRM ne viennent jamais du web ouvert, mais on ne fait jamais confiance à
// du HTML stocké tel quel (§ sécurité du prompt notes).
function sanitizeLegacyHtml(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    .replace(/\son\w+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, "")
    .replace(/(href|src)\s*=\s*("javascript:[^"]*"|'javascript:[^']*')/gi, '$1="#"')
    .replace(/(href|src)\s*=\s*("data:(?!image\/)[^"]*"|'data:(?!image\/)[^']*')/gi, '$1="#"');
}

function isLexicalJson(raw: string): { root: unknown } | null {
  try {
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === "object" && "root" in parsed) return parsed as { root: unknown };
  } catch {
    // pas du JSON — texte brut ou HTML
  }
  return null;
}

// Charge le contenu stocké (JSON Lexical, HTML legacy Pipedrive, ou texte
// brut) dans un éditeur Lexical déjà monté. Détection dans cet ordre précis
// (§ compatibilité du prompt notes) : JSON Lexical valide -> HTML -> texte
// brut, jamais l'inverse, jamais de balises/JSON affichés en cas d'échec.
export function loadNoteContentIntoEditor(editor: LexicalEditor, raw: string) {
  const lexicalJson = raw ? isLexicalJson(raw) : null;

  if (lexicalJson) {
    try {
      const state = editor.parseEditorState(raw);
      editor.setEditorState(state);
      return;
    } catch {
      // JSON malformé/incompatible : on retombe sur le texte nettoyé ci-dessous.
    }
  }

  const looksLikeHtml = !!raw && /<[a-z][\s\S]*>/i.test(raw);

  editor.update(() => {
    const root = $getRoot();
    root.clear();

    if (looksLikeHtml && typeof window !== "undefined") {
      const safe = sanitizeLegacyHtml(raw);
      const dom = new DOMParser().parseFromString(safe, "text/html");
      const nodes = $generateNodesFromDOM(editor, dom);
      for (const node of nodes) root.append(node);
    } else {
      const text = looksLikeHtml ? cleanNoteText(raw) : raw || "";
      const lines = text.split(/\n+/);
      for (const line of lines) {
        const p = $createParagraphNode();
        if (line) p.append($createTextNode(line));
        root.append(p);
      }
    }

    if (root.getChildrenSize() === 0) root.append($createParagraphNode());
  });
}

// Aperçu texte propre pour les listes/timelines (jamais de HTML/JSON visible,
// mise en forme complète réservée à la grande pop-up). Fonctionne sans
// monter d'éditeur — utilisable côté serveur.
export function getNotePreviewText(raw: string): string {
  if (!raw) return "";
  const lexicalJson = isLexicalJson(raw);
  if (lexicalJson) return extractLexicalText(lexicalJson.root).trim();
  return cleanNoteText(raw);
}

type LexicalJsonNode = {
  type?: string;
  text?: string;
  children?: LexicalJsonNode[];
};

const LEXICAL_BLOCK_TYPES = new Set(["paragraph", "heading", "quote", "listitem"]);

function extractLexicalText(node: unknown): string {
  const n = node as LexicalJsonNode;
  if (!n) return "";
  if (typeof n.text === "string") return n.text;
  const children = n.children ?? [];
  const joined = children.map(extractLexicalText).join("");
  return LEXICAL_BLOCK_TYPES.has(n.type ?? "") ? `${joined}\n` : joined;
}
