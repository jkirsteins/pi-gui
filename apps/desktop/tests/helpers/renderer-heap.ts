import type { Page } from "@playwright/test";

interface HeapSnapshot {
  readonly snapshot: {
    readonly meta: {
      readonly node_fields: string[];
      readonly edge_fields: string[];
      readonly edge_types: [string[], ...unknown[]];
    };
  };
  readonly nodes: number[];
  readonly edges: number[];
  readonly strings: string[];
}

/** Counts live objects that have a property with this name, after forced garbage collection. */
export async function countLiveObjectsWithProperty(page: Page, property: string): Promise<number> {
  const session = await page.context().newCDPSession(page);
  try {
    await session.send("HeapProfiler.enable");
    await session.send("HeapProfiler.collectGarbage");
    await session.send("HeapProfiler.collectGarbage");
    const chunks: string[] = [];
    const onChunk = (event: { chunk: string }) => {
      chunks.push(event.chunk);
    };
    session.on("HeapProfiler.addHeapSnapshotChunk", onChunk);
    await session.send("HeapProfiler.takeHeapSnapshot", { reportProgress: false });
    session.off("HeapProfiler.addHeapSnapshotChunk", onChunk);
    const heap = JSON.parse(chunks.join("")) as HeapSnapshot;

    const names = new Set<number>();
    heap.strings.forEach((value, index) => {
      if (value === property) names.add(index);
    });
    const {
      node_fields: nodeFields,
      edge_fields: edgeFields,
      edge_types: edgeTypes,
    } = heap.snapshot.meta;
    const edgeCountAt = nodeFields.indexOf("edge_count");
    const typeAt = edgeFields.indexOf("type");
    const nameAt = edgeFields.indexOf("name_or_index");
    const propertyType = edgeTypes[0].indexOf("property");
    let edgeTotal = 0;
    for (let node = 0; node < heap.nodes.length; node += nodeFields.length) {
      edgeTotal += heap.nodes[node + edgeCountAt]!;
    }
    let count = 0;
    for (let edge = 0; edge < edgeTotal; edge += 1) {
      const base = edge * edgeFields.length;
      if (heap.edges[base + typeAt] === propertyType && names.has(heap.edges[base + nameAt]!)) {
        count += 1;
      }
    }
    return count;
  } finally {
    await session.detach().catch(() => undefined);
  }
}
