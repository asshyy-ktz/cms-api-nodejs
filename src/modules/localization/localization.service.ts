import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from 'src/common/prisma/prisma.service';
import { CreateLocaleDto, UpdateLocaleDto } from './dto/locale.dto';

@Injectable()
export class LocalizationService {
  constructor(private readonly prisma: PrismaService) {}

  list() {
    return this.prisma.locale.findMany({ orderBy: { code: 'asc' } });
  }

  /**
   * Returns the code of the default locale, or 'en' if none is set.
   * Used by the delivery module.
   */
  async getDefaultLocale(): Promise<string> {
    const def = await this.prisma.locale.findFirst({ where: { isDefault: true } });
    return def?.code ?? 'en';
  }

  async create(dto: CreateLocaleDto) {
    const count = await this.prisma.locale.count();
    // The very first locale is always the default.
    const isDefault = count === 0 ? true : dto.isDefault ?? false;

    if (isDefault) {
      return this.prisma.$transaction(async (tx) => {
        await tx.locale.updateMany({
          where: { isDefault: true },
          data: { isDefault: false },
        });
        return tx.locale.upsert({
          where: { code: dto.code },
          create: { code: dto.code, name: dto.name, isDefault: true },
          update: { name: dto.name, isDefault: true },
        });
      });
    }

    return this.prisma.locale.upsert({
      where: { code: dto.code },
      create: { code: dto.code, name: dto.name, isDefault: false },
      update: { name: dto.name, isDefault: false },
    });
  }

  async update(code: string, dto: UpdateLocaleDto) {
    const existing = await this.prisma.locale.findUnique({ where: { code } });
    if (!existing) {
      throw new NotFoundException(`Locale "${code}" not found`);
    }

    if (dto.isDefault === true) {
      return this.prisma.$transaction(async (tx) => {
        await tx.locale.updateMany({
          where: { isDefault: true, code: { not: code } },
          data: { isDefault: false },
        });
        return tx.locale.update({
          where: { code },
          data: {
            ...(dto.name !== undefined ? { name: dto.name } : {}),
            isDefault: true,
          },
        });
      });
    }

    return this.prisma.locale.update({
      where: { code },
      data: {
        ...(dto.name !== undefined ? { name: dto.name } : {}),
        ...(dto.isDefault !== undefined ? { isDefault: dto.isDefault } : {}),
      },
    });
  }

  async remove(code: string) {
    const existing = await this.prisma.locale.findUnique({ where: { code } });
    if (!existing) {
      throw new NotFoundException(`Locale "${code}" not found`);
    }
    if (existing.isDefault) {
      throw new BadRequestException('Cannot delete the default locale');
    }

    return this.prisma.locale.delete({ where: { code } });
  }
}
