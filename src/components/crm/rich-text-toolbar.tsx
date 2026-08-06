"use client";

import { useCallback, useEffect, useState } from "react";
import { useLexicalComposerContext } from "@lexical/react/LexicalComposerContext";
import {
  $getSelection,
  $isRangeSelection,
  FORMAT_TEXT_COMMAND,
  SELECTION_CHANGE_COMMAND,
  COMMAND_PRIORITY_LOW,
} from "lexical";
import { $setBlocksType } from "@lexical/selection";
import { $createHeadingNode, $createQuoteNode } from "@lexical/rich-text";
import { $createParagraphNode } from "lexical";
import {
  INSERT_UNORDERED_LIST_COMMAND,
  INSERT_ORDERED_LIST_COMMAND,
  $isListNode,
  ListNode,
} from "@lexical/list";
import { $isHeadingNode, $isQuoteNode } from "@lexical/rich-text";
import { TOGGLE_LINK_COMMAND } from "@lexical/link";
import { $getNearestNodeOfType } from "@lexical/utils";
import {
  Heading1,
  Heading2,
  Heading3,
  Pilcrow,
  Bold,
  Italic,
  Underline,
  List,
  ListOrdered,
  Quote,
  Link as LinkIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";

type BlockType = "paragraph" | "h1" | "h2" | "h3" | "quote" | "ul" | "ol";

function ToolbarButton({
  active,
  onClick,
  title,
  children,
}: {
  active?: boolean;
  onClick: () => void;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      title={title}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      className={cn(
        "flex size-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-sidebar-accent hover:text-foreground",
        active && "bg-accent-orange/15 text-accent-orange"
      )}
    >
      {children}
    </button>
  );
}

// Barre d'outils simple partagée par toutes les notes CRM (§ barre d'outils
// du prompt) : titres 1-3, texte normal, gras/italique/souligné, listes,
// citation, lien. Lisible en clair et sombre (couleurs sémantiques du thème,
// jamais de couleur codée en dur).
export function RichTextToolbar() {
  const [editor] = useLexicalComposerContext();
  const [blockType, setBlockType] = useState<BlockType>("paragraph");
  const [isBold, setIsBold] = useState(false);
  const [isItalic, setIsItalic] = useState(false);
  const [isUnderline, setIsUnderline] = useState(false);

  const updateToolbar = useCallback(() => {
    const selection = $getSelection();
    if (!$isRangeSelection(selection)) return;

    setIsBold(selection.hasFormat("bold"));
    setIsItalic(selection.hasFormat("italic"));
    setIsUnderline(selection.hasFormat("underline"));

    const anchorNode = selection.anchor.getNode();
    const element = anchorNode.getKey() === "root" ? anchorNode : anchorNode.getTopLevelElementOrThrow();

    if ($isListNode(element)) {
      const parentList = $getNearestNodeOfType<ListNode>(anchorNode, ListNode);
      const listType = parentList ? parentList.getListType() : element.getListType();
      setBlockType(listType === "number" ? "ol" : "ul");
    } else if ($isHeadingNode(element)) {
      setBlockType(element.getTag() as BlockType);
    } else if ($isQuoteNode(element)) {
      setBlockType("quote");
    } else {
      setBlockType("paragraph");
    }
  }, []);

  useEffect(() => {
    return editor.registerCommand(
      SELECTION_CHANGE_COMMAND,
      () => {
        updateToolbar();
        return false;
      },
      COMMAND_PRIORITY_LOW
    );
  }, [editor, updateToolbar]);

  useEffect(() => {
    return editor.registerUpdateListener(({ editorState }) => {
      editorState.read(() => updateToolbar());
    });
  }, [editor, updateToolbar]);

  function setBlock(type: BlockType) {
    editor.update(() => {
      const selection = $getSelection();
      if (!$isRangeSelection(selection)) return;
      if (type === "paragraph") $setBlocksType(selection, () => $createParagraphNode());
      else if (type === "h1" || type === "h2" || type === "h3") $setBlocksType(selection, () => $createHeadingNode(type));
      else if (type === "quote") $setBlocksType(selection, () => $createQuoteNode());
    });
  }

  function toggleList(type: "ul" | "ol") {
    if (blockType === type) {
      editor.update(() => {
        const selection = $getSelection();
        if ($isRangeSelection(selection)) $setBlocksType(selection, () => $createParagraphNode());
      });
      return;
    }
    editor.dispatchCommand(
      type === "ul" ? INSERT_UNORDERED_LIST_COMMAND : INSERT_ORDERED_LIST_COMMAND,
      undefined
    );
  }

  function toggleLink() {
    editor.getEditorState().read(() => {
      const selection = $getSelection();
      const isCollapsed = $isRangeSelection(selection) && selection.isCollapsed();
      if (isCollapsed) return;
      const url = window.prompt("URL du lien :", "https://");
      if (url === null) return;
      editor.dispatchCommand(TOGGLE_LINK_COMMAND, url.trim() ? url.trim() : null);
    });
  }

  return (
    <div className="flex flex-wrap items-center gap-0.5 rounded-t-md border-b border-border bg-muted/40 p-1">
      <ToolbarButton title="Titre 1" active={blockType === "h1"} onClick={() => setBlock("h1")}>
        <Heading1 className="size-4" />
      </ToolbarButton>
      <ToolbarButton title="Titre 2" active={blockType === "h2"} onClick={() => setBlock("h2")}>
        <Heading2 className="size-4" />
      </ToolbarButton>
      <ToolbarButton title="Titre 3" active={blockType === "h3"} onClick={() => setBlock("h3")}>
        <Heading3 className="size-4" />
      </ToolbarButton>
      <ToolbarButton title="Texte normal" active={blockType === "paragraph"} onClick={() => setBlock("paragraph")}>
        <Pilcrow className="size-4" />
      </ToolbarButton>
      <div className="mx-1 h-4 w-px bg-border" />
      <ToolbarButton
        title="Gras"
        active={isBold}
        onClick={() => editor.dispatchCommand(FORMAT_TEXT_COMMAND, "bold")}
      >
        <Bold className="size-4" />
      </ToolbarButton>
      <ToolbarButton
        title="Italique"
        active={isItalic}
        onClick={() => editor.dispatchCommand(FORMAT_TEXT_COMMAND, "italic")}
      >
        <Italic className="size-4" />
      </ToolbarButton>
      <ToolbarButton
        title="Souligné"
        active={isUnderline}
        onClick={() => editor.dispatchCommand(FORMAT_TEXT_COMMAND, "underline")}
      >
        <Underline className="size-4" />
      </ToolbarButton>
      <div className="mx-1 h-4 w-px bg-border" />
      <ToolbarButton title="Liste à puces" active={blockType === "ul"} onClick={() => toggleList("ul")}>
        <List className="size-4" />
      </ToolbarButton>
      <ToolbarButton title="Liste numérotée" active={blockType === "ol"} onClick={() => toggleList("ol")}>
        <ListOrdered className="size-4" />
      </ToolbarButton>
      <ToolbarButton title="Citation" active={blockType === "quote"} onClick={() => setBlock("quote")}>
        <Quote className="size-4" />
      </ToolbarButton>
      <ToolbarButton title="Lien" onClick={toggleLink}>
        <LinkIcon className="size-4" />
      </ToolbarButton>
    </div>
  );
}
