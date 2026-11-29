// Compatibility shim: Admin no longer uses authenticator step-up.
export function setAdminStepUpHandler(_handler: (() => Promise<void>) | null) {}
export async function requestAdminStepUp(): Promise<void> { return; }
