import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { validateEnv } from './common/config/env';
import { CaptchaModule } from './common/captcha/captcha.module';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter';
import { AuthorityGuard } from './common/guards/authority.guard';
import { CsrfGuard } from './common/guards/csrf.guard';
import { IpRateLimitGuard } from './common/guards/ip-rate-limit.guard';
import { JwtAuthGuard } from './common/guards/jwt-auth.guard';
import { MaintenanceGuard } from './common/guards/maintenance.guard';
import { PermissionsGuard } from './common/guards/permissions.guard';
import { RolesGuard } from './common/guards/roles.guard';
import { UserRateLimitGuard } from './common/guards/user-rate-limit.guard';
import { RequestIdMiddleware } from './common/middleware/request-id.middleware';
import { PrismaModule } from './common/prisma/prisma.module';
import { RedisModule } from './common/redis/redis.module';
import { AuditModule } from './modules/audit/audit.module';
import { AuthorityModule } from './modules/authority/authority.module';
import { AuthModule } from './modules/auth/auth.module';
import { AddonsModule } from './modules/addons/addons.module';
import { CalendarModule } from './modules/calendar/calendar.module';
import { CodCashModule } from './modules/cod-cash/cod-cash.module';
import { CouponsModule } from './modules/coupons/coupons.module';
import { CustomersModule } from './modules/customers/customers.module';
import { DeliveriesModule } from './modules/deliveries/deliveries.module';
import { DeliveryBoysModule } from './modules/delivery-boys/delivery-boys.module';
import { FinanceModule } from './modules/finance/finance.module';
import { HealthModule } from './modules/health/health.module';
import { InvoicesModule } from './modules/invoices/invoices.module';
import { MilkCatalogModule } from './modules/milk-catalog/milk-catalog.module';
import { OrdersModule } from './modules/orders/orders.module';
import { P2pPaymentsModule } from './modules/p2p-payments/p2p-payments.module';
import { PaymentsGatewayModule } from './modules/payments-gateway/payments-gateway.module';
import { PoliciesModule } from './modules/policies/policies.module';
import { PromoBannersModule } from './modules/promo-banners/promo-banners.module';
import { PublicStoreModule } from './modules/public-store/public-store.module';
import { ReviewsModule } from './modules/reviews/reviews.module';
import { SalaryModule } from './modules/salary/salary.module';
import { SettingsModule } from './modules/settings/settings.module';
import { SupplyModule } from './modules/supply/supply.module';
import { TeamRbacModule } from './modules/team-rbac/team-rbac.module';
import { TicketsModule } from './modules/tickets/tickets.module';
import { V3CommerceModule } from './modules/v3-commerce/v3-commerce.module';
import { VendorModule } from './modules/vendor/vendor.module';
import { ZonesModule } from './modules/zones/zones.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      validate: validateEnv,
      envFilePath: ['.env', '../../.env'],
    }),
    PrismaModule,
    RedisModule,
    CaptchaModule,
    AuditModule,
    AuthorityModule,
    HealthModule,
    AuthModule,
    DeliveryBoysModule,
    ZonesModule,
    CustomersModule,
    MilkCatalogModule,
    CalendarModule,
    DeliveriesModule,
    SupplyModule,
    P2pPaymentsModule,
    FinanceModule,
    AddonsModule,
    PromoBannersModule,
    OrdersModule,
    SettingsModule,
    VendorModule,
    SalaryModule,
    CodCashModule,
    CouponsModule,
    PaymentsGatewayModule,
    PublicStoreModule,
    TeamRbacModule,
    ReviewsModule,
    TicketsModule,
    InvoicesModule,
    PoliciesModule,
    V3CommerceModule,
  ],
  providers: [
    { provide: APP_FILTER, useClass: AllExceptionsFilter },
    { provide: APP_GUARD, useClass: IpRateLimitGuard },
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: MaintenanceGuard },
    { provide: APP_GUARD, useClass: CsrfGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
    { provide: APP_GUARD, useClass: PermissionsGuard },
    { provide: APP_GUARD, useClass: AuthorityGuard },
    { provide: APP_GUARD, useClass: UserRateLimitGuard },
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(RequestIdMiddleware).forRoutes('{*path}');
  }
}
