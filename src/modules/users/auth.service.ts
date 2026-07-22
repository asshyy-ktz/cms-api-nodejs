import { Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import { PrismaService } from 'src/common/prisma/prisma.service';
import { UsersService } from './users.service';
import { LoginDto, RegisterDto } from './dto/auth.dto';

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly users: UsersService,
    private readonly jwt: JwtService,
  ) {}

  /** First registered user becomes admin, everyone else an author. */
  async register(dto: RegisterDto) {
    const count = await this.prisma.user.count();
    const role = count === 0 ? 'admin' : 'author';
    const user = await this.users.create({ ...dto, role });
    return this.issueToken(user.id, user.email);
  }

  async login(dto: LoginDto) {
    const user = await this.users.findByEmailWithSecret(dto.email);
    if (!user || !user.isActive) throw new UnauthorizedException('Invalid credentials');
    const ok = await bcrypt.compare(dto.password, user.passwordHash);
    if (!ok) throw new UnauthorizedException('Invalid credentials');
    return this.issueToken(user.id, user.email);
  }

  private issueToken(sub: string, email: string) {
    const accessToken = this.jwt.sign({ sub, email });
    return { accessToken, tokenType: 'Bearer' };
  }
}
