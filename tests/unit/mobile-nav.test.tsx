import { fireEvent, render, screen } from '@testing-library/react';
import { usePathname } from 'next/navigation';
import { MobileNav } from '@/components/layout/mobile-nav';

jest.mock('next/navigation', () => ({ usePathname: jest.fn() }));
jest.mock('next-auth/react', () => ({ signOut: jest.fn() }));
jest.mock('@/components/layout/notification-bell', () => ({ NotificationBell: () => null }));

it('restores scrolling on navigation and keeps the drawer closed when going back', () => {
  const session = { user: { id: '1', role: 'admin', org: 'AHA' }, expires: '' } as const;
  const pathname = jest.mocked(usePathname);
  const initialOverflow = document.body.style.overflow;
  try {
    document.body.style.overflow = 'auto';
    pathname.mockReturnValue('/dashboard');
    const view = render(<MobileNav session={session} />);
    fireEvent.click(screen.getByRole('button', { name: 'Open navigation' }));
    expect(document.body.style.overflow).toBe('hidden');
    expect(screen.getByRole('dialog', { name: 'Navigation' })).toBeVisible();
    for (const path of ['/referrals', '/dashboard']) {
      pathname.mockReturnValue(path);
      view.rerender(<MobileNav session={session} />);
      expect(screen.getByRole('button', { name: 'Open navigation' })).toHaveAttribute('aria-expanded', 'false');
      expect(document.body.style.overflow).toBe('auto');
    }
  } finally {
    document.body.style.overflow = initialOverflow;
  }
});
