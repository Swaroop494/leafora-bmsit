import { describe, expect, it } from "vitest";
import {
  category,
  estimateCarbon,
  scoreHealth,
  hazardIndex,
  speciesInfo,
  type SymptomKey,
} from "./trees";
import {
  barkScoreFromRatios,
  crownScoreFromRatios,
  inferSymptomsFromSignals,
  leafScoreFromRatios,
  scoreHealthFromSignals,
  type ColourRatios,
} from "./image-health";
import { CAMPUS_TREE_CATALOG } from "./tree-id";
import { parseTreeId, treeUrl } from "./tree-links";
import { screenTreeHealth, DISEASE_DATABASE } from "./disease-detection";
import { calculateEcosystemBenefits } from "./ecosystem-calculator";
import { calculateZoneBiodiversity, getNativePlantingRecommendations } from "./biodiversity";
import { CAMPUS_PHENOLOGY_DATA } from "./phenology";

describe("tree rules & health categorization", () => {
  it("uses the four health bands from the deck", () => {
    expect(category(80)).toBe("Healthy");
    expect(category(74)).toBe("Watch");
    expect(category(45)).toBe("Stressed");
    expect(category(39)).toBe("Critical");
  });

  it("carbon is 47% of dry biomass and CO2 is carbon x 3.67", () => {
    const r = estimateCarbon(168, 11, 0.69);
    expect(r.carbonKg).toBeCloseTo(r.biomassKg * 0.47);
    expect(r.co2Kg).toBeCloseTo(r.carbonKg * 3.67);
  });

  it("a tree with no symptoms scores 100", () => {
    expect(scoreHealth([]).score).toBe(100);
  });

  it("hazard index scores higher for trees with dieback and borers", () => {
    const healthyScan = {
      id: "1",
      date: "2026-11-01",
      girthCm: 100,
      heightM: 8,
      symptoms: [] as SymptomKey[],
      scores: { leaf: 100, trunk: 100, crown: 100, site: 100 },
      score: 100,
      category: "Healthy" as const,
      photos: ["leafFront" as const],
    };
    expect(hazardIndex(healthyScan)).toBe(0);

    const highRiskScan = {
      ...healthyScan,
      score: 40,
      heightM: 15,
      symptoms: ["dieback", "borer"] as SymptomKey[],
    };
    expect(hazardIndex(highRiskScan)).toBeGreaterThanOrEqual(50);
  });
});

describe("species lookup", () => {
  it("matches catalogue names with or without the bracketed alias", () => {
    expect(speciesInfo("Honge").scientific).toBe("Pongamia pinnata");
    expect(speciesInfo("Tabebuia").scientific).toBe("Tabebuia rosea");
  });

  it("never passes an unknown tree off as a catalogue species", () => {
    const mango = speciesInfo("Mango");
    expect(mango.name).toBe("Mango");
    expect(CAMPUS_TREE_CATALOG.map((c) => c.scientific)).not.toContain(mango.scientific);
  });
});

describe("tree numbers in QR codes", () => {
  it("round-trips a tree number through its QR address", () => {
    expect(parseTreeId(treeUrl("LF-0042"))).toBe("LF-0042");
  });

  it("reads typed numbers and older tags, and rejects anything else", () => {
    expect(parseTreeId(" lf-7 ")).toBe("LF-0007");
    expect(parseTreeId("https://leafora.bmsit.edu/trees/LF-0003")).toBe("LF-0003");
    expect(parseTreeId("https://example.com")).toBeNull();
  });
});

describe("leaf model evidence", () => {
  const greenLeaf = ratios({ green: 0.9, other: 0.1 });

  it("trusts the model over leaf colour in both directions", () => {
    const sick = scoreHealthFromSignals({ leaf: greenLeaf }, [], 0.95);
    expect(sick.organScores.leaf).toBeLessThan(50);
    expect(sick.primaryDisease.id).toBe("earlyLeafSpot");

    const shadowy = scoreHealthFromSignals({ leaf: ratios({ dark: 0.5, green: 0.4 }) }, [], 0.05);
    expect(shadowy.organScores.leaf).toBeGreaterThan(90);
    expect(shadowy.primaryDisease.id).toBe("healthy");
  });

  it("keeps ticked symptoms even when the leaf looks healthy", () => {
    const result = scoreHealthFromSignals({ leaf: greenLeaf }, ["borer"], 0.02);
    expect(result.primaryDisease.id).toBe("trunkBorer");
    expect(result.organScores.trunk).toBeLessThanOrEqual(70);
  });
});

function ratios(partial: Partial<ColourRatios>): ColourRatios {
  return {
    green: 0,
    yellow: 0,
    brown: 0,
    dark: 0,
    pale: 0,
    other: 0,
    sampled: 1000,
    ...partial,
  };
}

describe("Image-based tree health scoring", () => {
  it("scores a green leaf photo higher than a spotted, chlorotic leaf", () => {
    const healthy = leafScoreFromRatios(ratios({ green: 0.72, other: 0.28 }));
    const diseased = leafScoreFromRatios(
      ratios({ green: 0.22, yellow: 0.28, brown: 0.3, dark: 0.12 }),
    );
    expect(healthy).toBeGreaterThan(80);
    expect(diseased).toBeLessThan(healthy);
    expect(diseased).toBeLessThan(60);
  });

  it("lowers bark and crown scores when photos show holes or a thin canopy", () => {
    expect(barkScoreFromRatios(ratios({ brown: 0.7, other: 0.3 }))).toBeGreaterThan(80);
    expect(barkScoreFromRatios(ratios({ brown: 0.4, dark: 0.28, other: 0.32 }))).toBeLessThan(70);
    expect(crownScoreFromRatios(ratios({ green: 0.62, other: 0.38 }))).toBeGreaterThan(75);
    expect(crownScoreFromRatios(ratios({ green: 0.08, brown: 0.4, other: 0.52 }))).toBeLessThan(55);
  });

  it("computes the overall health score from uploaded photo signals", () => {
    const healthy = scoreHealthFromSignals({
      leaf: ratios({ green: 0.74, other: 0.26 }),
      bark: ratios({ brown: 0.68, other: 0.32 }),
      crown: ratios({ green: 0.66, other: 0.34 }),
    });
    const stressed = scoreHealthFromSignals({
      leaf: ratios({ green: 0.18, yellow: 0.3, brown: 0.32, dark: 0.12 }),
      bark: ratios({ brown: 0.35, dark: 0.3, other: 0.35 }),
      crown: ratios({ green: 0.1, brown: 0.42, other: 0.48 }),
    });
    expect(healthy.overallHealthScore).toBeGreaterThan(stressed.overallHealthScore);
    expect(healthy.category).toBe("Healthy");
    expect(["Stressed", "Critical"]).toContain(stressed.category);
    expect(inferSymptomsFromSignals({ leaf: ratios({ brown: 0.2, dark: 0.05 }) })).toContain(
      "leafSpot",
    );
  });

  it("does not treat an underexposed leaf photo as dead tissue", () => {
    const dark = ratios({ dark: 0.91, other: 0.09 });
    expect(leafScoreFromRatios(dark)).toBe(62);
    expect(inferSymptomsFromSignals({ leaf: dark })).not.toContain("leafSpot");
    expect(inferSymptomsFromSignals({ leaf: dark })).not.toContain("yellowing");
  });

  it("uses selected field indicators when photos look healthy", () => {
    const healthyPhotos = {
      leaf: ratios({ green: 0.74, other: 0.26 }),
      bark: ratios({ brown: 0.68, other: 0.32 }),
      crown: ratios({ green: 0.66, other: 0.34 }),
    };
    const withSpots = scoreHealthFromSignals(healthyPhotos, ["leafSpot"]);
    expect(withSpots.primaryDisease.id).toBe("earlyLeafSpot");
    expect(withSpots.overallHealthScore).toBeLessThan(
      scoreHealthFromSignals(healthyPhotos).overallHealthScore,
    );
  });
});

describe("symptom screening", () => {
  it("correctly identifies primary pathological disease and assigns care plan", () => {
    const res = screenTreeHealth(["leafSpot"]);
    expect(res.primaryDisease.id).toBe("earlyLeafSpot");
    expect(res.carePlan.length).toBeGreaterThan(0);
    expect(res.carePlan.some((step) => step.toLowerCase().includes("neem"))).toBe(true);
  });

  it("flags urgent arborist review when severe trunk borers are detected", () => {
    const res = screenTreeHealth(["borer", "sap"]);
    expect(res.arboristFlagNeeded).toBe(true);
    expect(res.primaryDisease.severityLevel).toBe("Severe");
  });
});

describe("Carbon & Ecosystem Allometry Calculator", () => {
  it("computes above-ground and below-ground biomass using Chave et al. equation", () => {
    const eco = calculateEcosystemBenefits(180, 14, 0.69);
    expect(eco.agbBiomassKg).toBeGreaterThan(100);
    expect(eco.bgbBiomassKg).toBeCloseTo(eco.agbBiomassKg * 0.26, 0);
    expect(eco.annualOxygenKg).toBeGreaterThan(0);
    expect(eco.annualRainwaterInterceptedLiters).toBeGreaterThan(0);
    expect(eco.peopleOxygenSupported).toBeGreaterThan(0);
  });
});

describe("Campus Biodiversity & Native Restoration Advisor", () => {
  it("computes Shannon-Wiener and Simpson diversity index per zone", () => {
    const sampleCampusTrees = [
      { species: "Neem", zone: "Library Lawn" },
      { species: "Rain Tree", zone: "Library Lawn" },
      { species: "Indian Banyan", zone: "Library Lawn" },
      { species: "Peepal", zone: "Library Lawn" },
      { species: "Neem", zone: "Hostel Road" },
      { species: "Gulmohar", zone: "Hostel Road" },
    ];
    const bio = calculateZoneBiodiversity(sampleCampusTrees);
    expect(bio.length).toBe(2);
    expect(bio[0]!.shannonIndex).toBeGreaterThan(0);
    expect(bio[0]!.simpsonIndex).toBeGreaterThanOrEqual(0);
  });

  it("recommends native species based on site goals", () => {
    const recs = getNativePlantingRecommendations("cooling", "medium");
    expect(recs.length).toBeGreaterThan(0);
    expect(recs.every((r) => r.species.native)).toBe(true);
  });
});

describe("Campus Phenology Tracker", () => {
  it("provides 12-month biological calendars for key campus species", () => {
    expect(CAMPUS_PHENOLOGY_DATA["Neem"]).toHaveLength(12);
    expect(CAMPUS_PHENOLOGY_DATA["Gulmohar"]).toHaveLength(12);
    expect(CAMPUS_PHENOLOGY_DATA["Rain Tree"]).toHaveLength(12);
  });
});
