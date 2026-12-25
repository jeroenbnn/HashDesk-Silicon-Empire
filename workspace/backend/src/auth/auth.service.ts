import { Injectable, UnauthorizedException, ForbiddenException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { PrismaService } from '../prisma/prisma.service';

export interface LoginDto {
  email: string;
  provider: 'APPLE' | 'GOOGLE' | 'EMAIL';
  providerId?: string;
  deviceFingerprint: string;
  os: 'web' | 'macos_dmg' | 'macos_store' | 'ios' | 'ipados' | 'android_play' | 'android_apk';
  pushToken?: string;
  isEmulator?: boolean;
  isVpnFlagged?: boolean;
}

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
  ) {}

  async loginOrRegister(dto: LoginDto) {
    const email = dto.email.trim().toLowerCase();
    let user = await this.prisma.user.findUnique({ where: { email } });

    if (!user) {
      user = await this.prisma.user.create({
        data: {
          email,
          provider: dto.provider,
          providerId: dto.providerId ?? null,
          role: 'USER',
          datacenterState: {
            create: {
              level: 1,
              tempC: 28,
              hcBalance: 250,
              satBalance: 0,
              coolingPower: 1.8,
              powerCapWatts: 100,
              offlineCapHours: 4,
              lastIdleSync: new Date(),
            },
          },
        },
      });
    }

    if (user.isBanned) {
      throw new ForbiddenException('Account is suspended');
    }

    await this.prisma.userDevice.upsert({
      where: {
        userId_fingerprint: {
          userId: user.id,
          fingerprint: dto.deviceFingerprint,
        },
      },
      update: {
        os: dto.os,
        pushToken: dto.pushToken ?? undefined,
        isEmulator: Boolean(dto.isEmulator),
        isVpnFlagged: Boolean(dto.isVpnFlagged),
        lastSeenAt: new Date(),
      },
      create: {
        userId: user.id,
        fingerprint: dto.deviceFingerprint,
        os: dto.os,
        pushToken: dto.pushToken ?? null,
        isEmulator: Boolean(dto.isEmulator),
        isVpnFlagged: Boolean(dto.isVpnFlagged),
      },
    });

    const payload = {
      sub: user.id,
      email: user.email,
      role: user.role,
      platform: dto.os,
      device: dto.deviceFingerprint,
    };

    return {
      accessToken: await this.jwt.signAsync(payload),
      user: {
        id: user.id,
        email: user.email,
        role: user.role,
        platform: dto.os,
      },
    };
  }

  async validateUser(userId: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user || user.isBanned) {
      throw new UnauthorizedException('Invalid or suspended account');
    }
    return user;
  }
}
