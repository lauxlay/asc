import {
  type CreateSectorRequest,
  createSectorRequestSchema,
  type SectorListResponse,
  type SectorResponse,
  type UpdateSectorRequest,
  updateSectorRequestSchema,
} from "@asc/contracts";
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  Patch,
  Post,
} from "@nestjs/common";
import type { JwtPayload } from "../../auth/auth.service.js";
import { CurrentUser } from "../../auth/current-user.decorator.js";
import { ZodValidationPipe } from "../../common/zod-validation.pipe.js";
import { SectorsService } from "./sectors.service.js";

/** Secteurs (spec 020, R3). Le `tenantId` vient du jeton, jamais du corps. */
@Controller("sectors")
export class SectorsController {
  constructor(@Inject(SectorsService) private readonly sectors: SectorsService) {}

  @Get()
  async list(@CurrentUser() user: JwtPayload): Promise<SectorListResponse> {
    return { items: [...(await this.sectors.list(user.tenantId))] };
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  async create(
    @CurrentUser() user: JwtPayload,
    @Body(new ZodValidationPipe(createSectorRequestSchema)) body: CreateSectorRequest,
  ): Promise<SectorResponse> {
    return this.sectors.create(user.tenantId, body);
  }

  @Patch(":id")
  async update(
    @CurrentUser() user: JwtPayload,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(updateSectorRequestSchema)) body: UpdateSectorRequest,
  ): Promise<SectorResponse> {
    return this.sectors.update(user.tenantId, id, body);
  }

  @Delete(":id")
  @HttpCode(HttpStatus.NO_CONTENT)
  async delete(@CurrentUser() user: JwtPayload, @Param("id") id: string): Promise<void> {
    await this.sectors.delete(user.tenantId, id);
  }
}
