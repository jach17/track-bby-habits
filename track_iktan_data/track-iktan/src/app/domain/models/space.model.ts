export interface SpaceMember {
  readonly userId: string;
  readonly email: string;
  readonly isOwner: boolean;
  readonly isMe: boolean;
}

/** Espacio cuyos datos sincroniza la cuenta: el personal o uno compartido con otras cuentas. */
export interface Space {
  readonly id: string;
  readonly isShared: boolean;
  readonly iAmOwner: boolean;
  readonly members: readonly SpaceMember[];
}

export interface SpaceInvite {
  /** Código de un solo uso que la otra cuenta escribe para unirse. */
  readonly code: string;
  readonly expiresAt: Date;
}
