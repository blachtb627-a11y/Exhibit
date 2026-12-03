// Everything a player can buy. Prices live here, so the server decides what
// Stripe charges (the browser only sends a product id).

export type ProductId = "case_files_1" | "lifelines_small" | "lifelines_medium" | "lifelines_large";

export interface Product {
  id: ProductId;
  name: string;
  priceCents: number;
  /** Lifelines added to the balance on purchase. */
  lifelines: number;
  /** Case pack unlocked for good on purchase. */
  packId?: string;
}

export const PRODUCTS: Record<ProductId, Product> = {
  case_files_1: { id: "case_files_1", name: "Exhibit Case Files: 15 cases", priceCents: 499, lifelines: 0, packId: "case-files-1" },
  lifelines_small: { id: "lifelines_small", name: "Exhibit: 5 lifelines", priceCents: 99, lifelines: 5 },
  lifelines_medium: { id: "lifelines_medium", name: "Exhibit: 15 lifelines", priceCents: 199, lifelines: 15 },
  lifelines_large: { id: "lifelines_large", name: "Exhibit: 40 lifelines", priceCents: 399, lifelines: 40 },
};

export function getProduct(id: unknown): Product | null {
  return typeof id === "string" && Object.hasOwn(PRODUCTS, id) ? PRODUCTS[id as ProductId] : null;
}

export function formatPrice(cents: number): string {
  return `$${(cents / 100).toFixed(2)}`;
}
