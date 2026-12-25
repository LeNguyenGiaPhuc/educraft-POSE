import { prisma } from '../../lib/prisma.js';
import { OAuth2Client } from 'google-auth-library';
import { env } from '../../config/env.js';
import { passwordService } from './password.service.js';
import { sessionService, type AuthenticatedUser } from './session.service.js';
import { UnauthorizedError, BadRequestError } from '../../shared/errors/app-error.js';
import type { LoginInput, ChangePasswordInput } from './auth.schemas.js';

const DUMMY_PASSWORD_HASH =
  '$argon2id$v=19$m=19456,t=2,p=1$9b1oP9Lhw/FRCs8+DgjXRg$WgAh//lwKNmbClsw6Q+d9TT49jV/82qt5Hml5oqxenE';

async function verifyGoogleIdToken(credential: string, clientId: string) {
  const ticket = await new OAuth2Client(clientId).verifyIdToken({ idToken: credential, audience: clientId });
  return ticket.getPayload();
}

export class AuthService {
  constructor(private verifyGoogleToken = verifyGoogleIdToken) {}

  async login(input: LoginInput): Promise<{ user: AuthenticatedUser; rawToken: string; expiresAt: Date }> {
    const identifier = input.username.trim();
    // Existing usernames take precedence, including usernames shaped like email addresses.
    let user = await prisma.user.findUnique({ where: { username: identifier.toLowerCase() } });
    if (!user && identifier.includes('@')) {
      const emailMatches = await prisma.user.findMany({
        where: { contact: { equals: identifier, mode: 'insensitive' } },
        take: 2,
      });
      user = emailMatches.length === 1 ? emailMatches[0] : null;
    }

    // Timing attack & enumeration prevention:
    // If user does not exist or user is not ACTIVE, perform a dummy verify and return generic failure.
    if (user?.status !== 'ACTIVE') {
      await passwordService.verifyPassword(
        DUMMY_PASSWORD_HASH,
        input.password
      );
      throw new UnauthorizedError('Tên đăng nhập, email hoặc mật khẩu không chính xác', 'INVALID_CREDENTIALS');
    }

    const isValid = await passwordService.verifyPassword(user.password_hash, input.password);
    if (!isValid) {
      throw new UnauthorizedError('Tên đăng nhập, email hoặc mật khẩu không chính xác', 'INVALID_CREDENTIALS');
    }

    const { rawToken, expiresAt } = await sessionService.createSession(user.id);

    const authUser: AuthenticatedUser = {
      id: user.id,
      username: user.username,
      fullName: user.full_name,
      role: user.role,
      status: user.status,
      contact: user.contact,
      mustChangePassword: user.must_change_password,
      sessionId: '',
    };

    return { user: authUser, rawToken, expiresAt };
  }

  async loginWithGoogle(credential: string): Promise<{ user: AuthenticatedUser; rawToken: string; expiresAt: Date }> {
    if (!env.GOOGLE_CLIENT_ID) {
      throw new UnauthorizedError('Đăng nhập Google chưa được cấu hình', 'GOOGLE_LOGIN_UNAVAILABLE');
    }

    let payload: Awaited<ReturnType<typeof verifyGoogleIdToken>>;
    try {
      payload = await this.verifyGoogleToken(credential, env.GOOGLE_CLIENT_ID);
    } catch {
      throw new UnauthorizedError('Xác thực Google không thành công', 'INVALID_GOOGLE_CREDENTIAL');
    }

    const email = payload?.email?.trim();
    const domain = email?.split('@')[1]?.toLowerCase();
    if (!email || !payload?.email_verified || (domain !== 'gmail.com' && payload.hd?.toLowerCase() !== domain)) {
      throw new UnauthorizedError('Tài khoản Google chưa xác minh email phù hợp', 'INVALID_GOOGLE_CREDENTIAL');
    }

    const users = await prisma.user.findMany({
      where: { contact: { equals: email, mode: 'insensitive' } },
      take: 2,
    });
    const user = users.length === 1 ? users[0] : null;
    if (user?.status !== 'ACTIVE') {
      throw new UnauthorizedError('Không tìm thấy tài khoản EduCraft phù hợp', 'GOOGLE_ACCOUNT_NOT_FOUND');
    }

    const { rawToken, expiresAt } = await sessionService.createSession(user.id);
    return {
      user: {
        id: user.id,
        username: user.username,
        fullName: user.full_name,
        role: user.role,
        status: user.status,
        contact: user.contact,
        mustChangePassword: user.must_change_password,
        sessionId: '',
      },
      rawToken,
      expiresAt,
    };
  }

  async changePassword(userId: string, currentSessionId: string, input: ChangePasswordInput): Promise<void> {
    const user = await prisma.user.findUnique({
      where: { id: userId },
    });

    if (user?.status !== 'ACTIVE') {
      throw new UnauthorizedError('Người dùng không tồn tại hoặc đã bị vô hiệu hóa');
    }

    const isValid = await passwordService.verifyPassword(user.password_hash, input.currentPassword);
    if (!isValid) {
      throw new BadRequestError('Mật khẩu hiện tại không chính xác', 'INCORRECT_CURRENT_PASSWORD');
    }

    const newHash = await passwordService.hashPassword(input.newPassword);

    const changedAt = new Date();
    await prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: userId },
        data: {
          password_hash: newHash,
          must_change_password: false,
          password_changed_at: changedAt,
        },
      });

      await tx.authSession.updateMany({
        where: {
          user_id: userId,
          revoked_at: null,
          id: { not: currentSessionId },
        },
        data: { revoked_at: changedAt },
      });
    });
  }
}

export const authService = new AuthService();
