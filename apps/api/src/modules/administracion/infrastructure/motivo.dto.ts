import { Texto } from '../../../shared/dto';

export class MotivoDto {
  @Texto(500)
  motivo!: string;
}
