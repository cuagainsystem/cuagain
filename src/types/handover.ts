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
  claimantStudentId: string;
  claimSubmittedAt: string;
  /** Set once the handover has been confirmed. */
  confirmedAt: string | null;
  photoPath: string | null;
};

/** The record of a finished handover. */
export type HandoverRecord = {
  confirmedAt: string;
  confirmedBy: string | null;
  photoUrl: string | null;
};

/** Finds the 64-character code inside whatever was scanned or pasted (the full link or just the code). */
export function extractHandoverCode(text: string): string | null {
  return text.match(/\b[0-9a-f]{64}\b/i)?.[0].toLowerCase() ?? null;
}
