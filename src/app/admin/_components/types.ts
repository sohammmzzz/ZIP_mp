/** Result returned by every admin Server Action (shown by <ActionForm>). */
export interface ActionResult {
  ok: boolean;
  message: string;
  /** optional structured detail (e.g. a tick summary) rendered as JSON */
  details?: unknown;
  /** optional follow-up hint, e.g. offering retire when delete is blocked */
  hint?: string;
}
