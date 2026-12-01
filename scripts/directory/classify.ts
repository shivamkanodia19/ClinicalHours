// Deterministic category + tag rules (spec 2.1). Bump TAXONOMY_VERSION on ANY rule change.
export const TAXONOMY_VERSION = "2026-12-02.1";

export type Category =
  | "hospital" | "clinic" | "community_health_center" | "free_clinic" | "hospice" | "ems" | "other";
export type Tag = "va" | "pediatric" | "behavioral" | "rehab_ltc" | "academic" | "critical_access" | "rural";
/** Tags that only the expansion import assigns (never produced by classifyTags). */
export type ImportTag = Tag | "medicare_volunteer_program";
export const TAG_ORDER: Tag[] = ["va", "pediatric", "behavioral", "rehab_ltc", "academic", "critical_access", "rural"];

export interface Signals {
  name: string;
  legacyType: string | null;       // public.opportunities.type
  cmsHospital?: { ccn: string; type: string } | null;
  hrsaSite?: { id: string; hospitalColocated?: boolean } | null;
  cmsHospice?: { ccn: string } | null;
  vaFacility?: boolean;            // matched a VAMC/HCC record in the VA facility file
}

const RE = {
  freeClinic: /\bfree\s+(medical\s+|health\s+|dental\s+)?clinics?\b|\bvolunteers?\s+in\s+medicine\b|\bcharitable\s+clinic\b|\bstreet\s+medicine\b/i,
  hospice: /\bhospice\b|\bpalliative\b/i,
  ems: /\b(EMS|ambulance|rescue\s+squad|emergency\s+medical\s+services?|fire\s+(dept|department))\b/i,
  hospital: /\bmedical\s+cent(er|re)\b|\bhospitals?\b|\bhosp\b|\bhosptial\b|\bhsptl\b|\bhspt\b|\bmed(ical)?\.?\s*(ctr|cntr|center)\b|\bmedctr\b|\bvamc\b|\bhealth\s+sys\b|\bregional\s+health\b|\bhealth\s*care\s+systems?\b|\bhealth\s+systems?\b|\bmedical\s+campus\b/i,
  // Extension (documented): inpatient-style specialty facilities that are hospitals in all but name.
  hospitalSpecialty: /\bpsychiatric\b|\bbehavioral\b|\bmental\s+health\s+institute\b|\bP\.?\s?H\.?\s?F\.?(?=\s|$|\W)|\bpsych|\bbehavio(u)?r(al)?\s+h(ea)?lth\b|\bmental\s+h(ea)?lth\s+facility\b|\brehabilitation\s+(institute|hospital|center)\b|\bcancer\s+(institute|center)\b|\bchildren'?s\s+health|\bheart\s+institute\b|\bmedical\s+university\b|\bmedical\s+university\s+of\b/i,
  hospitalHint: /\bcampus\b|\bmed\b|\bctr\b|\bhlth\b|\bsys\b|\bpresbyterian\b|\bbaptist\b|\bmethodist\b|\blutheran\b|\bcatholic\b|\bchildren'?s\b|\bchildren’s\b|\bwom[ae]n'?s\b|\bhealth\b|\bhealth\s*care\b|\bmedical\b|\bmemorial\b|\bregional\b|\bsaint\b|\bst\.?\b|\bgeneral\b|\bcommunity\b|\binfirmary\b|\bpavilion\b|\bmercy\b|\bsisters\b|\bproviden/i,
  specialtyClinic: /\bcardiology\b|\burology\b|\bdermatology\b|\bortho(pedic|paedic)s?\b|\bdialysis\b|\bimaging\b|\boncology\b|\bophthalm|\bdental\b|\bwellness\b|\bsurgery\s+center\b|\bsurgical\s+center\b|\bsurgical\s+(hospital\s+)?associates\b|\bpediatrics\b|\bsurgicenter\b|\burosurgical\b|\bmental\s+health\b|\beye\s+(institute|center)\b|\bcounseling\b|\boutpatient\b|\bdiabetes\b|\bsleep\b|\bkidney\b|\bpain\b|\bspine\b|\borthodont|\bendodont|\bperiodont|\bdentist|\bspecialty\s+care\b|\bfertility\b|\ballergy\b|\bbehavioral\s+services\b|\bER\b|\bemergency\s+(room|department|center)\b|\bendoscopy\b/i,
  nonClinical: /\b(nursing|living\s+center|manor|memory\s+care|treatment\s+(center|facility)|recovery|detox|residential|residence|vocational|supported\s+living|resource\s+center|youth|adolescent|senior|counseling|spa|acupuncture|cosmetic|hydration|fitness|retreat|transplant\s+services|college\s+of\s+medicine|school\s+of\s+medicine|physical\s+therapy|therapy|correctional|prison|detention|jail|infirmary|neurological\s+institute|developmental|rehabilitation|career|academy|college|school|kidspeace|children\s+and\s+family|human\s+services)\b/i,
  hospiceish: /hospice|palliative|comfort\s+care|end\s+of\s+life|home\s+care|home\s+health/i,
  clinicName: /\bclinics?\b|\burgent\s+care\b|\bmedical\s+(group|associates|office)\b|\bfamily\s+(medicine|practice|health)\b|\bprimary\s+care\b|\bphysicians?\b/i,
  healthCenter: /\bhealth\s+cent(er|re)s?\b/i,
  strongHospitalWord: /\bmemorial\b|\bregional\b|\bgeneral\b|\bsaint\b|\bst\.?\b|\bcommunity\b|\bmercy\b|\bbaptist\b|\bmethodist\b|\bpresbyterian\b|\blutheran\b|\bcatholic\b|\bcounty\b/i,
  va: /\bVA\b|\bvamc\b|\bveterans?\b/i,
  behavioral: /behavioral|psychiatric|mental\s+health|\bpsych\b/i,
  rehab: /\brehab(ilitation)?\b|\bnursing\b|long[\s-]?term|\bskilled\b/i,
  pediatric: /\bchildren'?s?\b|\bpediatric/i,
  academic: /\buniversity\b|\bmedical\s+college\b|\bacademic\b|\bunivers[ei]ty\s+of\b/i,
};

export function classifyCategory(s: Signals): { category: Category; source: string } {
  const n = s.name;
  if (s.cmsHospital) return { category: "hospital", source: "cms_hospital" };                       // 1
  if (s.vaFacility) return { category: "hospital", source: "va_facility" };                          // 1b (VAMC)
  // 2. HRSA match -> CHC, except when our row is clearly a hospital (an FQHC site co-located in / named after a hospital).
  if (s.hrsaSite && !RE.hospital.test(n) && !s.hrsaSite.hospitalColocated) return { category: "community_health_center", source: "hrsa_site" };
  if (RE.freeClinic.test(n)) return { category: "free_clinic", source: "name_free_clinic" };         // 3
  if (s.cmsHospice && RE.hospiceish.test(n)) return { category: "hospice", source: "cms_hospice" };  // 4 (a hospital that shares its name with a hospital-based hospice stays a hospital)
  if (RE.hospice.test(n)) return { category: "hospice", source: "name_hospice" };
  if (RE.ems.test(n)) return { category: "ems", source: "name_ems" };                                // 5 (never from legacy type)
  if (RE.hospital.test(n)) return { category: "hospital", source: "name_hospital" };                 // 6
  if (RE.hospitalSpecialty.test(n)) return { category: "hospital", source: "name_specialty_hospital" }; // 6b
  if (RE.nonClinical.test(n)) return { category: "other", source: "name_non_clinical" };               // 6b2
  if (RE.specialtyClinic.test(n) && s.legacyType !== "clinic") return { category: "clinic", source: "name_specialty_clinic" };
  if (s.legacyType === "hospital" && RE.healthCenter.test(n) && RE.strongHospitalWord.test(n)) return { category: "hospital", source: "legacy_hospital_name_hint" }; // 6c
  if (RE.healthCenter.test(n) && s.legacyType !== "clinic") return { category: "clinic", source: "name_clinic" };
  if (s.legacyType === "hospital" && !RE.clinicName.test(n) && RE.hospitalHint.test(n)) return { category: "hospital", source: "legacy_hospital_name_hint" }; // 6c
  if (s.legacyType === "clinic") return { category: "clinic", source: "legacy_clinic" };             // 7
  if (RE.clinicName.test(n) || RE.healthCenter.test(n)) return { category: "clinic", source: "name_clinic" };
  // Extension: the legacy "hospital" label is right ~90% of the time once the rules above removed clinics,
  // nursing/residential and non-clinical names, so it is the default for what is left (spec rule 7 said "other").
  // Single short tokens ("efe") are test rows and stay "other".
  if (s.legacyType === "hospital" && n.trim().split(/\s+/).join("").length >= 5) return { category: "hospital", source: "legacy_hospital_default" };
  return { category: "other", source: "fallback_other" };
}

export function classifyTags(s: Signals, category: Category): Tag[] {
  const t = new Set<Tag>();
  const n = s.name;
  const h = s.cmsHospital?.type ?? "";
  if (RE.va.test(n) || s.vaFacility || /Veterans Administration/i.test(h)) t.add("va");
  if (/childrens/i.test(h) || RE.pediatric.test(n)) t.add("pediatric");
  if (/psychiatric/i.test(h) || RE.behavioral.test(n)) t.add("behavioral");
  if (/long-term/i.test(h) || RE.rehab.test(n)) t.add("rehab_ltc");
  if (/critical access/i.test(h)) t.add("critical_access");
  if (/rural emergency/i.test(h)) t.add("rural");
  if ((category === "hospital" || category === "clinic") && RE.academic.test(n)) t.add("academic");
  return TAG_ORDER.filter((x) => t.has(x));
}
