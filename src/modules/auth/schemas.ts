import { z } from 'zod';
import { tryNormalizeIndonesianPhone } from '@/lib/phone';

export const registerSchema = z
  .object({
    name: z.string().trim().min(2, 'Nama minimal 2 karakter').max(100, 'Nama terlalu panjang'),
    address: z
      .string({ error: 'Alamat wajib diisi' })
      .trim()
      .min(1, 'Alamat wajib diisi')
      .max(255, 'Alamat maksimal 255 karakter'),
    phone: z.string().trim().min(1, 'Nomor HP wajib diisi'),
    phoneConfirm: z.string().trim().min(1, 'Konfirmasi nomor HP wajib diisi'),
    password: z.string().min(8, 'Password minimal 8 karakter').max(128),
    acceptPolicy: z.literal(true, {
      error: 'Anda harus menyetujui Kebijakan Privasi',
    }),
  })
  .superRefine((data, ctx) => {
    const p1 = tryNormalizeIndonesianPhone(data.phone);
    if (!p1) {
      ctx.addIssue({
        code: 'custom',
        path: ['phone'],
        message: 'Format nomor HP tidak valid (gunakan awalan 08, 628, atau +628)',
      });
    }
    const p2 = tryNormalizeIndonesianPhone(data.phoneConfirm);
    if (!p2 || p1 !== p2) {
      ctx.addIssue({
        code: 'custom',
        path: ['phoneConfirm'],
        message: 'Konfirmasi nomor HP tidak cocok',
      });
    }
  });

export const loginSchema = z.object({
  phone: z.string().trim().min(1, 'Nomor HP wajib diisi'),
  password: z.string().min(1, 'Password wajib diisi'),
  next: z.string().optional(),
  rememberMe: z.boolean().optional().default(false),
});

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, 'Password saat ini wajib diisi'),
    newPassword: z.string().min(8, 'Password baru minimal 8 karakter').max(128),
    confirmNewPassword: z.string().min(1, 'Konfirmasi password baru wajib diisi'),
  })
  .refine((d) => d.newPassword === d.confirmNewPassword, {
    path: ['confirmNewPassword'],
    message: 'Konfirmasi password baru tidak cocok',
  });

export const adminResetPasswordSchema = z.object({
  customerId: z.string().uuid('ID pelanggan tidak valid'),
  reason: z
    .string()
    .trim()
    .min(5, 'Alasan wajib diisi minimal 5 karakter')
    .max(255, 'Alasan maksimal 255 karakter'),
});

export const adminDeleteCustomerSchema = z.object({
  customerId: z.string().uuid('ID pelanggan tidak valid'),
});

export const updateProfileSchema = z.object({
  name: z.string().trim().min(2, 'Nama minimal 2 karakter').max(100, 'Nama terlalu panjang'),
  address: z.string().trim().max(255, 'Alamat maksimal 255 karakter').optional().default(''),
});
