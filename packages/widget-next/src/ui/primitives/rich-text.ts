import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";

/** What a tag in translated copy reads. */
type RichNode = string | RichElement;
type RichElement = Readonly<{ tag: string; children: ReadonlyArray<RichNode> }>;

/** A tag still open while the copy is read, and what it holds so far. */
type OpenTag = { tag: string; source: string; children: Array<RichNode> };

const tagPattern = /<(\/?)([A-Za-z][A-Za-z0-9]*)\s*(\/?)>/gu;

/**
 * Reads the tags in translated copy, as `customTranslations` write them:
 * `<link0>…</link0>`, `<bold>…</bold>` and self-closing `<br0/>`, nested to
 * any depth. A closing tag that matches no open one, and a tag never closed,
 * stay as the text they are.
 */
const parse = (text: string): ReadonlyArray<RichNode> => {
  const root: OpenTag = { tag: "", source: "", children: [] };
  const open: Array<OpenTag> = [root];
  const top = () => open[open.length - 1] ?? root;
  // An unclosed tag gives its source and what it holds to its parent.
  const flattenTop = () => {
    const unclosed = open.pop();
    if (unclosed === undefined) return;
    top().children.push(unclosed.source, ...unclosed.children);
  };
  let read = 0;
  for (const match of text.matchAll(tagPattern)) {
    const [source, closing, tag = "", selfClosing] = match;
    if (match.index > read) top().children.push(text.slice(read, match.index));
    read = match.index + source.length;
    if (selfClosing === "/" && closing === "") {
      top().children.push({ tag, children: [] });
    } else if (closing === "") {
      open.push({ tag, source, children: [] });
    } else {
      const at = open.findLastIndex(
        (entry, index) => index > 0 && entry.tag === tag
      );
      if (at === -1) {
        top().children.push(source);
      } else {
        while (open.length - 1 > at) flattenTop();
        const element = open.pop();
        if (element !== undefined) {
          top().children.push({ tag, children: element.children });
        }
      }
    }
  }
  if (read < text.length) top().children.push(text.slice(read));
  while (open.length > 1) flattenTop();
  return root.children;
};

const plainText = (nodes: ReadonlyArray<RichNode>): string =>
  nodes
    .map((node) => (typeof node === "string" ? node : plainText(node.children)))
    .join("");

/**
 * Draws one tag of translated copy: `content` is what the tag holds, already
 * drawn, and `text` its plain text, such as a link's URL written as the
 * link's text.
 */
type RichTextPart<M> = (
  content: ReadonlyArray<View.Content<M> | string>,
  text: string
) => View.Content<M> | string;

/**
 * Translated copy with tags drawn as Design System elements (spec §6): each
 * tag `parts` names draws its content, such as `link0` as an `ExternalLink`,
 * `bold` as `TextStrong` and `br0` as `TextBreak`. A tag `parts` does not
 * name shows only its content. Returns the children to place in a `Text`.
 */
export const RichText = <M>(
  _h: Html.H<M>,
  {
    text,
    parts,
  }: Readonly<{
    /** The translated copy, tags included. */
    text: string;
    parts: Readonly<Record<string, RichTextPart<M>>>;
  }>
): ReadonlyArray<View.Content<M> | string> => {
  const draw = (
    nodes: ReadonlyArray<RichNode>
  ): ReadonlyArray<View.Content<M> | string> =>
    nodes.flatMap((node) => {
      if (typeof node === "string") return [node];
      const content = draw(node.children);
      const part = parts[node.tag];
      return part === undefined
        ? content
        : [part(content, plainText(node.children))];
    });
  return draw(parse(text));
};
