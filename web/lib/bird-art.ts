/** Species with a drawing in public/birds/, named after the scientific name. */
const DRAWN = new Set([
  "aegithalos-caudatus",
  "carduelis-carduelis",
  "chloris-chloris",
  "cyanistes-caeruleus",
  "dendrocopos-major",
  "erithacus-rubecula",
  "fringilla-coelebs",
  "parus-major",
  "passer-domesticus",
  "pica-pica",
  "prunella-modularis",
  "streptopelia-decaocto",
  "troglodytes-troglodytes",
  "turdus-merula",
]);

/** The shape in public/silhouettes/ that comes closest, for species without a drawing. */
const SILHOUETTES: Record<string, string> = {
  "accipiter-nisus": "sperwer",
  "certhia-brachydactyla": "boomklever",
  "coloeus-monedula": "kauw",
  "columba-oenas": "houtduif",
  "columba-palumbus": "houtduif",
  "corvus-corone": "kauw",
  "garrulus-glandarius": "kauw",
  "lophophanes-cristatus": "kuifmees",
  "periparus-ater": "zwarte-mees",
  "phylloscopus-collybita": "zwarte-mees",
  "picus-viridis": "groene-specht",
  "poecile-montanus": "zwarte-mees",
  "poecile-palustris": "zwarte-mees",
  "psittacula-krameri": "halsbandparkiet",
  "sitta-europaea": "boomklever",
  "sturnus-vulgaris": "zanglijster",
  "sylvia-atricapilla": "zwarte-mees",
  "turdus-iliacus": "zanglijster",
  "turdus-philomelos": "zanglijster",
  "turdus-pilaris": "zanglijster",
  "turdus-viscivorus": "zanglijster",
};

/** Picture of a species. Without a name, or for a finch-like bird, a grey finch. */
export function birdArt(scientificName?: string): string {
  const slug = scientificName?.toLowerCase().replaceAll(" ", "-") ?? "";
  if (DRAWN.has(slug)) return `/birds/${slug}.webp`;
  return `/silhouettes/${SILHOUETTES[slug] ?? "keep"}.webp`;
}
