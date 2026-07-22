import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { PrismaService } from 'src/common/prisma/prisma.service';
import { ROLE_PERMISSIONS } from 'src/common/auth/permissions';
import { CreateUserDto } from './dto/auth.dto';

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  /** Ensure the four default roles exist, then return the role by name. */
  async ensureRole(name: string) {
    const permissions = ROLE_PERMISSIONS[name] ?? [];
    return this.prisma.role.upsert({
      where: { name },
      update: { permissions },
      create: { name, permissions },
    });
  }

  async create(dto: CreateUserDto) {
    const existing = await this.prisma.user.findUnique({ where: { email: dto.email } });
    if (existing) throw new ConflictException('Email already registered');

    const role = await this.ensureRole(dto.role);
    const passwordHash = await bcrypt.hash(dto.password, 10);
    const user = await this.prisma.user.create({
      data: {
        email: dto.email,
        name: dto.name,
        passwordHash,
        roleId: role.id,
      },
      include: { role: true },
    });
    return this.sanitize(user);
  }

  async findByEmailWithSecret(email: string) {
    return this.prisma.user.findUnique({ where: { email }, include: { role: true } });
  }

  async findById(id: string) {
    const user = await this.prisma.user.findUnique({ where: { id }, include: { role: true } });
    if (!user) throw new NotFoundException('User not found');
    return this.sanitize(user);
  }

  async list() {
    const users = await this.prisma.user.findMany({ include: { role: true } });
    return users.map((u) => this.sanitize(u));
  }

  sanitize(user: any) {
    const { passwordHash, ...rest } = user;
    return { ...rest, role: user.role?.name ?? rest.roleId, permissions: user.role?.permissions };
  }
}
