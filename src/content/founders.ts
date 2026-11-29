/**
 * Founder details for the landing page and the YC answers. Left empty on purpose: these must come from the
 * founder, never be invented. Fill in and redeploy; empty entries are not rendered.
 */
export type Founder = { name: string; role: string; bio: string; link?: string };

export const FOUNDERS: Founder[] = [
  // { name: "", role: "Founder", bio: "One or two sentences: what you built before, and why you care about this problem.", link: "https://www.linkedin.com/in/..." },
];

/** Optional answer to "Why did you pick this idea?". Empty → not shown. */
export const WHY_US = "";
