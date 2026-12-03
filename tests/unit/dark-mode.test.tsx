import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ThemeProvider } from '@/components/providers/theme-provider';
import { ThemeToggle } from '@/components/layout/theme-toggle';
import { PublicHeader } from '@/components/layout/public-header';
import { AdminHeader } from '@/components/layout/admin-header';
import { AdminSidebar } from '@/components/layout/admin-sidebar';

vi.mock('next/navigation', () => ({
  usePathname: () => '/',
  useRouter: () => ({
    push: vi.fn(),
    refresh: vi.fn(),
    replace: vi.fn(),
    back: vi.fn(),
    forward: vi.fn(),
    prefetch: vi.fn(),
  }),
}));

vi.mock('@/components/layout/public-auth-nav', () => ({
  PublicAuthNav: () => <span data-testid="mock-public-auth">Masuk</span>,
}));

vi.mock('@/components/layout/admin-auth-status', () => ({
  AdminAuthStatus: () => <span data-testid="mock-admin-auth">Staf</span>,
}));

function stubMatchMedia() {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  });
}

beforeEach(() => {
  stubMatchMedia();
  localStorage.clear();
  document.documentElement.classList.remove('dark', 'light');
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        generatedAt: new Date().toISOString(),
        counts: {
          totalAttention: 0,
          newBookings: 0,
          startingSoon: 0,
          pendingPayment: 0,
          unpaidBalance: 0,
          needsReview: 0,
        },
        notifications: [],
        actionableBookings: [],
        checkedInBookings: [],
      }),
    }),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  document.documentElement.classList.remove('dark', 'light');
});

describe('Dark Mode (Pelanggan, Admin & Owner)', () => {
  it('merender tombol dark mode pada ThemeToggle dan mengganti kelas dark pada html', async () => {
    render(
      <ThemeProvider>
        <ThemeToggle />
      </ThemeProvider>,
    );

    const toggle = screen.getByTestId('navbar-theme-toggle');
    expect(toggle).toHaveAttribute('aria-label', 'Aktifkan mode gelap');
    expect(toggle).toHaveAttribute('aria-pressed', 'false');

    fireEvent.click(toggle);

    await waitFor(() => {
      expect(document.documentElement.classList.contains('dark')).toBe(true);
      expect(toggle).toHaveAttribute('aria-label', 'Aktifkan mode terang');
      expect(toggle).toHaveAttribute('aria-pressed', 'true');
    });

    fireEvent.click(toggle);

    await waitFor(() => {
      expect(document.documentElement.classList.contains('dark')).toBe(false);
      expect(toggle).toHaveAttribute('aria-label', 'Aktifkan mode gelap');
    });
  });

  it('menempatkan tombol dark mode tepat di navbar Pelanggan (PublicHeader)', async () => {
    render(
      <ThemeProvider>
        <PublicHeader />
      </ThemeProvider>,
    );

    const header = screen.getByRole('banner');
    const toggle = screen.getByTestId('navbar-theme-toggle');
    expect(header).toContainElement(toggle);
    expect(header.className).toContain('dark:bg-[#081022]/95');

    fireEvent.click(toggle);
    await waitFor(() => {
      expect(document.documentElement.classList.contains('dark')).toBe(true);
    });
  });

  it('menempatkan tombol dark mode di navbar Admin & Owner (AdminHeader) dan tidak di sidebar', async () => {
    const qc = new QueryClient();
    const { rerender } = render(
      <ThemeProvider>
        <QueryClientProvider client={qc}>
          <AdminSidebar userRole="admin" />
          <AdminHeader userRole="admin" />
        </QueryClientProvider>
      </ThemeProvider>,
    );

    const header = screen.getByRole('banner');
    const sidebar = screen.getByRole('complementary');
    const toggles = screen.getAllByTestId('navbar-theme-toggle');
    expect(toggles).toHaveLength(1);
    expect(header).toContainElement(toggles[0]!);
    expect(sidebar).not.toContainElement(toggles[0]!);
    expect(screen.getByText('Panel Admin Kasir SOB.7')).toBeInTheDocument();

    fireEvent.click(toggles[0]!);
    await waitFor(() => {
      expect(document.documentElement.classList.contains('dark')).toBe(true);
    });

    rerender(
      <ThemeProvider>
        <QueryClientProvider client={qc}>
          <AdminSidebar userRole="owner" />
          <AdminHeader userRole="owner" />
        </QueryClientProvider>
      </ThemeProvider>,
    );

    expect(screen.getByText('Panel Owner SOB.7')).toBeInTheDocument();
    expect(screen.getAllByTestId('navbar-theme-toggle')).toHaveLength(1);
    expect(screen.getByRole('banner')).toContainElement(screen.getByTestId('navbar-theme-toggle'));
  });
});
