// This switch is deliberately limited to the ephemeral database created by the local launcher.
export function isSurveySandbox(): boolean {
  return (
    process.env.SURVEY_SANDBOX === '1' &&
    !process.env.VERCEL &&
    !process.env.VERCEL_ENV &&
    /^mongodb:\/\/127\.0\.0\.1:\d+\/survey-fixture-[a-f0-9]+(?:\?tls=false)?$/.test(
      process.env.MONGODB_URI || '',
    ) &&
    /^http:\/\/127\.0\.0\.1:\d+$/.test(process.env.NEXTAUTH_URL || '')
  );
}
