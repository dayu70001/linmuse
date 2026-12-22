export const TAXONOMY_V1_VERSION = "1.0.0";
/**
 * LINMUSE Taxonomy V1.0 — Frozen authoritative category standard.
 * Up to 3 levels; categories without level-3 children terminate at level 2.
 * Never mix brands, colours, genders, materials, or placeholder buckets ("Other", "Unknown", "Selected Apparel").
 */
export const TAXONOMY_V1_TREE = [
    {
        id: "clothing",
        slug: "clothing",
        name: "Clothing",
        children: [
            {
                id: "clothing.outerwear",
                slug: "outerwear",
                name: "Outerwear",
                children: [
                    { id: "clothing.outerwear.jackets", slug: "jackets", name: "Jackets" },
                    { id: "clothing.outerwear.coats", slug: "coats", name: "Coats" },
                    { id: "clothing.outerwear.gilets", slug: "gilets", name: "Gilets" },
                ],
            },
            {
                id: "clothing.tops",
                slug: "tops",
                name: "Tops",
                children: [
                    { id: "clothing.tops.t-shirts", slug: "t-shirts", name: "T-Shirts" },
                    { id: "clothing.tops.polo-shirts", slug: "polo-shirts", name: "Polo Shirts" },
                    { id: "clothing.tops.shirts", slug: "shirts", name: "Shirts" },
                    { id: "clothing.tops.hoodies", slug: "hoodies", name: "Hoodies" },
                    { id: "clothing.tops.sweatshirts", slug: "sweatshirts", name: "Sweatshirts" },
                    { id: "clothing.tops.knitwear", slug: "knitwear", name: "Knitwear" },
                ],
            },
            {
                id: "clothing.bottoms",
                slug: "bottoms",
                name: "Bottoms",
                children: [
                    { id: "clothing.bottoms.trousers", slug: "trousers", name: "Trousers" },
                    { id: "clothing.bottoms.jeans", slug: "jeans", name: "Jeans" },
                    { id: "clothing.bottoms.joggers", slug: "joggers", name: "Joggers" },
                    { id: "clothing.bottoms.shorts", slug: "shorts", name: "Shorts" },
                ],
            },
            {
                id: "clothing.sets",
                slug: "sets",
                name: "Sets",
                children: [
                    { id: "clothing.sets.tracksuits", slug: "tracksuits", name: "Tracksuits" },
                    { id: "clothing.sets.casual-sets", slug: "casual-sets", name: "Casual Sets" },
                    { id: "clothing.sets.formal-suits", slug: "formal-suits", name: "Formal Suits" },
                ],
            },
        ],
    },
    {
        id: "shoes",
        slug: "shoes",
        name: "Shoes",
        children: [
            {
                id: "shoes.trainers",
                slug: "trainers",
                name: "Trainers",
                children: [
                    { id: "shoes.trainers.lifestyle-trainers", slug: "lifestyle-trainers", name: "Lifestyle Trainers" },
                    { id: "shoes.trainers.running-shoes", slug: "running-shoes", name: "Running Shoes" },
                    { id: "shoes.trainers.basketball-shoes", slug: "basketball-shoes", name: "Basketball Shoes" },
                    { id: "shoes.trainers.skate-shoes", slug: "skate-shoes", name: "Skate Shoes" },
                ],
            },
            {
                id: "shoes.boots",
                slug: "boots",
                name: "Boots",
                children: [
                    { id: "shoes.boots.chelsea-boots", slug: "chelsea-boots", name: "Chelsea Boots" },
                    { id: "shoes.boots.ankle-boots", slug: "ankle-boots", name: "Ankle Boots" },
                    { id: "shoes.boots.combat-boots", slug: "combat-boots", name: "Combat Boots" },
                ],
            },
            {
                id: "shoes.formal-shoes",
                slug: "formal-shoes",
                name: "Formal Shoes",
                children: [
                    { id: "shoes.formal-shoes.loafers", slug: "loafers", name: "Loafers" },
                    { id: "shoes.formal-shoes.derby-shoes", slug: "derby-shoes", name: "Derby Shoes" },
                    { id: "shoes.formal-shoes.oxford-shoes", slug: "oxford-shoes", name: "Oxford Shoes" },
                ],
            },
            {
                id: "shoes.sandals-slides",
                slug: "sandals-slides",
                name: "Sandals & Slides",
                children: [
                    { id: "shoes.sandals-slides.sandals", slug: "sandals", name: "Sandals" },
                    { id: "shoes.sandals-slides.slides", slug: "slides", name: "Slides" },
                    { id: "shoes.sandals-slides.slippers", slug: "slippers", name: "Slippers" },
                    { id: "shoes.sandals-slides.clogs", slug: "clogs", name: "Clogs" },
                ],
            },
            {
                id: "shoes.sports-footwear",
                slug: "sports-footwear",
                name: "Sports Footwear",
                children: [
                    { id: "shoes.sports-footwear.football-boots", slug: "football-boots", name: "Football Boots" },
                    { id: "shoes.sports-footwear.golf-shoes", slug: "golf-shoes", name: "Golf Shoes" },
                ],
            },
            {
                id: "shoes.flats-heels",
                slug: "flats-heels",
                name: "Flats & Heels",
                children: [
                    { id: "shoes.flats-heels.flats", slug: "flats", name: "Flats" },
                    { id: "shoes.flats-heels.heels", slug: "heels", name: "Heels" },
                ],
            },
        ],
    },
    {
        id: "bags",
        slug: "bags",
        name: "Bags",
        children: [
            {
                id: "bags.handbags",
                slug: "handbags",
                name: "Handbags",
                children: [
                    { id: "bags.handbags.top-handle-bags", slug: "top-handle-bags", name: "Top Handle Bags" },
                    { id: "bags.handbags.tote-bags", slug: "tote-bags", name: "Tote Bags" },
                ],
            },
            {
                id: "bags.shoulder-crossbody-bags",
                slug: "shoulder-crossbody-bags",
                name: "Shoulder & Crossbody Bags",
                children: [
                    { id: "bags.shoulder-crossbody-bags.shoulder-bags", slug: "shoulder-bags", name: "Shoulder Bags" },
                    { id: "bags.shoulder-crossbody-bags.crossbody-bags", slug: "crossbody-bags", name: "Crossbody Bags" },
                ],
            },
            {
                id: "bags.small-bags-wallets",
                slug: "small-bags-wallets",
                name: "Small Bags & Wallets",
                children: [
                    { id: "bags.small-bags-wallets.mini-bags", slug: "mini-bags", name: "Mini Bags" },
                    { id: "bags.small-bags-wallets.clutches", slug: "clutches", name: "Clutches" },
                    { id: "bags.small-bags-wallets.wallets", slug: "wallets", name: "Wallets" },
                    { id: "bags.small-bags-wallets.cardholders", slug: "cardholders", name: "Cardholders" },
                    { id: "bags.small-bags-wallets.coin-purses", slug: "coin-purses", name: "Coin Purses" },
                ],
            },
            { id: "bags.backpacks", slug: "backpacks", name: "Backpacks" },
            {
                id: "bags.belt-sling-bags",
                slug: "belt-sling-bags",
                name: "Belt & Sling Bags",
                children: [
                    { id: "bags.belt-sling-bags.belt-bags", slug: "belt-bags", name: "Belt Bags" },
                    { id: "bags.belt-sling-bags.sling-bags", slug: "sling-bags", name: "Sling Bags" },
                ],
            },
            {
                id: "bags.travel-bags",
                slug: "travel-bags",
                name: "Travel Bags",
                children: [
                    { id: "bags.travel-bags.duffle-bags", slug: "duffle-bags", name: "Duffle Bags" },
                    { id: "bags.travel-bags.luggage", slug: "luggage", name: "Luggage" },
                    { id: "bags.travel-bags.toiletry-bags", slug: "toiletry-bags", name: "Toiletry Bags" },
                ],
            },
            { id: "bags.briefcases", slug: "briefcases", name: "Briefcases" },
        ],
    },
    {
        id: "watches",
        slug: "watches",
        name: "Watches",
        children: [
            { id: "watches.everyday-watches", slug: "everyday-watches", name: "Everyday Watches" },
            { id: "watches.dress-watches", slug: "dress-watches", name: "Dress Watches" },
            { id: "watches.sports-watches", slug: "sports-watches", name: "Sports Watches" },
            { id: "watches.diving-watches", slug: "diving-watches", name: "Diving Watches" },
            { id: "watches.smart-watches", slug: "smart-watches", name: "Smart Watches" },
            { id: "watches.watch-accessories", slug: "watch-accessories", name: "Watch Accessories" },
        ],
    },
    {
        id: "accessories",
        slug: "accessories",
        name: "Accessories",
        children: [
            {
                id: "accessories.jewellery",
                slug: "jewellery",
                name: "Jewellery",
                children: [
                    { id: "accessories.jewellery.rings", slug: "rings", name: "Rings" },
                    { id: "accessories.jewellery.necklaces", slug: "necklaces", name: "Necklaces" },
                    { id: "accessories.jewellery.bracelets", slug: "bracelets", name: "Bracelets" },
                    { id: "accessories.jewellery.earrings", slug: "earrings", name: "Earrings" },
                    { id: "accessories.jewellery.brooches", slug: "brooches", name: "Brooches" },
                    { id: "accessories.jewellery.anklets", slug: "anklets", name: "Anklets" },
                    { id: "accessories.jewellery.jewellery-sets", slug: "jewellery-sets", name: "Jewellery Sets" },
                ],
            },
            {
                id: "accessories.headwear",
                slug: "headwear",
                name: "Headwear",
                children: [
                    { id: "accessories.headwear.caps", slug: "caps", name: "Caps" },
                    { id: "accessories.headwear.beanies", slug: "beanies", name: "Beanies" },
                    { id: "accessories.headwear.bucket-hats", slug: "bucket-hats", name: "Bucket Hats" },
                    { id: "accessories.headwear.hats", slug: "hats", name: "Hats" },
                ],
            },
            {
                id: "accessories.eyewear",
                slug: "eyewear",
                name: "Eyewear",
                children: [
                    { id: "accessories.eyewear.sunglasses", slug: "sunglasses", name: "Sunglasses" },
                    { id: "accessories.eyewear.glasses", slug: "glasses", name: "Glasses" },
                    { id: "accessories.eyewear.eyewear-cases", slug: "eyewear-cases", name: "Eyewear Cases" },
                ],
            },
            {
                id: "accessories.small-leather-goods",
                slug: "small-leather-goods",
                name: "Small Leather Goods",
                children: [
                    { id: "accessories.small-leather-goods.key-cases", slug: "key-cases", name: "Key Cases" },
                ],
            },
            { id: "accessories.belts", slug: "belts", name: "Belts" },
            {
                id: "accessories.scarves-shawls",
                slug: "scarves-shawls",
                name: "Scarves & Shawls",
                children: [
                    { id: "accessories.scarves-shawls.scarves", slug: "scarves", name: "Scarves" },
                    { id: "accessories.scarves-shawls.shawls", slug: "shawls", name: "Shawls" },
                ],
            },
            { id: "accessories.gloves", slug: "gloves", name: "Gloves" },
            {
                id: "accessories.hair-accessories",
                slug: "hair-accessories",
                name: "Hair Accessories",
                children: [
                    { id: "accessories.hair-accessories.hair-clips", slug: "hair-clips", name: "Hair Clips" },
                    { id: "accessories.hair-accessories.headbands", slug: "headbands", name: "Headbands" },
                    { id: "accessories.hair-accessories.hair-ties", slug: "hair-ties", name: "Hair Ties" },
                ],
            },
            { id: "accessories.socks", slug: "socks", name: "Socks" },
            {
                id: "accessories.keyrings-charms",
                slug: "keyrings-charms",
                name: "Keyrings & Charms",
                children: [
                    { id: "accessories.keyrings-charms.keyrings", slug: "keyrings", name: "Keyrings" },
                    { id: "accessories.keyrings-charms.bag-charms", slug: "bag-charms", name: "Bag Charms" },
                ],
            },
            {
                id: "accessories.ties-cufflinks",
                slug: "ties-cufflinks",
                name: "Ties & Cufflinks",
                children: [
                    { id: "accessories.ties-cufflinks.ties", slug: "ties", name: "Ties" },
                    { id: "accessories.ties-cufflinks.bow-ties", slug: "bow-ties", name: "Bow Ties" },
                    { id: "accessories.ties-cufflinks.cufflinks", slug: "cufflinks", name: "Cufflinks" },
                ],
            },
            {
                id: "accessories.tech-accessories",
                slug: "tech-accessories",
                name: "Tech Accessories",
                children: [
                    { id: "accessories.tech-accessories.phone-cases", slug: "phone-cases", name: "Phone Cases" },
                    { id: "accessories.tech-accessories.earphone-cases", slug: "earphone-cases", name: "Earphone Cases" },
                ],
            },
        ],
    },
    {
        id: "fragrances",
        slug: "fragrances",
        name: "Fragrances",
        comingSoon: true,
        children: [
            { id: "fragrances.parfum", slug: "parfum", name: "Parfum" },
            { id: "fragrances.eau-de-parfum", slug: "eau-de-parfum", name: "Eau de Parfum" },
            { id: "fragrances.eau-de-toilette", slug: "eau-de-toilette", name: "Eau de Toilette" },
            { id: "fragrances.eau-de-cologne", slug: "eau-de-cologne", name: "Eau de Cologne" },
            { id: "fragrances.perfume-oils", slug: "perfume-oils", name: "Perfume Oils" },
            { id: "fragrances.fragrance-sets", slug: "fragrance-sets", name: "Fragrance Sets" },
            { id: "fragrances.home-fragrance", slug: "home-fragrance", name: "Home Fragrance" },
        ],
    },
];
const flatNodes = [];
function collectLeaves(node) {
    if (!node.children || node.children.length === 0)
        return [node.id];
    return node.children.flatMap(collectLeaves);
}
function flatten(nodes, level, parentId, l1Id, l2Id, pathIds, pathNames, inheritedComingSoon) {
    nodes.forEach((node, index) => {
        const nextL1 = level === 1 ? node.id : l1Id;
        const nextL2 = level === 2 ? node.id : level === 3 ? l2Id : null;
        const nextL3 = level === 3 ? node.id : null;
        const nextPathIds = [...pathIds, node.id];
        const nextPathNames = [...pathNames, node.name];
        const children = node.children || [];
        const isLeaf = children.length === 0;
        const comingSoon = Boolean(node.comingSoon || inheritedComingSoon);
        flatNodes.push({
            id: node.id,
            slug: node.slug,
            name: node.name,
            level,
            parentId,
            l1Id: nextL1,
            l2Id: nextL2,
            l3Id: nextL3,
            order: index + 1,
            isLeaf,
            comingSoon,
            pathIds: nextPathIds,
            pathNames: nextPathNames,
            childIds: children.map((child) => child.id),
            descendantLeafIds: collectLeaves(node),
        });
        if (children.length > 0 && level < 3) {
            flatten(children, (level + 1), node.id, nextL1, nextL2, nextPathIds, nextPathNames, comingSoon);
        }
    });
}
flatten(TAXONOMY_V1_TREE, 1, null, null, null, [], [], false);
export const TAXONOMY_V1_FLAT_NODES = flatNodes;
export const TAXONOMY_V1_NODE_BY_ID = new Map(flatNodes.map((node) => [node.id, node]));
export const TAXONOMY_V1_L1_NODES = flatNodes.filter((n) => n.level === 1);
export const TAXONOMY_V1_ASSIGNABLE_NODES = flatNodes.filter((n) => n.isLeaf);
export const TAXONOMY_V1_ASSIGNABLE_IDS = new Set(TAXONOMY_V1_ASSIGNABLE_NODES.map((n) => n.id));
/**
 * Legacy L1 name/slug -> Taxonomy V1.0 L1 ID.
 */
const LEGACY_L1_MAP = {
    apparel: "clothing",
    clothing: "clothing",
    shoes: "shoes",
    footwear: "shoes",
    bags: "bags",
    watches: "watches",
    accessories: "accessories",
    jewelry: "accessories",
    jewellery: "accessories",
    fragrances: "fragrances",
};
/**
 * Legacy L1 ID -> Legacy DB storage category name (used for backward compatibility with unmigrated D1 rows).
 */
export const TAXONOMY_L1_TO_LEGACY_CATEGORY = {
    clothing: "Apparel",
    shoes: "Shoes",
    bags: "Bags",
    watches: "Watches",
    accessories: "Accessories",
    fragrances: "Fragrances",
};
/**
 * Canonical L1 ID -> Display Name.
 */
export const TAXONOMY_L1_TO_DISPLAY_NAME = {
    clothing: "Clothing",
    shoes: "Shoes",
    bags: "Bags",
    watches: "Watches",
    accessories: "Accessories",
    fragrances: "Fragrances",
};
function normKey(value) {
    return String(value || "")
        .normalize("NFD")
        .replace(/\p{Diacritic}/gu, "")
        .toLowerCase()
        .replace(/\s+/g, " ")
        .trim();
}
export function isValidTaxonomyNodeId(id) {
    return Boolean(id && TAXONOMY_V1_NODE_BY_ID.has(id));
}
export function isValidAssignableTaxonomyId(id) {
    return Boolean(id && TAXONOMY_V1_ASSIGNABLE_IDS.has(id));
}
export function getTaxonomyNode(id) {
    if (!id)
        return null;
    return TAXONOMY_V1_NODE_BY_ID.get(id) ?? null;
}
export function resolveLegacyCategoryToL1Id(raw) {
    const key = normKey(raw);
    if (!key || key === "all")
        return null;
    return LEGACY_L1_MAP[key] ?? null;
}
/**
 * Legacy (L1, subcategory) -> Taxonomy V1.0 filter node IDs for URL backward compatibility.
 * Preserves existing bookmarked filter links (e.g. ?category=Apparel&subcategory=Pants).
 */
const LEGACY_SUBCATEGORY_FILTER_MAP = {
    // Clothing (legacy Apparel)
    "clothing::jackets": ["clothing.outerwear.jackets"],
    "clothing::coats": ["clothing.outerwear.coats"],
    "clothing::gilets": ["clothing.outerwear.gilets"],
    "clothing::jackets & coats": ["clothing.outerwear.jackets", "clothing.outerwear.coats"],
    "clothing::outerwear": ["clothing.outerwear"],
    "clothing::t-shirts": ["clothing.tops.t-shirts"],
    "clothing::polo shirts": ["clothing.tops.polo-shirts"],
    "clothing::t-shirts & polos": ["clothing.tops.t-shirts", "clothing.tops.polo-shirts"],
    "clothing::shirts": ["clothing.tops.shirts"],
    "clothing::hoodies": ["clothing.tops.hoodies"],
    "clothing::sweatshirts": ["clothing.tops.sweatshirts"],
    "clothing::hoodies & sweatshirts": ["clothing.tops.hoodies", "clothing.tops.sweatshirts"],
    "clothing::knitwear": ["clothing.tops.knitwear"],
    "clothing::sweaters & knitwear": ["clothing.tops.knitwear"],
    "clothing::tops": ["clothing.tops"],
    "clothing::trousers": ["clothing.bottoms.trousers"],
    "clothing::pants": ["clothing.bottoms.trousers", "clothing.bottoms.joggers"],
    "clothing::jeans": ["clothing.bottoms.jeans"],
    "clothing::joggers": ["clothing.bottoms.joggers"],
    "clothing::shorts": ["clothing.bottoms.shorts"],
    "clothing::bottoms": ["clothing.bottoms"],
    "clothing::tracksuits": ["clothing.sets.tracksuits"],
    "clothing::casual sets": ["clothing.sets.casual-sets"],
    "clothing::formal suits": ["clothing.sets.formal-suits"],
    "clothing::sets": ["clothing.sets"],
    // Shoes
    "shoes::sneakers": ["shoes.trainers"],
    "shoes::trainers": ["shoes.trainers"],
    "shoes::lifestyle trainers": ["shoes.trainers.lifestyle-trainers"],
    "shoes::running shoes": ["shoes.trainers.running-shoes"],
    "shoes::basketball shoes": ["shoes.trainers.basketball-shoes"],
    "shoes::skate shoes": ["shoes.trainers.skate-shoes"],
    "shoes::boots": ["shoes.boots"],
    "shoes::chelsea boots": ["shoes.boots.chelsea-boots"],
    "shoes::ankle boots": ["shoes.boots.ankle-boots"],
    "shoes::combat boots": ["shoes.boots.combat-boots"],
    "shoes::formal shoes": ["shoes.formal-shoes"],
    "shoes::loafers": ["shoes.formal-shoes.loafers"],
    "shoes::derby shoes": ["shoes.formal-shoes.derby-shoes"],
    "shoes::oxford shoes": ["shoes.formal-shoes.oxford-shoes"],
    "shoes::slides & sandals": ["shoes.sandals-slides"],
    "shoes::sandals & slides": ["shoes.sandals-slides"],
    "shoes::sandals": ["shoes.sandals-slides.sandals"],
    "shoes::slides": ["shoes.sandals-slides.slides"],
    "shoes::slippers": ["shoes.sandals-slides.slippers"],
    "shoes::clogs": ["shoes.sandals-slides.clogs"],
    "shoes::sports footwear": ["shoes.sports-footwear"],
    "shoes::football boots": ["shoes.sports-footwear.football-boots"],
    "shoes::golf shoes": ["shoes.sports-footwear.golf-shoes"],
    "shoes::flats & heels": ["shoes.flats-heels"],
    "shoes::flats": ["shoes.flats-heels.flats"],
    "shoes::heels": ["shoes.flats-heels.heels"],
    "shoes::high heels": ["shoes.flats-heels.heels"],
    // Bags
    "bags::handbags": ["bags.handbags"],
    "bags::top handle bags": ["bags.handbags.top-handle-bags"],
    "bags::tote bags": ["bags.handbags.tote-bags"],
    "bags::shoulder & crossbody bags": ["bags.shoulder-crossbody-bags"],
    "bags::crossbody & shoulder bags": ["bags.shoulder-crossbody-bags"],
    "bags::shoulder bags": ["bags.shoulder-crossbody-bags.shoulder-bags"],
    "bags::crossbody bags": ["bags.shoulder-crossbody-bags.crossbody-bags"],
    "bags::small bags & wallets": ["bags.small-bags-wallets"],
    "bags::mini bags": ["bags.small-bags-wallets.mini-bags"],
    "bags::clutches": ["bags.small-bags-wallets.clutches"],
    "bags::wallets": ["bags.small-bags-wallets.wallets"],
    "bags::cardholders": ["bags.small-bags-wallets.cardholders"],
    "bags::coin purses": ["bags.small-bags-wallets.coin-purses"],
    "bags::wallets & cardholders": [
        "bags.small-bags-wallets.wallets",
        "bags.small-bags-wallets.cardholders",
        "bags.small-bags-wallets.coin-purses",
    ],
    "bags::wallets & small leather goods": [
        "bags.small-bags-wallets.wallets",
        "bags.small-bags-wallets.cardholders",
        "bags.small-bags-wallets.coin-purses",
    ],
    "bags::backpacks": ["bags.backpacks"],
    "bags::belt & sling bags": ["bags.belt-sling-bags"],
    "bags::belt bags": ["bags.belt-sling-bags.belt-bags"],
    "bags::sling bags": ["bags.belt-sling-bags.sling-bags"],
    "bags::travel bags": ["bags.travel-bags"],
    "bags::duffle bags": ["bags.travel-bags.duffle-bags"],
    "bags::luggage": ["bags.travel-bags.luggage"],
    "bags::toiletry bags": ["bags.travel-bags.toiletry-bags"],
    "bags::vanity bags": ["bags.travel-bags.toiletry-bags"],
    "bags::briefcases": ["bags.briefcases"],
    // Watches
    "watches::everyday watches": ["watches.everyday-watches"],
    "watches::automatic watches": ["watches.everyday-watches"],
    "watches::quartz watches": ["watches.everyday-watches"],
    "watches::couple watches": ["watches.everyday-watches"],
    "watches::dress watches": ["watches.dress-watches"],
    "watches::sports watches": ["watches.sports-watches"],
    "watches::chronograph watches": ["watches.sports-watches"],
    "watches::diving watches": ["watches.diving-watches"],
    "watches::diver watches": ["watches.diving-watches"],
    "watches::smart watches": ["watches.smart-watches"],
    "watches::watch accessories": ["watches.watch-accessories"],
    // Accessories
    "accessories::jewellery": ["accessories.jewellery"],
    "accessories::jewelry": ["accessories.jewellery"],
    "accessories::rings": ["accessories.jewellery.rings"],
    "accessories::necklaces": ["accessories.jewellery.necklaces"],
    "accessories::bracelets": ["accessories.jewellery.bracelets"],
    "accessories::earrings": ["accessories.jewellery.earrings"],
    "accessories::brooches": ["accessories.jewellery.brooches"],
    "accessories::anklets": ["accessories.jewellery.anklets"],
    "accessories::jewellery sets": ["accessories.jewellery.jewellery-sets"],
    "accessories::headwear": ["accessories.headwear"],
    "accessories::caps": ["accessories.headwear.caps"],
    "accessories::beanies": ["accessories.headwear.beanies"],
    "accessories::bucket hats": ["accessories.headwear.bucket-hats"],
    "accessories::hats": ["accessories.headwear.hats"],
    "accessories::eyewear": ["accessories.eyewear"],
    "accessories::sunglasses": ["accessories.eyewear.sunglasses"],
    "accessories::glasses": ["accessories.eyewear.glasses"],
    "accessories::eyewear cases": ["accessories.eyewear.eyewear-cases"],
    "accessories::sunglasses cases": ["accessories.eyewear.eyewear-cases"],
    "accessories::small leather goods": ["accessories.small-leather-goods"],
    "accessories::key cases": ["accessories.small-leather-goods.key-cases"],
    "accessories::belts": ["accessories.belts"],
    "accessories::scarves & shawls": ["accessories.scarves-shawls"],
    "accessories::scarves": ["accessories.scarves-shawls.scarves"],
    "accessories::shawls": ["accessories.scarves-shawls.shawls"],
    "accessories::gloves": ["accessories.gloves"],
    "accessories::hair accessories": ["accessories.hair-accessories"],
    "accessories::hair clips": ["accessories.hair-accessories.hair-clips"],
    "accessories::headbands": ["accessories.hair-accessories.headbands"],
    "accessories::hair ties": ["accessories.hair-accessories.hair-ties"],
    "accessories::socks": ["accessories.socks"],
    "accessories::keyrings & charms": ["accessories.keyrings-charms"],
    "accessories::keychains": ["accessories.keyrings-charms"],
    "accessories::keyrings": ["accessories.keyrings-charms.keyrings"],
    "accessories::bag charms": ["accessories.keyrings-charms.bag-charms"],
    "accessories::ties & cufflinks": ["accessories.ties-cufflinks"],
    "accessories::ties": ["accessories.ties-cufflinks.ties"],
    "accessories::bow ties": ["accessories.ties-cufflinks.bow-ties"],
    "accessories::cufflinks": ["accessories.ties-cufflinks.cufflinks"],
    "accessories::tech accessories": ["accessories.tech-accessories"],
    "accessories::phone cases": ["accessories.tech-accessories.phone-cases"],
    "accessories::earphone cases": ["accessories.tech-accessories.earphone-cases"],
};
export function resolveLegacySubcategoryToTaxonomyIds(legacyCategory, legacySubcategory) {
    const subKey = normKey(legacySubcategory);
    if (!subKey)
        return [];
    // Direct taxonomy ID pass-through
    if (TAXONOMY_V1_NODE_BY_ID.has(subKey))
        return [subKey];
    const l1Id = resolveLegacyCategoryToL1Id(legacyCategory);
    if (l1Id) {
        const mapped = LEGACY_SUBCATEGORY_FILTER_MAP[`${l1Id}::${subKey}`];
        if (mapped)
            return [...mapped];
    } else {
        // AUD-24: Unscoped legacy `?subcategory=Sneakers` / `Pants` / `Jewelry` etc.
        const suffix = `::${subKey}`;
        const matched = new Set();
        for (const [k, ids] of Object.entries(LEGACY_SUBCATEGORY_FILTER_MAP)) {
            if (k.endsWith(suffix)) {
                for (const id of ids) matched.add(id);
            }
        }
        if (matched.size > 0)
            return [...matched];
    }
    // Fallback: match by exact node slug or display name under the scoped L1 (or globally if unscoped)
    for (const node of flatNodes) {
        if (l1Id && node.l1Id !== l1Id)
            continue;
        if (normKey(node.name) === subKey || normKey(node.slug) === subKey) {
            return [node.id];
        }
    }
    return [];
}
/**
 * Build a pruned Taxonomy V1.0 filter tree containing only non-empty categories
 * (empty categories are hidden from storefront filters; Fragrances remains Coming Soon).
 */
export function buildNonEmptyTaxonomyTree(countsByNodeId, scopeL1Id) {
    function build(nodes, level) {
        const out = [];
        for (const def of nodes) {
            const children = def.children && level < 3 ? build(def.children, (level + 1)) : [];
            const count = Number(countsByNodeId[def.id] || 0);
            if (count <= 0 && children.length === 0)
                continue;
            out.push({
                id: def.id,
                slug: def.slug,
                name: def.name,
                level,
                count,
                ...(def.comingSoon ? { comingSoon: true } : {}),
                children,
            });
        }
        return out;
    }
    const roots = scopeL1Id
        ? TAXONOMY_V1_TREE.filter((root) => root.id === scopeL1Id)
        : TAXONOMY_V1_TREE;
    return build(roots, 1);
}
/**
 * Format product detail taxonomy labels cleanly using Taxonomy V1.0.
 */
export function formatProductTaxonomy(taxonomyId, fallbackCategory) {
    const node = getTaxonomyNode(taxonomyId);
    if (node) {
        const l1 = getTaxonomyNode(node.l1Id)?.name ?? null;
        const l2 = node.l2Id ? (getTaxonomyNode(node.l2Id)?.name ?? null) : null;
        const l3 = node.l3Id ? (getTaxonomyNode(node.l3Id)?.name ?? null) : null;
        const productType = l2 && l3 ? `${l2} / ${l3}` : l3 || l2 || null;
        const fullPath = [l1, l2, l3].filter(Boolean).join(" / ") || null;
        return { l1Id: node.l1Id, l1Name: l1, l2Name: l2, l3Name: l3, productType, fullPath };
    }
    const l1Id = resolveLegacyCategoryToL1Id(fallbackCategory);
    const l1Name = l1Id ? TAXONOMY_L1_TO_DISPLAY_NAME[l1Id] : null;
    return { l1Id, l1Name, l2Name: null, l3Name: null, productType: null, fullPath: l1Name };
}
/**
 * Compact prompt-friendly list of all 86 active assignable Taxonomy V1.0 leaf IDs (out of 93 total including 7 reserved Fragrances leaves) for DeepSeek classification.
 */
export function getAssignableTaxonomyCatalogForAI() {
    return TAXONOMY_V1_ASSIGNABLE_NODES
        .filter((n) => !n.comingSoon)
        .map((n) => ({
        id: n.id,
        path: n.pathNames.join(" > "),
    }));
}
