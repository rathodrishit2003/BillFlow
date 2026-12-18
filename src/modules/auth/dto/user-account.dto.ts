import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsEmail,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
  Validate,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ToStrictArray, ToStrictString } from '../../../common/utils/strict-boolean';
import { IsSessionIdConstraint } from './is-session-id.validator';

export class AccountLoginDto {
  @ApiProperty({ example: 'alex@example.com' })
  @ToStrictString()
  @IsEmail()
  @MaxLength(254)
  email!: string;

  @ApiProperty()
  @ToStrictString()
  @IsString()
  @MinLength(8)
  @MaxLength(256)
  password!: string;
}

export class CreateUserAccountDto {
  @ApiProperty({ example: 'alex@example.com' })
  @ToStrictString()
  @IsEmail()
  @MaxLength(254)
  email!: string;

  @ApiProperty({ example: 'Alex Smith' })
  @ToStrictString()
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  displayName!: string;

  @ApiProperty({
    type: [String],
    description: 'Existing dedicated WhatsApp session IDs assigned exclusively to this account.',
  })
  @ToStrictArray()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @ArrayUnique()
  @IsString({ each: true })
  @MinLength(1, { each: true })
  @MaxLength(36, { each: true })
  @Validate(IsSessionIdConstraint, { each: true })
  sessionIds!: string[];
}

export class ChangeAccountPasswordDto {
  @ApiProperty()
  @ToStrictString()
  @IsString()
  @MinLength(8)
  @MaxLength(256)
  newPassword!: string;
}

export class BootstrapAccountDto extends ChangeAccountPasswordDto {
  @ApiProperty({ example: 'owner@example.com' })
  @ToStrictString()
  @IsEmail()
  @MaxLength(254)
  email!: string;

  @ApiProperty({ example: 'Workspace Owner' })
  @ToStrictString()
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  displayName!: string;
}

export class RegisterAccountDto {
  @ApiProperty({ example: 'alex@example.com' })
  @ToStrictString()
  @IsEmail()
  @MaxLength(254)
  email!: string;

  @ApiProperty({ example: 'Alex Smith' })
  @ToStrictString()
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  displayName!: string;

  @ApiProperty()
  @ToStrictString()
  @IsString()
  @MinLength(8)
  @MaxLength(256)
  password!: string;

  @ApiPropertyOptional({ example: 'Kalathiya Tech Solutions' })
  @IsOptional()
  @ToStrictString()
  @IsString()
  @MaxLength(150)
  businessName?: string;

  @ApiPropertyOptional({ example: '919876543210' })
  @IsOptional()
  @ToStrictString()
  @IsString()
  @MaxLength(50)
  businessPhone?: string;

  @ApiPropertyOptional({ example: 'Surat, Gujarat' })
  @IsOptional()
  @ToStrictString()
  @IsString()
  @MaxLength(300)
  businessAddress?: string;

  @ApiPropertyOptional({ example: '24AAAAA0000A1Z5' })
  @IsOptional()
  @ToStrictString()
  @IsString()
  @MaxLength(50)
  taxId?: string;
}

export class CreateOwnSessionDto {
  @ApiProperty({ example: 'My Business WhatsApp' })
  @ToStrictString()
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  name!: string;
}
