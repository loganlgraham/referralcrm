import { SurveyForm } from './survey-form';

export const metadata = {
  title: 'Share your feedback',
  description: 'Tell us what went well and what we could improve.',
  robots: { index: false },
  referrer: 'no-referrer',
};

export default function SurveyPage({
  searchParams,
}: {
  searchParams: { token?: string };
}) {
  const token =
    typeof searchParams.token === 'string' ? searchParams.token : '';
  return <SurveyForm key={token} token={token} />;
}
