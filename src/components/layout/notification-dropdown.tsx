'use client';

import { RefObject, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { formatDistanceToNow } from 'date-fns';
import { Button, buttonClasses } from '@/components/ui/button';

export interface Notification {
  _id: string;
  type:
    | 'note'
    | 'status_change'
    | 'email_response'
    | 'email_delivery_failed'
    | 'update_request_response'
    | 'nps_survey_completed'
    | 'checkin_no_response_24h'
    | 'referral_created'
    | 'duplicate_referral'
    | 'agent_reassignment_requested'
    | 'fee_breakdown_confirmed'
    | 'fee_breakdown_disputed';
  duplicateReviewId?: string;
  duplicateStatus?: 'pending' | 'accepted' | 'rejected' | 'reassignment_requested';
  referralId: string;
  borrowerName: string;
  actorRole: string;
  actorName: string;
  content: string;
  readAt: string | null;
  createdAt: string;
}

interface NotificationDropdownProps {
  notifications: Notification[];
  onClose: () => void;
  onNotificationsChanged?: () => void;
  anchorRef: RefObject<HTMLElement>;
}

const PANEL_MARGIN = 8;

function DuplicateReview({
  reviewId, status, onClose, onChanged,
}: {
  reviewId: string;
  status: Notification['duplicateStatus'];
  onClose: () => void;
  onChanged: (status?: 'accepted' | 'rejected') => void;
}) {
  const [saving, setSaving] = useState<'accept' | 'reject' | null>(null);
  const [error, setError] = useState('');
  const decide = async (decision: 'accept' | 'reject') => {
    if (saving || status !== 'pending') return;
    setSaving(decision);
    setError('');
    const fallback = 'Could not confirm your decision. Please try again.';
    try {
      const response = await fetch(`/api/admin/inbound-duplicates/${reviewId}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ decision }),
      });
      const result = await response.json();
      if (!response.ok || (result.status !== 'accepted' && result.status !== 'rejected')) {
        setError(result.error || fallback);
        onChanged();
        return;
      }
      onChanged(result.status);
    } catch {
      setError(fallback);
      onChanged();
    } finally {
      setSaving(null);
    }
  };

  return (
    <div className="pb-3 pl-14 pr-4 text-xs text-foreground-muted">
      {status === 'pending' ? (
        <>
          <p>Accepting creates a new referral and counts as a transfer. Rejecting keeps only the original, including any loan number update.</p>
          <div className="mt-2 grid grid-cols-2 gap-2">
            <Button disabled={!!saving} loading={saving === 'accept'} onClick={() => decide('accept')}>
              Accept
            </Button>
            <Button variant="secondary" disabled={!!saving} loading={saving === 'reject'} onClick={() => decide('reject')}>
              Reject
            </Button>
          </div>
          {error && <p role="alert" className="mt-2 text-danger">{error}</p>}
        </>
      ) : (
        <p role="status">
          {status === 'accepted' && (
            <>Accepted. <Link className="underline" href={`/referrals/${reviewId}`} onClick={onClose}>Open new referral</Link></>
          )}
          {status === 'rejected' && 'Rejected. Original referral kept.'}
          {status === 'reassignment_requested' && 'New agent requested. Original referral kept.'}
        </p>
      )}
    </div>
  );
}

export function NotificationDropdown({
  notifications: initialNotifications,
  onClose,
  onNotificationsChanged,
  anchorRef,
}: NotificationDropdownProps) {
  const router = useRouter();
  const dropdownRef = useRef<HTMLDivElement>(null);
  const [notifications, setNotifications] = useState<Notification[]>(initialNotifications);
  const [pendingOnly, setPendingOnly] = useState(false);
  const [markingAllRead, setMarkingAllRead] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [position, setPosition] = useState<{ top: number; left: number; width: number } | null>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  // Anchor the panel to the bell using fixed positioning so it can never be
  // clipped by the (overflow/stacking) context of the nav shell, and always
  // stays fully on screen on both desktop and mobile.
  useLayoutEffect(() => {
    const updatePosition = () => {
      const anchor = anchorRef.current;
      if (!anchor) return;
      const rect = anchor.getBoundingClientRect();
      const viewportWidth = window.innerWidth;
      const width = Math.min(384, viewportWidth - PANEL_MARGIN * 2);
      // Prefer right-aligning the panel to the bell (opens leftward). If that
      // would run off the left edge (e.g. bell inside the narrow sidebar),
      // open to the right of the bell instead.
      let left = rect.right - width;
      if (left < PANEL_MARGIN) {
        left = rect.right + PANEL_MARGIN;
      }
      left = Math.max(PANEL_MARGIN, Math.min(left, viewportWidth - width - PANEL_MARGIN));
      const top = rect.bottom + PANEL_MARGIN;
      setPosition({ top, left, width });
    };

    updatePosition();
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);
    return () => {
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
    };
  }, [anchorRef]);

  const unreadCount = notifications.filter((n) => n.readAt == null).length;
  const pending = notifications.filter((n) => n.type === 'duplicate_referral' && n.duplicateStatus === 'pending');
  const visible = pendingOnly && pending.length ? pending : notifications;

  // Update local state when initialNotifications changes
  useEffect(() => {
    setNotifications(initialNotifications);
  }, [initialNotifications]);

  // Close dropdown when clicking outside (ignoring the anchor so its own click
  // handler can toggle the panel closed without an immediate reopen).
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as Node;
      const clickedAnchor = anchorRef.current?.contains(target);
      const clickedPanel = dropdownRef.current?.contains(target);
      if (!clickedAnchor && !clickedPanel) {
        onClose();
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [onClose, anchorRef]);

  const handleNotificationClick = async (notificationId: string, referralId: string) => {
    const clickedNotification = notifications.find((notification) => notification._id === notificationId);
    const shouldMarkAsRead = clickedNotification?.readAt == null;
    const previousNotifications = notifications;
    if (shouldMarkAsRead) {
      setNotifications((prev) =>
        prev.map((notification) =>
          notification._id === notificationId
            ? { ...notification, readAt: new Date().toISOString() }
            : notification
        )
      );
    }

    // Mark clicked notification as read
    try {
      if (shouldMarkAsRead) {
        const response = await fetch(`/api/admin/notifications/${notificationId}`, {
          method: 'PATCH',
        });
        if (!response.ok) {
          throw new Error('Failed to mark notification as read');
        }
        if (onNotificationsChanged) {
          onNotificationsChanged();
        }
      }
    } catch (error) {
      console.error('Failed to mark notification as read:', error);
      if (shouldMarkAsRead) {
        setNotifications(previousNotifications);
      }
      if (onNotificationsChanged) {
        onNotificationsChanged();
      }
    }
    
    // Navigate to referral page
    router.push(`/referrals/${referralId}`);
    onClose();
  };

  const handleMarkAllRead = async (event: React.MouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
    if (unreadCount === 0 || markingAllRead) {
      return;
    }

    const previousNotifications = notifications;
    const readAt = new Date().toISOString();
    setMarkingAllRead(true);
    setNotifications((prev) =>
      prev.map((notification) =>
        notification.readAt == null ? { ...notification, readAt } : notification
      )
    );

    try {
      const response = await fetch('/api/admin/notifications/read', { method: 'POST' });
      if (!response.ok) {
        throw new Error('Failed to mark all notifications as read');
      }
      onNotificationsChanged?.();
    } catch (error) {
      console.error('Failed to mark all notifications as read:', error);
      setNotifications(previousNotifications);
      onNotificationsChanged?.();
    } finally {
      setMarkingAllRead(false);
    }
  };

  const getNotificationIcon = (type: Notification['type']) => {
    switch (type) {
      case 'note':
        return '📝';
      case 'status_change':
        return '🔄';
      case 'email_response':
        return '📧';
      case 'email_delivery_failed':
        return '📪';
      case 'update_request_response':
        return '✅';
      case 'nps_survey_completed':
        return '⭐';
      case 'checkin_no_response_24h':
        return '⚠️';
      case 'referral_created':
        return '🔔';
      case 'duplicate_referral':
        return '📋';
      case 'agent_reassignment_requested':
        return '👤';
      case 'fee_breakdown_confirmed':
        return '💵';
      case 'fee_breakdown_disputed':
        return '🚩';
    }

    const exhaustiveCheck: never = type;
    return exhaustiveCheck;
  };

  if (!mounted) {
    return null;
  }

  return createPortal(
    <div
      ref={dropdownRef}
      style={{
        top: position?.top ?? -9999,
        left: position?.left ?? -9999,
        width: position?.width,
        maxHeight: `calc(100dvh - ${(position?.top ?? 0) + PANEL_MARGIN}px)`,
      }}
      className="fixed z-[100] flex flex-col rounded-lg border border-border bg-surface-raised shadow-raised"
    >
      <div className="flex items-center justify-between gap-2 border-b border-border px-4 py-3">
        <h3 className="text-sm font-semibold text-foreground">Notifications</h3>
        {notifications.length > 0 && unreadCount > 0 ? (
          <button
            type="button"
            onClick={handleMarkAllRead}
            disabled={markingAllRead}
            className={buttonClasses({
              variant: 'secondary',
              size: 'sm',
              className: 'shrink-0 text-foreground-muted'
            })}
          >
            Mark all as read
          </button>
        ) : null}
      </div>

      {pending.length > 0 && (
        <button
          type="button"
          className="border-b border-border bg-surface-muted px-4 py-2 text-left text-sm font-medium text-primary hover:underline"
          onClick={() => setPendingOnly(!pendingOnly)}
        >
          {pendingOnly ? 'Show all notifications' : `Review duplicates (${pending.length})`}
        </button>
      )}
      <div className="max-h-96 min-h-0 overflow-y-auto">
        {notifications.length === 0 ? (
          <div className="px-4 py-8 text-center">
            <p className="text-sm text-foreground-subtle">No notifications</p>
          </div>
        ) : (
          <div className="divide-y divide-border">
            {visible.map((notification) => (
              <div key={notification._id}>
                <button
                  type="button"
                  onClick={() => handleNotificationClick(notification._id, notification.referralId)}
                  className="w-full px-4 py-3 text-left transition hover:bg-surface-muted"
                >
                  <div className="flex items-start gap-3">
                    <span className="text-xl">{getNotificationIcon(notification.type)}</span>
                    <div className="min-w-0 flex-1 break-words">
                      <div className="flex items-center gap-2">
                        {notification.readAt == null && (
                          <span
                            className="inline-block h-2 w-2 rounded-full bg-danger"
                            aria-label="Unread notification"
                          />
                        )}
                        <p className={`text-sm font-semibold hover:underline ${notification.readAt == null ? 'text-primary' : 'text-foreground-muted'}`}>
                          {notification.borrowerName}
                        </p>
                      </div>
                      <p className={`mt-1 text-sm ${notification.readAt == null ? 'text-foreground' : 'text-foreground-subtle'}`}>
                        {notification.content}
                      </p>
                      <p className="mt-1 text-xs text-foreground-subtle">
                        {formatDistanceToNow(new Date(notification.createdAt), {
                          addSuffix: true,
                        })}
                        {notification.type === 'duplicate_referral' && (
                          <span className="ml-2 underline">View original referral</span>
                        )}
                      </p>
                    </div>
                  </div>
                </button>
                {notification.type === 'duplicate_referral' && notification.duplicateReviewId && notification.duplicateStatus && (
                  <DuplicateReview
                    reviewId={notification.duplicateReviewId}
                    status={notification.duplicateStatus}
                    onClose={onClose}
                    onChanged={(status) => {
                      if (status) {
                        setNotifications((prev) => prev.map((n) => n._id === notification._id
                          ? { ...n, duplicateStatus: status, readAt: n.readAt ?? new Date().toISOString() }
                          : n
                        ));
                        router.refresh();
                      }
                      onNotificationsChanged?.();
                    }}
                  />
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>,
    document.body
  );
}
