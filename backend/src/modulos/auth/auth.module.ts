import { Global, Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthService } from './auth.service';
import { Auth0Gestion } from './auth0-gestion.service';
import { AuthController } from './auth.controller';
import { SesionLocal } from './sesion-local.service';
import { Usuario } from '../usuarios/entidades/usuario.entidad';

/**
 * Global porque `GuardJwt` se registra como guard de aplicación
 * y necesita `AuthService` disponible en todo el árbol de módulos.
 */
@Global()
@Module({
  imports: [
    TypeOrmModule.forFeature([Usuario]),
    // Sin opciones a propósito: solo se usan sus utilidades de verificación.
    // La clave no es local, la pone el JWKS del tenant en cada comprobación.
    JwtModule.register({}),
  ],
  controllers: [AuthController],
  providers: [AuthService, Auth0Gestion, SesionLocal],
  exports: [AuthService, Auth0Gestion, SesionLocal],
})
export class AuthModule {}
