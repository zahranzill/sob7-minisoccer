import { describe, it, expect, afterEach } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { AuthCardShell } from '@/components/auth/auth-card-shell';
import { LoginForm } from '@/components/auth/login-form';
import { RegisterForm } from '@/components/auth/register-form';
import { CustomerAccountMenu } from '@/components/layout/customer-account-menu';
import { Logo } from '@/components/layout/logo';
import { logger } from '@/lib/logger';

afterEach(() => {
  cleanup();
});

describe('Logo component', () => {
  it('renders SOB.7 Mini Soccer placeholder brand', () => {
    const { getByText } = render(<Logo />);
    expect(getByText('SOB.7')).toBeInTheDocument();
    expect(getByText('Mini Soccer')).toBeInTheDocument();
  });
});

describe('AuthCardShell & auth pages navigation', () => {
  it('menampilkan tombol Kembali ke Beranda pada halaman masuk dan daftar', () => {
    const { container: loginContainer } = render(
      <AuthCardShell title="Masuk" subtitle="Masuk dengan nomor HP dan password Anda">
        <LoginForm />
      </AuthCardShell>,
    );
    expect(screen.getByRole('link', { name: 'Kembali ke Beranda' })).toHaveAttribute('href', '/');
    expect(loginContainer.querySelector('input[name="next"]')).toHaveValue('');

    cleanup();

    render(
      <AuthCardShell
        title="Daftar Akun Baru"
        subtitle="Buat akun untuk memesan lapangan di SOB.7 Mini Soccer"
      >
        <RegisterForm />
      </AuthCardShell>,
    );
    expect(screen.getByRole('link', { name: 'Kembali ke Beranda' })).toHaveAttribute('href', '/');
  });

  it('menampilkan field alamat wajib, redirect default ke beranda, serta tanpa keterangan nomor HP di RegisterForm', () => {
    const { container } = render(<RegisterForm />);

    expect(container.querySelector('input[name="next"]')).toHaveValue('/');
    expect(screen.queryByText(/Menerima format 08/i)).not.toBeInTheDocument();
    expect(screen.getByPlaceholderText('Masukan Nama Lengkap Anda')).toBeRequired();

    const addressInput = screen.getByLabelText('Alamat *');
    expect(addressInput).toBeRequired();
    expect(addressInput).toHaveAttribute('placeholder', 'Masukan Alamat Anda');
  });
});

describe('CustomerAccountMenu', () => {
  it('menampilkan nama pelanggan sebagai trigger dropdown berisi Informasi Akun dan tombol Keluar merah', () => {
    render(<CustomerAccountMenu name="Fahrul Faq" role="customer" />);

    const trigger = screen.getByRole('button', { name: /Fahrul Faq/i });
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();

    fireEvent.click(trigger);

    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    const menu = screen.getByRole('menu', { name: 'Menu akun pelanggan' });
    expect(menu).toBeInTheDocument();
    expect(menu.className).toContain('w-48');
    expect(menu.className).toContain('max-w-[calc(100vw-1.5rem)]');
    expect(menu.className).toContain('sm:w-56');

    const accountLink = screen.getByRole('menuitem', { name: 'Informasi Akun' });
    expect(accountLink).toHaveAttribute('href', '/akun/profil');

    const logoutButton = screen.getByRole('menuitem', { name: 'Keluar' });
    expect(logoutButton).toHaveAttribute('type', 'submit');
    expect(logoutButton.className).toContain('bg-red-600');
    expect(logoutButton.className).toContain('text-white');

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });
});

describe('logger', () => {
  it('exposes pino logging methods', () => {
    expect(typeof logger.info).toBe('function');
    expect(typeof logger.error).toBe('function');
    expect(typeof logger.debug).toBe('function');
  });
});
