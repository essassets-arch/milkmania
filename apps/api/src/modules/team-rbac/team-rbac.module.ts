import { Module } from '@nestjs/common';
import { TeamRbacController } from './team-rbac.controller';
import { TeamRbacService } from './team-rbac.service';

@Module({
  controllers: [TeamRbacController],
  providers: [TeamRbacService],
  exports: [TeamRbacService],
})
export class TeamRbacModule {}
