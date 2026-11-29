export type HandoverLookup = {
  claimId: string;
  claimStatus: string;
  alreadyUsed: boolean;
  isOwnClaim: boolean;
  reportId: string;
  itemTitle: string;
  itemLocation: string;
  claimantUsername: string;
  claimantType: string;
};

/** Finds the 64-character code inside whatever was scanned or pasted (the full link or just the code). */
export function extractHandoverCode(text: string): string | null {
  return text.match(/\b[0-9a-f]{64}\b/i)?.[0].toLowerCase() ?? null;
}
