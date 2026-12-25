import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { prisma } from '../../../../../backend/src/lib/prisma.js';
import { passwordService } from '../../../../../backend/src/modules/auth/password.service.js';
import { AuthService } from '../../../../../backend/src/modules/auth/auth.service.js';
import { env } from '../../../../../backend/src/config/env.js';
import { sessionService } from '../../../../../backend/src/modules/auth/session.service.js';

describe('AuthService password change transaction', () => {
  const service = new AuthService();
  const user = {
    id: '11111111-1111-1111-1111-111111111111',
    username: 'teacher_test',
    password_hash: 'old-hash',
    full_name: 'Teacher Test',
    contact: null,
    role: 'TEACHER' as const,
    status: 'ACTIVE' as const,
    must_change_password: true,
    password_changed_at: null,
    created_at: new Date(),
    updated_at: new Date(),
  };

  beforeEach(() => vi.restoreAllMocks());

  it('updates the password and revokes other sessions in one transaction', async () => {
    vi.spyOn(prisma.user, 'findUnique').mockResolvedValue(user);
    vi.spyOn(passwordService, 'verifyPassword').mockResolvedValue(true);
    vi.spyOn(passwordService, 'hashPassword').mockResolvedValue('new-hash');

    const updateUser = vi.fn().mockResolvedValue(user);
    const revokeSessions = vi.fn().mockResolvedValue({ count: 2 });
    const transaction = vi.spyOn(prisma, '$transaction').mockImplementation(async (callback: any) =>
      callback({
        user: { update: updateUser },
        authSession: { updateMany: revokeSessions },
      })
    );

    await service.changePassword(user.id, 'current-session-id', {
      currentPassword: 'old-password',
      newPassword: 'new-password',
    });

    expect(transaction).toHaveBeenCalledOnce();
    expect(updateUser).toHaveBeenCalledWith(expect.objectContaining({ where: { id: user.id } }));
    expect(revokeSessions).toHaveBeenCalledWith({
      where: {
        user_id: user.id,
        revoked_at: null,
        id: { not: 'current-session-id' },
      },
      data: { revoked_at: expect.any(Date) },
    });
  });
});

describe('AuthService login identifiers', () => {
  const originalClientId = env.GOOGLE_CLIENT_ID;
  const service = new AuthService();
  const user = {
    id: '11111111-1111-1111-1111-111111111111',
    username: 'teacher_test',
    password_hash: 'hash',
    full_name: 'Teacher Test',
    contact: 'Teacher@Gmail.com',
    role: 'TEACHER' as const,
    status: 'ACTIVE' as const,
    must_change_password: false,
    password_changed_at: null,
    created_at: new Date(),
    updated_at: new Date(),
  };

  beforeEach(() => vi.restoreAllMocks());
  afterEach(() => { env.GOOGLE_CLIENT_ID = originalClientId; });

  it('accepts an email-shaped username even when the contact is empty', async () => {
    vi.spyOn(prisma.user, 'findUnique').mockResolvedValue({ ...user, username: 'admin@mail.com', contact: null });
    const contacts = vi.spyOn(prisma.user, 'findMany').mockResolvedValue([]);
    vi.spyOn(passwordService, 'verifyPassword').mockResolvedValue(true);
    vi.spyOn(sessionService, 'createSession').mockResolvedValue({ rawToken: 'token', expiresAt: new Date() });

    const result = await service.login({ username: 'ADMIN@mail.com', password: 'secret' });
    expect(result.user.username).toBe('admin@mail.com');
    expect(contacts).not.toHaveBeenCalled();
  });

  it('accepts a saved email case insensitively with the account password', async () => {
    vi.spyOn(prisma.user, 'findUnique').mockResolvedValue(null);
    const findMany = vi.spyOn(prisma.user, 'findMany').mockResolvedValue([user]);
    vi.spyOn(passwordService, 'verifyPassword').mockResolvedValue(true);
    vi.spyOn(sessionService, 'createSession').mockResolvedValue({ rawToken: 'token', expiresAt: new Date() });

    const result = await service.login({ username: 'teacher@gmail.com', password: 'secret' });

    expect(findMany).toHaveBeenCalledWith({ where: { contact: { equals: 'teacher@gmail.com', mode: 'insensitive' } }, take: 2 });
    expect(result.user.id).toBe(user.id);
  });

  it('rejects an email shared by multiple accounts', async () => {
    vi.spyOn(prisma.user, 'findUnique').mockResolvedValue(null);
    vi.spyOn(prisma.user, 'findMany').mockResolvedValue([user, { ...user, id: 'other' }]);
    vi.spyOn(passwordService, 'verifyPassword').mockResolvedValue(false);
    const createSession = vi.spyOn(sessionService, 'createSession');

    await expect(service.login({ username: 'teacher@gmail.com', password: 'secret' })).rejects.toMatchObject({ code: 'INVALID_CREDENTIALS' });
    expect(createSession).not.toHaveBeenCalled();
  });

  it('accepts a verified Google Gmail token for one active account', async () => {
    env.GOOGLE_CLIENT_ID = 'test-client-id';
    const verify = vi.fn().mockResolvedValue({ email: 'teacher@gmail.com', email_verified: true });
    vi.spyOn(prisma.user, 'findMany').mockResolvedValue([user]);
    vi.spyOn(sessionService, 'createSession').mockResolvedValue({ rawToken: 'token', expiresAt: new Date() });

    const result = await new AuthService(verify).loginWithGoogle('google-token');

    expect(verify).toHaveBeenCalledWith('google-token', 'test-client-id');
    expect(result.user.id).toBe(user.id);
  });

  it('rejects a Google token without a verified authoritative email', async () => {
    env.GOOGLE_CLIENT_ID = 'test-client-id';
    const googleService = new AuthService(async () => ({ email: 'teacher@example.com', email_verified: true }));
    const findMany = vi.spyOn(prisma.user, 'findMany');

    await expect(googleService.loginWithGoogle('google-token')).rejects.toMatchObject({ code: 'INVALID_GOOGLE_CREDENTIAL' });
    expect(findMany).not.toHaveBeenCalled();
  });

  it('rejects a Google login for an inactive account', async () => {
    env.GOOGLE_CLIENT_ID = 'test-client-id';
    const googleService = new AuthService(async () => ({ email: 'teacher@gmail.com', email_verified: true }));
    vi.spyOn(prisma.user, 'findMany').mockResolvedValue([{ ...user, status: 'INACTIVE' }]);

    await expect(googleService.loginWithGoogle('google-token')).rejects.toMatchObject({ code: 'GOOGLE_ACCOUNT_NOT_FOUND' });
  });
});
