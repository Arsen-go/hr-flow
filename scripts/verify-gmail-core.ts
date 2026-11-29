import assert from "node:assert/strict";
import { encryptToken, decryptToken } from "../server/gmail/crypto";
import { createOAuthState, verifyOAuthState } from "../server/gmail/oauth-state";
import { resolveLabelDestination, supportedAttachmentParts } from "../server/gmail/sync.logic";

process.env.AUTH_SECRET = "focused-gmail-verification-only-secret";
process.env.GMAIL_TOKEN_ENCRYPTION_KEY = "00112233445566778899aabbccddeeff00112233445566778899aabbccddeeff";

const mockedGmailMessage = {
  id: "synthetic-message-1",
  labelIds: ["INBOX", "Label_backend"],
  payload: { parts: [
    { partId: "0", mimeType: "multipart/mixed", parts: [
      { partId: "1", filename: "resume.pdf", mimeType: "application/pdf", body: { attachmentId: "synthetic-part-1", size: 1234 } },
      { partId: "2", filename: "portfolio.docx", mimeType: "application/octet-stream", body: { attachmentId: "synthetic-part-2", size: 4321 } },
      { partId: "3", filename: "image.png", mimeType: "image/png", body: { attachmentId: "synthetic-part-3", size: 80 } },
      { partId: "4", filename: "inline.pdf", mimeType: "application/pdf", body: { size: 50 } },
    ] },
  ] },
};

const supported = supportedAttachmentParts(mockedGmailMessage.payload.parts);
assert.deepEqual(supported.map(part => part.filename), ["resume.pdf", "portfolio.docx"]);
assert.equal(supported.some(part => "data" in (part.body ?? {})), false, "message parsing must not retain attachment bytes");

const ruleSet = [
  { labelId: "Label_backend", labelName: "Backend", projectId: "project-1", projectName: "Backend Engineer" },
  { labelId: "Label_node", labelName: "Node", projectId: "project-1", projectName: "Backend Engineer" },
];
assert.equal(resolveLabelDestination(mockedGmailMessage.labelIds, ruleSet).kind, "AUTO", "multiple matching labels for one project stay unambiguous");
assert.equal(resolveLabelDestination(mockedGmailMessage.labelIds, [...ruleSet, { labelId: "Label_backend", labelName: "Backend", projectId: "project-2", projectName: "Frontend Engineer" }]).kind, "CONFLICT");
assert.equal(resolveLabelDestination(["INBOX"], ruleSet).kind, "UNMATCHED");

const credential = "synthetic-refresh-token";
assert.equal(decryptToken(encryptToken(credential)), credential);
const state = createOAuthState("company-synthetic", "user-synthetic");
assert.equal(verifyOAuthState(state, "company-synthetic", "user-synthetic"), true);
assert.equal(verifyOAuthState(`${state}x`, "company-synthetic", "user-synthetic"), false);
assert.equal(verifyOAuthState(state, "another-company", "user-synthetic"), false);

console.log("Focused synthetic Gmail checks passed: attachment selection, label routing decisions, AES-GCM token roundtrip, and OAuth state validation.");
