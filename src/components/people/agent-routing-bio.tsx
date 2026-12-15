'use client';

import { useState } from 'react';
import useSWR from 'swr';

import { Button } from '@/components/ui/button';
import { FieldGroup } from '@/components/ui/field-group';
import { Textarea } from '@/components/ui/input';
import { fetcher } from '@/utils/fetcher';

const endpoint = '/api/me/routing-bio';
type Bio = { bio: string };

export function AgentRoutingBio({ agentId }: { agentId?: string }) {
  const { data, error, mutate } = useSWR<Bio>([endpoint, agentId], () => fetcher<Bio>(endpoint));
  const [draft, setDraft] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState('');
  const [failure, setFailure] = useState('');
  const bio = draft ?? data?.bio ?? '';

  async function save() {
    if (saving || !data) return;
    setSaving(true);
    setFailure('');
    try {
      const response = await fetch(endpoint, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ bio: bio.trim() }),
      });
      const result = await response.json();
      if (!response.ok) {
        setFailure(result.error || 'Couldn’t save your bio. Try again.');
        return;
      }
      await mutate(result, false);
      setDraft(null);
      setNotice(result.bio ? 'Bio saved.' : 'Bio cleared.');
    } catch {
      setFailure('Couldn’t confirm your changes. Try saving again.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <FieldGroup
      title="Bio"
      description="In Referrio, only you and admins can read your bio. Admins may use OpenAI to review it for referral matching. Your bio won’t affect your KPIs."
    >
      {!data ? (
        error ? (
          <div className="flex flex-wrap items-center gap-2">
            <p role="alert" className="text-sm text-danger">Couldn’t load your bio.</p>
            <Button size="sm" variant="secondary" onClick={() => void mutate()}>Retry</Button>
          </div>
        ) : <p role="status" className="text-sm text-foreground-muted">Loading bio…</p>
      ) : (
        <div className="space-y-3">
          <label className="block space-y-1.5">
            <span className="text-sm font-medium">About your work <span className="font-normal text-foreground-muted">(optional)</span></span>
            <Textarea
              placeholder="Where do you work? What kinds of buyers and sellers do you help? When would you travel farther or want to discuss a referral first?"
              rows={5}
              value={bio}
              maxLength={4000}
              disabled={saving}
              onChange={(event) => {
                setDraft(event.target.value);
                setNotice('');
                setFailure('');
              }}
            />
          </label>
          {data.bio && bio.trim() !== data.bio && (
            <p className="text-xs text-foreground-muted">
              Saving removes routing details and coverage based only on your previous bio. An admin can review your updated bio.
            </p>
          )}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs tabular-nums text-foreground-muted">{bio.length.toLocaleString('en-US')} / 4,000</span>
            <div className="flex flex-wrap items-center gap-2">
              {notice && <p role="status" className="text-sm text-foreground">{notice}</p>}
              {bio !== data.bio && (
                <Button variant="ghost" disabled={saving} onClick={() => { setDraft(null); setFailure(''); }}>Cancel</Button>
              )}
              <Button disabled={bio.trim() === data.bio} loading={saving} onClick={() => void save()}>
                {saving ? 'Saving…' : data.bio && !bio.trim() ? 'Clear bio' : 'Save bio'}
              </Button>
            </div>
          </div>
          {failure && <p role="alert" className="text-sm text-danger">{failure}</p>}
        </div>
      )}
    </FieldGroup>
  );
}
