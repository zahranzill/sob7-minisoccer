import { describe, it, expect, afterEach } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { PolicyInteractiveView } from '@/components/policy/policy-interactive-view';

afterEach(() => {
  cleanup();
});

function renderPolicyView() {
  return render(
    <PolicyInteractiveView
      venueName="SOB.7 Mini Soccer"
      policyVersion="v1"
      timezone="Asia/Jakarta"
      dpMode="PERCENT"
      dpMinPercent={30}
      dpMinAmount={200_000}
      holdMinutes={5}
      settlementHours={24}
      minBookingHours={1}
      maxBookingHours={2}
      maxAdvanceDays={30}
      waHref="https://wa.me/6281100000002"
    />,
  );
}

describe('PolicyInteractiveView', () => {
  it('displays all policy chapters clearly in plain Indonesian without hiding controls', () => {
    renderPolicyView();

    expect(screen.queryByRole('searchbox')).not.toBeInTheDocument();
    expect(screen.queryByRole('tab')).not.toBeInTheDocument();

    expect(
      screen.getByText(/Ketentuan Pemesanan, Uang Muka \(DP\) & Pembatalan/i),
    ).toBeInTheDocument();
    expect(screen.getByText(/Syarat & Tata Tertib Penggunaan Lapangan/i)).toBeInTheDocument();
    expect(screen.getByText(/Kebijakan Privasi & Keamanan Data Pelanggan/i)).toBeInTheDocument();
    expect(
      screen.getByText(/1 Booking Free Wasit dan Free Minuman per Karton/i),
    ).toBeInTheDocument();
    expect(screen.getByText(/07:00 – 23:00 WIB/i)).toBeInTheDocument();
    expect(screen.queryByText(/PENDING_PAYMENT/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/non-refundable/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Argon2id/i)).not.toBeInTheDocument();
  });

  it('simulates 30% DP and remaining balance accurately and toggles FAQ items', () => {
    renderPolicyView();

    expect(screen.getByText(/Rp\s*157\.500/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Rp\s*900\.000/ }));
    expect(screen.getByText(/Rp\s*270\.000/)).toBeInTheDocument();

    const faqButton = screen.getByRole('button', {
      name: /Apakah pemesanan bisa dibatalkan sendiri/i,
    });
    expect(faqButton).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(faqButton);
    expect(faqButton).toHaveAttribute('aria-expanded', 'true');
  });
});
