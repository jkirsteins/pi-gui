//! Prints how long the first render of a 480-line TypeScript block takes, including the grammar load.

use pi_remote_core::markdown;
use std::time::Instant;

const FUNCTION: &str = "export async function load(id: string): Promise<Item[]> {
  const response = await fetch(`/api/items/${id}`, { method: \"GET\" });
  if (!response.ok) {
    throw new Error(\"request failed: \" + response.status);
  }
  const body: { items: Item[] } = await response.json();
  const total: number = body.items.length;
  console.log(\"loaded\", total, 'items');
  const empty = total === 0;
  // keep only the visible items
  return body.items.filter((item) => item.visible && item.count > 0);
}
";

fn main() {
    let mut text = String::from("```ts\n");
    for _ in 0..40 {
        text.push_str(FUNCTION);
    }
    text.push_str("```\n");
    let start = Instant::now();
    assert_eq!(text.lines().count(), 482);
    let blocks = markdown::render(&text, false);
    let elapsed = start.elapsed();
    assert_eq!(blocks.len(), 1);
    println!("first render: {:.0} ms", elapsed.as_secs_f64() * 1000.0);
}
