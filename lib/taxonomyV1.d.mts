export const TAXONOMY_V1_VERSION: "1.0.0";

export type TaxonomyLevel = 1 | 2 | 3;

export type TaxonomyNodeDef = {
  readonly id: string;
  readonly slug: string;
  readonly name: string;
  readonly comingSoon?: boolean;
  readonly children?: readonly TaxonomyNodeDef[];
};

export type TaxonomyFlatNode = {
  readonly id: string;
  readonly slug: string;
  readonly name: string;
  readonly level: TaxonomyLevel;
  readonly parentId: string | null;
  readonly l1Id: string;
  readonly l2Id: string | null;
  readonly l3Id: string | null;
  readonly order: number;
  readonly isLeaf: boolean;
  readonly comingSoon: boolean;
  readonly pathIds: readonly string[];
  readonly pathNames: readonly string[];
  readonly childIds: readonly string[];
  readonly descendantLeafIds: readonly string[];
};

export type TaxonomyTreeItem = {
  id: string;
  slug: string;
  name: string;
  level: TaxonomyLevel;
  count: number;
  comingSoon?: boolean;
  children: TaxonomyTreeItem[];
};

export const TAXONOMY_V1_TREE: readonly TaxonomyNodeDef[];
export const TAXONOMY_V1_FLAT_NODES: readonly TaxonomyFlatNode[];
export const TAXONOMY_V1_NODE_BY_ID: ReadonlyMap<string, TaxonomyFlatNode>;
export const TAXONOMY_V1_L1_NODES: readonly TaxonomyFlatNode[];
export const TAXONOMY_V1_ASSIGNABLE_NODES: readonly TaxonomyFlatNode[];
export const TAXONOMY_V1_ASSIGNABLE_IDS: ReadonlySet<string>;
export const TAXONOMY_L1_TO_LEGACY_CATEGORY: Readonly<Record<string, string>>;
export const TAXONOMY_L1_TO_DISPLAY_NAME: Readonly<Record<string, string>>;

export function isValidTaxonomyNodeId(id: string | null | undefined): id is string;
export function isValidAssignableTaxonomyId(id: string | null | undefined): id is string;
export function getTaxonomyNode(id: string | null | undefined): TaxonomyFlatNode | null;
export function resolveLegacyCategoryToL1Id(raw: string | null | undefined): string | null;
export function resolveLegacySubcategoryToTaxonomyIds(
  legacyCategory: string | null | undefined,
  legacySubcategory: string | null | undefined,
): string[];
export function buildNonEmptyTaxonomyTree(
  countsByNodeId: Record<string, number>,
  scopeL1Id?: string | null,
): TaxonomyTreeItem[];
export function formatProductTaxonomy(
  taxonomyId: string | null | undefined,
  fallbackCategory?: string | null,
): {
  l1Id: string | null;
  l1Name: string | null;
  l2Name: string | null;
  l3Name: string | null;
  productType: string | null;
  fullPath: string | null;
};
export function getAssignableTaxonomyCatalogForAI(): Array<{ id: string; path: string }>;
