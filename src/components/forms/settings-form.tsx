'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { FieldGrid, FieldGroup, FieldLabel } from '@/components/ui/field-group';
import { Input } from '@/components/ui/input';
import { AhaAutoAssignSettings } from '@/components/forms/aha-auto-assign-settings';
import { FubAccessSettings } from '@/components/forms/fub-access-settings';
import { DashboardReportBuilder } from '@/components/forms/dashboard-report-builder';
import { McReferralReportBuilder } from '@/components/forms/mc-referral-report-builder';
import { PageHeader } from '@/components/ui/page-header';

type ExportReport = 'referrals' | 'agents' | 'mcs' | 'deals';

const EXPORT_DEFINITIONS: Record<ExportReport, { label: string; helper: string }> = {
  referrals: {
    label: 'Referrals',
    helper: 'All inbound and assigned referrals with borrower, source, and status.'
  },
  agents: {
    label: 'Agents',
    helper: 'Roster with market centers, production, and key contact info.'
  },
  mcs: {
    label: 'Mortgage consultants',
    helper: 'Lender partners with referral totals and pre-approval conversions.'
  },
  deals: {
    label: 'Deals',
    helper: 'Closed and active deals with referral fee details.'
  }
};

export function SettingsForm() {
  const [tier1, setTier1] = useState(25);
  const [tier2, setTier2] = useState(35);
  const [loading, setLoading] = useState(false);
  const [exporting, setExporting] = useState<ExportReport | null>(null);

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setLoading(true);
    await new Promise((resolve) => setTimeout(resolve, 500));
    toast.success('Settings saved');
    setLoading(false);
  };

  const handleDownloadCsv = async (report: ExportReport) => {
    const { label } = EXPORT_DEFINITIONS[report];
    setExporting(report);
    try {
      const params = new URLSearchParams({ report });
      const response = await fetch(`/api/admin/exports?${params.toString()}`);
      if (!response.ok) {
        const message = await response.text();
        throw new Error(message || 'Unable to download export.');
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', `${report}-report.csv`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      toast.success(`${label} report is downloading.`);
    } catch (error) {
      console.error(error);
      toast.error('Unable to generate CSV export right now.');
    } finally {
      setExporting(null);
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Administration"
        title="Settings"
        description="Manage lead assignment, referral fees, FUB access, reports, and exports."
      />

      <AhaAutoAssignSettings />
      <FubAccessSettings />

      <form onSubmit={handleSubmit}>
        <FieldGroup
          title="Referral fee policy"
          description="Default tiers applied when a deal has no explicit referral fee override."
        >
          <FieldGrid>
            <label className="block space-y-1.5">
              <FieldLabel label="Closed price ≤ $400k" hint="% of commission" />
              <Input
                type="number"
                min="0"
                max="100"
                value={tier1}
                onChange={(event) => setTier1(Number(event.target.value))}
                className="text-numeric font-medium"
              />
            </label>
            <label className="block space-y-1.5">
              <FieldLabel label="Closed price above $400k" hint="% of commission" />
              <Input
                type="number"
                min="0"
                max="100"
                value={tier2}
                onChange={(event) => setTier2(Number(event.target.value))}
                className="text-numeric font-medium"
              />
            </label>
          </FieldGrid>
          <div className="mt-4">
            <Button type="submit" loading={loading}>
              {loading ? 'Saving…' : 'Save changes'}
            </Button>
          </div>
        </FieldGroup>
      </form>

      <DashboardReportBuilder />
      <McReferralReportBuilder />

      <FieldGroup
        title="CSV exports"
        description="Download detailed CSVs for referrals, agents, mortgage consultants, and deals."
      >
        <div className="grid gap-4 md:grid-cols-2">
          {(Object.keys(EXPORT_DEFINITIONS) as ExportReport[]).map((report) => {
            const definition = EXPORT_DEFINITIONS[report];
            const isDownloading = exporting === report;
            return (
              <div key={report} className="flex flex-col justify-between gap-3 rounded-lg border border-border p-4">
                <div>
                  <h4 className="text-sm font-semibold text-foreground">{definition.label}</h4>
                  <p className="mt-0.5 text-xs text-foreground-muted">{definition.helper}</p>
                </div>
                <Button
                  variant="outline"
                  className="w-full"
                  loading={isDownloading}
                  onClick={() => void handleDownloadCsv(report)}
                >
                  {isDownloading ? 'Preparing CSV…' : `Download ${definition.label.toLowerCase()} CSV`}
                </Button>
              </div>
            );
          })}
        </div>
      </FieldGroup>
    </div>
  );
}
