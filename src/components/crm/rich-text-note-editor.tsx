"use client";

import { useEffect, useRef } from "react";
import { LexicalComposer } from "@lexical/react/LexicalComposer";
import { useLexicalComposerContext } from "@lexical/react/LexicalComposerContext";
import { RichTextPlugin } from "@lexical/react/LexicalRichTextPlugin";
import { ContentEditable } from "@lexical/react/LexicalContentEditable";
import { HistoryPlugin } from "@lexical/react/LexicalHistoryPlugin";
import { ListPlugin } from "@lexical/react/LexicalListPlugin";
import { LinkPlugin } from "@lexical/react/LexicalLinkPlugin";
import { OnChangePlugin } from "@lexical/react/LexicalOnChangePlugin";
import { LexicalErrorBoundary } from "@lexical/react/LexicalErrorBoundary";
import type { EditorState } from "lexical";
import { RICH_TEXT_NODES, RICH_TEXT_THEME, loadNoteContentIntoEditor } from "@/lib/crm/rich-text";
import { RichTextToolbar } from "./rich-text-toolbar";

// Recharge le contenu initial une seule fois au montage (détection du format
// legacy — JSON Lexical / HTML Pipedrive / texte brut — voir rich-text.ts),
// puis laisse l'utilisateur éditer librement sans re-synchronisation
// intempestive à chaque frappe.
function InitContentPlugin({ initialContent }: { initialContent: string }) {
  const [editor] = useLexicalComposerContext();
  const loadedRef = useRef(false);

  useEffect(() => {
    if (loadedRef.current) return;
    loadedRef.current = true;
    loadNoteContentIntoEditor(editor, initialContent);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editor]);

  return null;
}

// Éditeur riche commun à toutes les notes CRM (Prospect/Affaire/Contact/
// Entreprise/pop-up). Le contenu est reporté au parent en JSON Lexical
// (`JSON.stringify(editorState)`), jamais en HTML — c'est ce JSON qui est
// stocké tel quel dans `notes.content`.
export function RichTextNoteEditor({
  initialContent,
  onChange,
  placeholder = "Écris une note…",
  autoFocus,
  minHeightClassName = "min-h-[120px]",
}: {
  initialContent: string;
  onChange: (json: string) => void;
  placeholder?: string;
  autoFocus?: boolean;
  minHeightClassName?: string;
}) {
  function handleChange(editorState: EditorState) {
    onChange(JSON.stringify(editorState));
  }

  return (
    <LexicalComposer
      initialConfig={{
        namespace: "wenoble-note",
        nodes: RICH_TEXT_NODES,
        theme: RICH_TEXT_THEME,
        editable: true,
        onError: (error) => console.error("Lexical error:", error),
      }}
    >
      <div className="overflow-hidden rounded-md border border-input bg-background">
        <RichTextToolbar />
        <div className="relative">
          <RichTextPlugin
            contentEditable={
              <ContentEditable
                autoFocus={autoFocus}
                className={`${minHeightClassName} resize-none px-3 py-2 text-sm outline-none`}
                aria-placeholder={placeholder}
                placeholder={
                  <div className="pointer-events-none absolute top-2 left-3 text-sm text-muted-foreground">
                    {placeholder}
                  </div>
                }
              />
            }
            ErrorBoundary={LexicalErrorBoundary}
          />
          <HistoryPlugin />
          <ListPlugin />
          <LinkPlugin />
          <OnChangePlugin onChange={handleChange} ignoreSelectionChange />
          <InitContentPlugin initialContent={initialContent} />
        </div>
      </div>
    </LexicalComposer>
  );
}
