export const surveyStatusOptions = [
  { value: 'eligible', label: 'All eligible' },
  { value: 'unsent', label: 'Not sent' },
  { value: 'partial', label: 'Partially sent' },
  { value: 'awaiting', label: 'Awaiting responses' },
  { value: 'completed', label: 'Completed' },
  { value: 'skipped', label: 'Skipped' },
] as const;

export type SurveyStatus = (typeof surveyStatusOptions)[number]['value'];

export function parseSurveyStatus(value?: string | null): SurveyStatus | null {
  return surveyStatusOptions.find((option) => option.value === value)?.value ?? null;
}

export type SurveyCoverage = Record<SurveyStatus | 'sent', number>;
