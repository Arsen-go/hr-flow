import { createHash } from "node:crypto";
import { z } from "zod";
import { findPhoneNumbersInText, isSupportedCountry, type CountryCode } from "libphonenumber-js/max";
import { cvProfileSchema, qualificationReviewSchema, type CvProfile, type QualificationReview, type Requirement } from "./types";

export const AI_PROMPT_VERSION = "phase4-v2";
const qualificationsSchema = z.array(z.string().trim().min(2).max(500)).max(50);

export function requirementsForProject(project: { requiredQualifications: unknown; preferredQualifications: unknown }) {
  const required = qualificationsSchema.parse(project.requiredQualifications);
  const preferred = qualificationsSchema.parse(project.preferredQualifications);
  const requirements: Requirement[] = [
    ...required.map((description, index) => ({ id: `required-${index}`, description, kind: "REQUIRED" as const })),
    ...preferred.map((description, index) => ({ id: `preferred-${index}`, description, kind: "PREFERRED" as const })),
  ];
  const hash = createHash("sha256").update(JSON.stringify(requirements)).digest("hex");
  return { requirements, hash };
}

function normalize(value: string) { return value.normalize("NFKC").replace(/\s+/g, " ").trim().toLocaleLowerCase(); }
function appearsIn(source: string, passage: string) { return !passage || normalize(source).includes(normalize(passage)); }

export function validateProfile(value: unknown, originalText: string) {
  const profile = cvProfileSchema.parse(value);
  const passages = [
    ...profile.experience.map(item => item.evidence), ...profile.skills.map(item => item.evidence),
    ...profile.education.map(item => item.evidence), ...profile.certifications.map(item => item.evidence),
    ...profile.languages.map(item => item.evidence), ...profile.projects.map(item => item.evidence),
  ];
  if (profile.fullName && !appearsIn(originalText, profile.fullName)) throw new Error("CV extraction name was not found in the original text");
  if (passages.some(passage => !passage || !appearsIn(originalText, passage))) throw new Error("CV extraction evidence was not found in the original text");
  const professionalFacts = Boolean(profile.professionalTitle || profile.summary.trim() || profile.experience.length || profile.skills.length || profile.education.length || profile.certifications.length || profile.languages.length || profile.projects.length);
  if (originalText.trim().length > 200 && !professionalFacts) throw new Error("Structured extraction returned no professional information from a substantial CV");
  return profile;
}

export function validateReview(value: unknown, requirements: Requirement[], originalText: string): QualificationReview {
  const review = qualificationReviewSchema.parse(value);
  if (review.requirements.length !== requirements.length) throw new Error("Requirement analysis returned an incomplete result");
  for (let index = 0; index < requirements.length; index++) {
    const result = review.requirements[index];
    const requirement = requirements[index];
    if (result.requirementId !== requirement.id || result.description !== requirement.description) throw new Error("Requirement analysis did not match the project requirements");
    if (result.evidence.some(passage => !passage || !appearsIn(originalText, passage))) throw new Error("Requirement evidence was not found in the original CV text");
    if (["DOCUMENTED", "PARTIAL", "CONTRADICTED"].includes(result.status) && result.evidence.length === 0) throw new Error("Requirement finding lacks supporting evidence");
    if (result.status === "NOT_DOCUMENTED" && result.evidence.length > 0) throw new Error("Missing information cannot have supporting evidence");
  }
  return review;
}

export function qualificationOnly(profile: CvProfile): CvProfile {
  const escapedName = profile.fullName?.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const namePattern = escapedName ? new RegExp(escapedName, "gi") : null;
  return cvProfileSchema.parse(JSON.parse(JSON.stringify(profile, (key, value: unknown) => {
    if (key === "fullName") return null;
    if (typeof value !== "string") return value;
    if (key === "evidence" && namePattern?.test(value)) { namePattern.lastIndex = 0; return ""; }
    if (namePattern) namePattern.lastIndex = 0;
    return redactContactDetails(value.replace(namePattern ?? /$^/, "[name removed]"));
  })));
}

const phoneLabel = /(?:\b(?:phone|mobile|cell|tel(?:ephone)?)\b|հեռ(?:ախոս)?|тел(?:ефон)?|моб(?:ильный)?)/i;

function countryCode(country?: string): CountryCode | undefined {
  const code = country?.trim().toUpperCase();
  return code && isSupportedCountry(code as CountryCode) ? code as CountryCode : undefined;
}

function phoneMatches(text: string, country?: string) {
  const region = countryCode(country);
  return text.split(/\r?\n/).flatMap(line => {
    const matches = findPhoneNumbersInText(line, region);
    return matches.filter(match => {
      const source = line.slice(match.startsAt, match.endsAt);
      return match.number.isValid() && (source.trimStart().startsWith("+") || (Boolean(region) && phoneLabel.test(line)));
    }).map(match => ({ source: line.slice(match.startsAt, match.endsAt), number: match.number.number }));
  });
}

export function redactContactDetails(text: string, country?: string) {
  let redacted = text.replace(/[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}/g, "[email removed]");
  for (const match of phoneMatches(text, country)) redacted = redacted.replace(match.source, "[phone removed]");
  return redacted;
}

export function localContacts(text: string, country?: string) {
  const email = text.match(/[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}/)?.[0] ?? null;
  const phone = phoneMatches(text, country)[0]?.number ?? null;
  return { email, phone };
}
