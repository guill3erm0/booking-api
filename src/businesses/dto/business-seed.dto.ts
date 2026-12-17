import 'reflect-metadata';
import { plainToInstance, Type } from 'class-transformer';
import {
  ArrayNotEmpty,
  ArrayUnique,
  IsArray,
  IsInt,
  IsString,
  IsTimeZone,
  IsUUID,
  Matches,
  Max,
  Min,
  ValidateNested,
  validateSync,
} from 'class-validator';

class ServiceSeedDto {
  @IsUUID()
  id!: string;

  @IsString()
  @Matches(/\S/)
  name!: string;

  @IsInt()
  @Min(15)
  @Max(120)
  durationMinutes!: number;
}

class HoursSeedDto {
  @IsInt()
  @Min(1)
  @Max(7)
  isoWeekday!: number;

  @IsInt()
  @Min(0)
  @Max(1439)
  opensMinute!: number;

  @IsInt()
  @Min(1)
  @Max(1440)
  closesMinute!: number;
}

export class BusinessSeedDto {
  @Matches(/^[a-z][a-z0-9-]*$/)
  slug!: string;

  @IsString()
  @Matches(/\S/)
  name!: string;

  @IsTimeZone()
  timeZone!: string;

  @IsArray()
  @ArrayNotEmpty()
  @ArrayUnique((item: ServiceSeedDto) => item?.id)
  @ValidateNested({ each: true })
  @Type(() => ServiceSeedDto)
  services!: ServiceSeedDto[];

  @IsArray()
  @ArrayNotEmpty()
  @ValidateNested({ each: true })
  @Type(() => HoursSeedDto)
  weeklyHours!: HoursSeedDto[];
}

function validateHours(hours: HoursSeedDto[]) {
  const closeByDay = new Map<number, number>();
  for (const { isoWeekday, opensMinute, closesMinute } of hours.toSorted(
    (a, b) => a.opensMinute - b.opensMinute,
  )) {
    if (opensMinute >= closesMinute || opensMinute % 15 || closesMinute % 15) {
      throw new Error('Invalid opening interval');
    }
    if (opensMinute < (closeByDay.get(isoWeekday) ?? 0))
      throw new Error('Overlapping opening hours');
    closeByDay.set(isoWeekday, closesMinute);
  }
}

export function parseBusiness(data: unknown): BusinessSeedDto {
  if (!data || typeof data !== 'object' || Array.isArray(data))
    throw new Error('Expected a business');
  const business = plainToInstance(BusinessSeedDto, data);
  const errors = validateSync(business, { whitelist: true, forbidNonWhitelisted: true });
  if (errors.length)
    throw new Error(`Invalid business fields: ${errors.map((e) => e.property).join(', ')}`);
  if (business.services.some((s) => s.durationMinutes % 15))
    throw new Error('Invalid duration step');
  validateHours(business.weeklyHours);
  return business;
}
