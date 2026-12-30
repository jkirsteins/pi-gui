import { namedImages } from "../../../contracts/client-core";

interface Node {
  type: string;
  value?: string;
  url?: string;
  alt?: string;
  identifier?: string;
  children?: Node[];
  data?: { hProperties?: Record<string, string> };
}

export function hasImagePathText(text: string): boolean {
  return /\.(png|jpe?g|gif|webp)/i.test(text);
}

const STRING_FIELDS: Record<string, (node: Node, target: (node: Node) => string) => string> = {
  text: (node) => String(node.value),
  inlineCode: (node) => String(node.value),
  link: (node, target) => target(node),
  linkReference: (node, target) => target(node),
};
const KINDS: Record<string, string> = { linkReference: "link" };
const BLOCKS = new Set(["paragraph", "heading", "table"]);

function all(node: Node): Node[] {
  return [
    node,
    ...[node.children]
      .flat()
      .filter((child) => child !== undefined)
      .flatMap(all),
  ];
}

/** Adds an image for each image path the text names. It changes no text and no link. */
export function remarkPathImages() {
  return (tree: Node) => {
    const nodes = all(tree);
    const definitions = new Map(
      nodes.filter((node) => node.type === "definition").map((node) => [node.identifier, node.url]),
    );
    const target = (node: Node) =>
      String([node.url, definitions.get(node.identifier), ""].find((url) => url !== undefined));
    const blocks = nodes.filter((node) => BLOCKS.has(node.type));
    const sources = namedImages(
      blocks.map((block) =>
        all(block)
          .filter((node) => Object.hasOwn(STRING_FIELDS, node.type))
          .map((node) => [
            String([KINDS[node.type], node.type].find(Boolean)),
            STRING_FIELDS[node.type]!(node, target),
          ]),
      ),
      nodes.filter((node) => ["image", "imageReference"].includes(node.type)).map(target),
    );
    const images = new Map(
      blocks.map((block, index) => [
        block,
        [sources[index]].flat().map((source): Node => {
          // The source as written: the markdown URL encoding would hide a Windows drive path.
          const hProperties = { src: String(source), dataPathImage: "" };
          return { type: "image", url: String(source), alt: "", data: { hProperties } };
        }),
      ]),
    );
    // Inside a paragraph or heading an image adds no text node, so annotations keep their place.
    const outside = blocks.filter((block) => block.type === "table");
    blocks
      .filter((block) => block.type !== "table")
      .forEach((block) => {
        block.children = [block.children, images.get(block)].flat() as Node[];
      });
    nodes
      .filter((node) => node.children?.some((child) => outside.includes(child)))
      .forEach((parent) => {
        parent.children = parent.children?.flatMap((child) =>
          [[child], ...[images.get(child)].filter(() => outside.includes(child))].flat(),
        ) as Node[];
      });
  };
}
