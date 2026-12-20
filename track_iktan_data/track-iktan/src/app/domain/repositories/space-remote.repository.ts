import { Space, SpaceInvite } from '../models/space.model';

/** Puerto: gestión del espacio compartido en el servidor. */
export abstract class SpaceRemote {
  abstract current(): Promise<Space>;
  abstract createInvite(): Promise<SpaceInvite>;
  abstract join(code: string): Promise<Space>;
  abstract leave(): Promise<Space>;
  abstract removeMember(userId: string): Promise<Space>;
}

/** Puerto: registro del dispositivo para recibir avisos push de cambios. */
export abstract class DeviceRemote {
  abstract register(token: string, platform: 'android' | 'ios' | 'web'): Promise<void>;
  abstract unregister(token: string, platform: 'android' | 'ios' | 'web'): Promise<void>;
}
