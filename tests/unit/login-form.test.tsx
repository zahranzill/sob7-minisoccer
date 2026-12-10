import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import * as authActions from '@/modules/auth/actions';
import { LoginForm } from '@/components/auth/login-form';

vi.mock('@/modules/auth/actions', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/modules/auth/actions')>();
  return {
    ...actual,
    loginAction: vi.fn().mockResolvedValue({ ok: true }),
  };
});

beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
});

afterEach(() => {
  cleanup();
});

describe('LoginForm UI', () => {
  it('menampilkan placeholder "Masukan Nomor HP" dan fitur Ingat saya yang menyimpan serta mengisi ulang nomor HP', async () => {
    const { unmount } = render(<LoginForm />);

    const phoneInput = screen.getByLabelText('Nomor HP') as HTMLInputElement;
    expect(phoneInput).toHaveAttribute('placeholder', 'Masukan Nomor HP');
    expect(screen.queryByPlaceholderText('081234567890')).not.toBeInTheDocument();

    const rememberCheckbox = screen.getByLabelText('Ingat saya') as HTMLInputElement;
    expect(rememberCheckbox.checked).toBe(false);

    fireEvent.change(phoneInput, { target: { value: '085222233444' } });
    fireEvent.click(rememberCheckbox);
    expect(rememberCheckbox.checked).toBe(true);

    const passwordInput = screen.getByLabelText('Password') as HTMLInputElement;
    fireEvent.change(passwordInput, { target: { value: 'Rahasia123' } });

    const form = phoneInput.closest('form')!;
    fireEvent.submit(form);

    await waitFor(() => {
      expect(authActions.loginAction).toHaveBeenCalled();
    });
    expect(localStorage.getItem('sob7-remembered-phone')).toBe('085222233444');

    // Kunjungan berikutnya ke halaman login langsung mengisi nomor HP & mencentang Ingat saya
    unmount();
    render(<LoginForm />);

    const reloadedPhone = screen.getByLabelText('Nomor HP') as HTMLInputElement;
    const reloadedCheckbox = screen.getByLabelText('Ingat saya') as HTMLInputElement;
    expect(reloadedPhone.value).toBe('085222233444');
    expect(reloadedCheckbox.checked).toBe(true);

    // Menonaktifkan Ingat saya menghapus nomor HP tersimpan
    fireEvent.click(reloadedCheckbox);
    expect(reloadedCheckbox.checked).toBe(false);
    expect(localStorage.getItem('sob7-remembered-phone')).toBeNull();
  });

  it('dapat menampilkan dan menyembunyikan password melalui ikon mata', () => {
    render(<LoginForm />);

    const passwordInput = screen.getByLabelText('Password') as HTMLInputElement;
    expect(passwordInput.type).toBe('password');

    const toggleBtn = screen.getByRole('button', { name: 'Lihat password' });
    expect(toggleBtn).toHaveAttribute('aria-pressed', 'false');

    fireEvent.click(toggleBtn);
    expect(passwordInput.type).toBe('text');
    expect(screen.getByRole('button', { name: 'Sembunyikan password' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );

    fireEvent.click(screen.getByRole('button', { name: 'Sembunyikan password' }));
    expect(passwordInput.type).toBe('password');
  });
});
