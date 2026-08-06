"use client";

import { useEffect, useRef } from "react";
import { LexicalComposer } from "@lexical/react/LexicalComposer";
import { useLexicalComposerContext } from "@lexical/react/LexicalComposerContext";
import { RichTextPlugin } from "@lexical/react/LexicalRichTextPlugin";
import { ContentEditable } from "@lexical/react/LexicalContentEditable";
import { ListPlugin } from "@lexical/react/LexicalListPlugin";
import { LinkPlugin } from "@lexical/react/LexicalLinkPlugin";
import { LexicalErrorBoundary } from "@lexical/react/LexicalErrorBoundary";
import { RICH_TEXT_NODES, RICH_TEXT_THEME, loadNoteContentIntoEditor } from "@/lib/crm/rich-text";

function InitContentPlugin({ content }: { content: string }) {
  const [editor] = useLexicalComposerContext();
  const loadedRef = useRef<string | null>(null);

  useEffect(() => {
    if (loadedRef.current === content) return;
    loadedRef.current = content;
    loadNoteContentIntoEditor(editor, content);
  }, [editor, content]);

  return null;
}

// Rendu lecture seule d'une note (grande pop-up, aperçu détaillé) : même
// jeu de nœuds/thème que RichTextNoteEditor pour un rendu identique entre
// édition et lecture, jamais de balise/JSON brut visible quel que soit le
// format d'origine (JSON Lexical, HTML legacy Pipedrive, texte brut).
export function RichTextNoteViewer({ content, className = "text-sm" }: { content: string; className?: string }) {
  return (
    <LexicalComposer
      initialConfig={{
        namespace: "wenoble-note-viewer",
        nodes: RICH_TEXT_NODES,
        theme: RICH_TEXT_THEME,
        editable: false,
        onError: (error) => console.error("Lexical error:", error),
      }}
    >
      <RichTextPlugin
        contentEditable={<ContentEditable className={`${className} outline-none`} />}
        placeholder={null}
        ErrorBoundary={LexicalErrorBoundary}
      />
      <ListPlugin />
      <LinkPlugin />
      <InitContentPlugin content={content} />
    </LexicalComposer>
  );
}
