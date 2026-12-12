export function mountWordingReport(
  container: HTMLElement,
  id: string,
  kind: "coding" | "design",
  copy?: (text: string) => Promise<void>,
): () => void;
