export type GmailAttachmentPart = { partId?: string; filename?: string; mimeType?: string; body?: { attachmentId?: string; size?: number }; parts?: GmailAttachmentPart[] };

function allParts(parts: GmailAttachmentPart[] = []): GmailAttachmentPart[] {
  return parts.flatMap(part => [part, ...allParts(part.parts)]);
}

export function supportedAttachmentParts(parts: GmailAttachmentPart[] = []) {
  return allParts(parts).filter(part => {
    const filename = part.filename?.toLocaleLowerCase() ?? "";
    return Boolean(part.body?.attachmentId) && (filename.endsWith(".pdf") || filename.endsWith(".docx"));
  });
}

export function resolveLabelDestination(labelIds: string[], rules: { labelId: string; labelName: string; projectId: string; projectName: string }[]) {
  const matches = rules.filter(rule => labelIds.includes(rule.labelId));
  const destinations = [...new Map(matches.map(rule => [rule.projectId, rule])).values()];
  return {
    kind: destinations.length === 1 ? "AUTO" as const : destinations.length > 1 ? "CONFLICT" as const : "UNMATCHED" as const,
    projectId: destinations.length === 1 ? destinations[0].projectId : null,
    projectNames: destinations.map(rule => rule.projectName),
    matchedLabelIds: [...new Set(matches.map(rule => rule.labelId))],
    matchedLabelNames: [...new Set(matches.map(rule => rule.labelName))],
  };
}
