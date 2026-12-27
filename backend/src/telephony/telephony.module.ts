import { Global, Module } from '@nestjs/common';
import { AmiService } from './ami.service';
import { AriService } from './ari.service';
import { IvrCompilerService } from './ivr-compiler.service';
import { ProvisioningService } from './provisioning.service';
import { CallCorrelatorService } from './call-correlator.service';
import { TelephonyController } from './telephony.controller';

@Global()
@Module({
  controllers: [TelephonyController],
  providers: [
    AmiService,
    AriService,
    IvrCompilerService,
    ProvisioningService,
    CallCorrelatorService,
  ],
  exports: [AmiService, AriService, IvrCompilerService, ProvisioningService, CallCorrelatorService],
})
export class TelephonyModule {}
