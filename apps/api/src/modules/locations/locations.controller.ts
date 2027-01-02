import {
  type GeoPointRequest,
  geoPointSchema,
  type MapResponse,
  type SiteLocationResponse,
} from "@asc/contracts";
import { Body, Controller, Delete, Get, Inject, Param, Put } from "@nestjs/common";
import type { JwtPayload } from "../../auth/auth.service.js";
import { CurrentUser } from "../../auth/current-user.decorator.js";
import { ZodValidationPipe } from "../../common/zod-validation.pipe.js";
import { LocationsService } from "./locations.service.js";

/** Carte du parc et positions (spec 019). */
@Controller()
export class LocationsController {
  constructor(@Inject(LocationsService) private readonly locations: LocationsService) {}

  @Get("map")
  async map(@CurrentUser() user: JwtPayload): Promise<MapResponse> {
    return this.locations.map(user.tenantId);
  }

  @Get("sites/:id/location")
  async getSite(
    @CurrentUser() user: JwtPayload,
    @Param("id") id: string,
  ): Promise<SiteLocationResponse> {
    return this.locations.getSiteLocation(user.tenantId, id);
  }

  @Put("sites/:id/location")
  async placeSite(
    @CurrentUser() user: JwtPayload,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(geoPointSchema)) point: GeoPointRequest,
  ): Promise<SiteLocationResponse> {
    return this.locations.placeSite(user.tenantId, id, point);
  }

  @Delete("sites/:id/location")
  async resetSite(
    @CurrentUser() user: JwtPayload,
    @Param("id") id: string,
  ): Promise<SiteLocationResponse> {
    return this.locations.resetSite(user.tenantId, id);
  }

  @Put("units/:id/location")
  async placeUnit(
    @CurrentUser() user: JwtPayload,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(geoPointSchema)) point: GeoPointRequest,
  ): Promise<SiteLocationResponse> {
    return this.locations.placeUnit(user.tenantId, id, point);
  }

  @Delete("units/:id/location")
  async resetUnit(
    @CurrentUser() user: JwtPayload,
    @Param("id") id: string,
  ): Promise<SiteLocationResponse> {
    return this.locations.resetUnit(user.tenantId, id);
  }
}
