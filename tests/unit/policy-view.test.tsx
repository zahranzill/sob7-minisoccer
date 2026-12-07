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
      dpMode="FIXED"
      dpMinPercent={30}
      dpMinAmount={150_000}
      dpNightMinAmount={250_000}
      holdMinutes={5}
      settlementHours={24}
      minBookingHours={1}
      maxBookingHours={3}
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
    expect(screen.getByText(/07:00 – 22:00 WIB \(Close Order\)/i)).toBeInTheDocument();
    expect(screen.getAllByText(/3 jam \(s\.d\. 01:00 WIB\)/i).length).toBeGreaterThanOrEqual(2);
    expect(screen.queryByText(/PENDING_PAYMENT/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/non-refundable/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Argon2id/i)).not.toBeInTheDocument();
  });

  it('simulates tiered fixed DP (Rp150rb Siang/Sore & Rp250rb Malam) and toggles FAQ items', () => {
    renderPolicyView();

    expect(screen.getByText('Rp150rb / Rp250rb')).toBeInTheDocument();
    expect(screen.getAllByText(/Rp\s*150\.000/).length).toBeGreaterThanOrEqual(1);

    fireEvent.click(screen.getByRole('button', { name: /Mulai 17:00 · DP/i }));
    fireEvent.click(screen.getByRole('button', { name: /Rp\s*525\.000/ }));
    expect(screen.getAllByText(/Rp\s*250\.000/).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText(/Rp\s*275\.000/)).toBeInTheDocument();

    const faqButton = screen.getByRole('button', {
      name: /Apakah pemesanan bisa dibatalkan sendiri/i,
    });
    expect(faqButton).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(faqButton);
    expect(faqButton).toHaveAttribute('aria-expanded', 'true');
  });
});
