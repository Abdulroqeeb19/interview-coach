/** Offline trial and signed-license state shared by the app and Settings UI. */

export const TRIAL_DAYS = 14;

export type LicenseState = "trial" | "licensed" | "expired";

export type LicenseStatus = {
  state: LicenseState;
  plan: string | null;
  email: string | null;
  /** Epoch ms, or null for a lifetime license. */
  expiresAt: number | null;
  /** Days left in the trial or license, or 0 once expired. */
  daysLeft: number;
};

export type LicensePayload = {
  v: 1;
  email: string;
  plan: string;
  issued: number;
  expires: number | null;
};
