import type { AiProvider, AiResult, CvProfile, QualificationReview, Requirement } from "./types";

export class MockProvider implements AiProvider {
  readonly name = "mock" as const;

  async extractProfile(text: string): Promise<AiResult<CvProfile>> {
    const lines = text.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
    const find = (labels: string[]) => lines.find(line => labels.some(label => line.toLocaleLowerCase().startsWith(`${label.toLocaleLowerCase()}:`))) ?? "";
    const afterLabel = (line: string) => line.slice(line.indexOf(":") + 1).trim();
    const name = afterLabel(find(["name", "full name", "անուն", "имя"]));
    const title = afterLabel(find(["title", "professional title", "պաշտոն", "должность"]));
    const summary = afterLabel(find(["summary", "ամփոփում", "резюме"]));
    const items = (labels: string[]) => {
      const line = find(labels);
      return line ? afterLabel(line).split(/[,;]+/).map(value => value.trim()).filter(Boolean).map(name => ({ name, evidence: line })) : [];
    };
    const experience = lines.filter(line => /^(?:experience|աշխատանքային փորձ|опыт):/i.test(line)).map(line => {
      const [jobTitle = "", employer = "", dates = "", responsibilities = ""] = afterLabel(line).split("|").map(part => part.trim());
      const [startDate = "", endDate = ""] = dates.split(/\s+[–-]\s+/).map(part => part.trim());
      return { employer, jobTitle, startDate, endDate, responsibilities: responsibilities ? [responsibilities] : [], achievements: [], evidence: line };
    });
    const educationLine = find(["education", "կրթություն", "образование"]);
    const education = educationLine ? [{ qualification: afterLabel(educationLine), institution: "", dates: "", evidence: educationLine }] : [];
    const projects = lines.filter(line => /^(?:project|նախագիծ|проект):/i.test(line)).map(line => ({ name: afterLabel(line), description: "", evidence: line }));
    return {
      value: { fullName: name || null, professionalTitle: title || null, summary, experience, skills: items(["skills", "հմտություններ", "навыки"]), education, certifications: items(["certifications", "հավաստագրեր", "сертификаты"]), languages: items(["languages", "լեզուներ", "языки"]), projects },
      usage: { inputTokens: 0, outputTokens: 0 }, model: "mock",
    };
  }

  async reviewQualifications(_profile: CvProfile, requirements: Requirement[]): Promise<AiResult<QualificationReview>> {
    return {
      value: {
        requirements: requirements.map(item => ({ requirementId: item.id, description: item.description, status: "NOT_DOCUMENTED", evidence: [], explanation: "Mock provider did not evaluate this requirement.", clarification: "Review the original CV manually." })),
        professionalSummary: "Mock analysis only. Review the original CV.", relevantExperience: [], clarificationQuestions: [], interviewQuestions: [],
      },
      usage: { inputTokens: 0, outputTokens: 0 }, model: "mock",
    };
  }
}
