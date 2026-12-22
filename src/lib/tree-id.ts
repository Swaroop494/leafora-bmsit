/**
 * Trees the recognition model can name. Labels must match `CATALOG` in
 * server/training/labels.py; inference itself runs on the API (see leaf-ai.ts).
 */

export interface TreeSpeciesProfile {
  name: string;
  scientific: string;
  kannadaName: string;
  hindiName: string;
  family: string;
  woodDensity: number; // g/cm³
  native: boolean;
  leafType: "simple" | "compound" | "pinnate" | "palmate";
  description: string;
  ecologicalRole: string;
  campusLocations: string[];
}

export const CAMPUS_TREE_CATALOG: TreeSpeciesProfile[] = [
  {
    name: "Neem",
    scientific: "Azadirachta indica",
    kannadaName: "ಬೇವು (Bevu)",
    hindiName: "नीम (Neem)",
    family: "Meliaceae",
    woodDensity: 0.69,
    native: true,
    leafType: "compound",
    description:
      "Medium-to-large evergreen tree known for medicinal, insecticidal and antimicrobial properties.",
    ecologicalRole: "High air pollutant absorber, natural pest repellent, deep shade canopy.",
    campusLocations: ["Main Block Courtyard", "Hostel Road", "Administrative Lawn"],
  },
  {
    name: "Rain Tree",
    scientific: "Samanea saman",
    kannadaName: "ಮಳೆ ಮರ (Male Mara)",
    hindiName: "विलायती सिरीस (Vilayati Siris)",
    family: "Fabaceae",
    woodDensity: 0.52,
    native: false,
    leafType: "compound",
    description:
      "Massive umbrella-shaped canopy tree with bi-pinnate leaves that fold during overcast weather and rain.",
    ecologicalRole:
      "Exceptional microclimate cooling (up to 4.2°C), nitrogen fixer, massive carbon store.",
    campusLocations: ["Library Lawn", "North Parking Zone"],
  },
  {
    name: "Indian Banyan",
    scientific: "Ficus benghalensis",
    kannadaName: "ಆಲದ ಮರ (Alada Mara)",
    hindiName: "बरगद (Bargad)",
    family: "Moraceae",
    woodDensity: 0.58,
    native: true,
    leafType: "simple",
    description:
      "National tree of India, characterized by extensive prop roots and large leathery ovate leaves.",
    ecologicalRole:
      "Keystone species supporting campus avifauna, bats, pollinator wasps, and high oxygen output.",
    campusLocations: ["East Gate Quadrangle", "Hostel Ring Road"],
  },
  {
    name: "Peepal",
    scientific: "Ficus religiosa",
    kannadaName: "ಅರಳಿ ಮರ (Arali Mara)",
    hindiName: "पीपल (Peepal)",
    family: "Moraceae",
    woodDensity: 0.55,
    native: true,
    leafType: "simple",
    description:
      "Sacred fig with distinctive cordate leaves bearing an elongated tail-like drip tip.",
    ecologicalRole:
      "Produces oxygen even during partial nocturnal cycles, high rainfall interception.",
    campusLocations: ["Temple Corner", "East Gate"],
  },
  {
    name: "Honge (Indian Beech)",
    scientific: "Pongamia pinnata",
    kannadaName: "ಹೊಂಗೆ (Honge)",
    hindiName: "करंज (Karanj)",
    family: "Fabaceae",
    woodDensity: 0.65,
    native: true,
    leafType: "compound",
    description:
      "Dense, glossy-leaved nitrogen-fixing tree widely planted across Bangalore avenues and campuses.",
    ecologicalRole: "Nitrogen fixation, drought resilience, biofuel seeds, cooling microclimate.",
    campusLocations: ["Sports Field Border", "Mechanical Block Promenade"],
  },
  {
    name: "Gulmohar",
    scientific: "Delonix regia",
    kannadaName: "ಗುಲ್ಮೊಹರ್ (Gulmohar)",
    hindiName: "गुलमोहर (Gulmohar)",
    family: "Fabaceae",
    woodDensity: 0.6,
    native: false,
    leafType: "compound",
    description:
      "Flamboyant tree renowned for its feathery, fern-like bipinnate foliage and brilliant scarlet blooms.",
    ecologicalRole: "Extensive summer shade, high pollinator attraction during blooming season.",
    campusLocations: ["Hostel Road", "Cafeteria Path"],
  },
  {
    name: "Jamun",
    scientific: "Syzygium cumini",
    kannadaName: "ನೇರಳೆ (Nerale)",
    hindiName: "जामुन (Jamun)",
    family: "Myrtaceae",
    woodDensity: 0.72,
    native: true,
    leafType: "simple",
    description:
      "Dense evergreen tree with aromatic leathery leaves that smell like turpentine when crushed.",
    ecologicalRole:
      "High wood density with superior carbon storage, nutritious fruit for urban wildlife.",
    campusLocations: ["Main Block South Lawn", "Library Rear Quad"],
  },
  {
    name: "African Tulip",
    scientific: "Spathodea campanulata",
    kannadaName: "ಆಫ್ರಿಕನ್ ಟುಲಿಪ್ (African Tulip)",
    hindiName: "रगतूरा (Ragtura)",
    family: "Bignoniaceae",
    woodDensity: 0.38,
    native: false,
    leafType: "compound",
    description:
      "Fast-growing ornamental tree with striking cup-shaped red flowers and soft brittle wood.",
    ecologicalRole:
      "Fast biomass accumulation; prone to branch snap in heavy winds (high hazard index score).",
    campusLocations: ["Sports Field East Edge", "Boundary Wall"],
  },
  {
    name: "Teak",
    scientific: "Tectona grandis",
    kannadaName: "ತೇಗ (Tega)",
    hindiName: "सागौन (Saagwan)",
    family: "Lamiaceae",
    woodDensity: 0.68,
    native: true,
    leafType: "simple",
    description:
      "Large deciduous tree renowned for huge papery leaves (up to 45 cm) that are rough to the touch.",
    ecologicalRole: "Exceptional carbon storage due to high wood density and longevity.",
    campusLocations: ["Forestry Corner", "North Boundary"],
  },
  {
    name: "Tabebuia (Pink Poui)",
    scientific: "Tabebuia rosea",
    kannadaName: "ಗುಲಾಬಿ ತಬೆಬುಯಾ (Tabebuia)",
    hindiName: "गुलाबी तबुबुइया (Tabebuia)",
    family: "Bignoniaceae",
    woodDensity: 0.54,
    native: false,
    leafType: "compound",
    description:
      "Bangalore's iconic spring flowering tree ('Bangalore Sakura') with digitate 5-foliolate leaves.",
    ecologicalRole: "High aesthetic and nectar provision for native honeybees and sunbirds.",
    campusLocations: ["Administrative Avenue", "Auditorium Walkway"],
  },
];
