/** What the server answers the page when it cannot answer with what was asked. */
export interface Problem {
  /** What happened, in the page's words. */
  message: string;
  /** What planar or forma said, as they said it; "" when they said nothing. */
  said: string;
}
