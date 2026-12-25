import { z } from 'zod';

export const loginSchema = z.object({
  username: z.string().trim().min(1, 'Tên đăng nhập hoặc email không được để trống'),
  password: z.string().min(1, 'Mật khẩu không được để trống'),
});

export const googleLoginSchema = z.object({
  credential: z.string().min(1).max(10_000),
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Mật khẩu hiện tại không được để trống'),
  newPassword: z
    .string()
    .min(6, 'Mật khẩu mới phải có ít nhất 6 ký tự')
    .max(128, 'Mật khẩu mới không được vượt quá 128 ký tự'),
});

export type LoginInput = z.infer<typeof loginSchema>;
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;
