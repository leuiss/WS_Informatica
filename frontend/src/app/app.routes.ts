import { Routes } from '@angular/router';
import { conBloqueoDeHistorial, organizacionPropiaGuard, permisoGuard, sesionGuard } from './core/guards/acceso';

// Todas las páginas llevan además el bloqueo del botón «atrás» en modo edición.
export const routes: Routes = conBloqueoDeHistorial([
  {
    path: '',
    title: 'Workshop de Informática · UACh',
    loadComponent: () => import('./paginas/inicio/inicio').then((m) => m.Inicio),
  },
  {
    path: 'workshop/:slug',
    title: 'Workshop · UACh',
    loadComponent: () => import('./paginas/workshop/workshop').then((m) => m.Workshop),
  },
  {
    path: 'workshop/:slug/galeria',
    title: 'Galería · Workshop UACh',
    loadComponent: () => import('./paginas/workshop-galeria/workshop-galeria').then((m) => m.WorkshopGaleria),
  },
  {
    path: 'postulacion',
    title: 'Formulario de postulación · Workshop UACh',
    loadComponent: () => import('./paginas/form-postulacion/postulacion').then((m) => m.PostulacionPagina),
  },
  { path: 'workshop/:slug/postulacion', redirectTo: 'postulacion' },
  {
    path: 'exposicion/:id',
    title: 'Exposición · Workshop UACh',
    loadComponent: () => import('./paginas/workshop-exposicion/workshop-exposicion').then((m) => m.WorkshopExposicion),
  },
  {
    path: 'taller/:id',
    title: 'Taller · Workshop UACh',
    loadComponent: () => import('./paginas/workshop-taller/workshop-taller').then((m) => m.WorkshopTaller),
  },
  {
    path: 'ediciones',
    title: 'Ediciones pasadas · Workshop UACh',
    loadComponent: () => import('./paginas/ediciones-pasadas/ediciones-pasadas').then((m) => m.EdicionesPasadas),
  },
  {
    path: 'repositorio',
    title: 'Repositorio digital · Workshop UACh',
    loadComponent: () => import('./paginas/repositorio/repositorio').then((m) => m.RepositorioPagina),
  },
  {
    path: 'mis-talleres',
    title: 'Mis talleres · Workshop UACh',
    canActivate: [sesionGuard],
    data: { tipo: 'talleres' },
    loadComponent: () => import('./paginas/mis-actividades/mis-actividades').then((m) => m.MisActividades),
  },
  {
    path: 'mis-exposiciones',
    title: 'Mis exposiciones · Workshop UACh',
    canActivate: [sesionGuard],
    data: { tipo: 'exposiciones' },
    loadComponent: () => import('./paginas/mis-actividades/mis-actividades').then((m) => m.MisActividades),
  },
  // La organización previa de una edición: su tablero y el espacio de cada
  // equipo. Para su organización (colaboradores, organizadores y el
  // administrador), nunca para el público.
  {
    path: 'organizacion',
    canActivate: [sesionGuard],
    children: [
      { path: '', pathMatch: 'full', canActivate: [organizacionPropiaGuard], children: [] },
      {
        path: ':edicion',
        title: 'Organización · Workshop UACh',
        canActivate: [permisoGuard('organizacion.ver')],
        loadComponent: () => import('./paginas/organizacion/organizacion').then((m) => m.OrganizacionPagina),
      },
      {
        path: ':edicion/equipos/:equipo',
        title: 'Equipo · Workshop UACh',
        canActivate: [permisoGuard('organizacion.ver')],
        loadComponent: () => import('./paginas/organizacion/equipo-organizacion').then((m) => m.EquipoOrganizacion),
      },
    ],
  },
  {
    path: 'login',
    title: 'Inicio de sesión · Workshop UACh',
    loadComponent: () => import('./paginas/login/login').then((m) => m.Login),
  },

  // ---------- Zona administrativa ----------
  {
    path: 'admin',
    canActivate: [sesionGuard],
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'ediciones' },
      // Todas, también las privadas: «Ver las ediciones privadas/ocultas».
      // Qué puede cambiar en cada una lo decide la página, tarjeta a tarjeta.
      {
        path: 'ediciones',
        title: 'Todas las ediciones · Workshop UACh',
        canActivate: [permisoGuard('instancia.ver-ocultas')],
        loadComponent: () => import('./paginas/admin-ediciones/admin-ediciones').then((m) => m.AdminEdiciones),
      },
      {
        path: 'nuevo-workshop',
        title: 'Nueva instancia · Workshop UACh',
        canActivate: [permisoGuard('instancia.crear')],
        loadComponent: () => import('./paginas/admin-nuevo-workshop/admin-nuevo-workshop').then((m) => m.AdminNuevoWorkshop),
      },
      {
        path: 'usuarios',
        title: 'Administración de usuarios · Workshop UACh',
        canActivate: [permisoGuard('usuarios.ver')],
        loadComponent: () => import('./paginas/admin-usuarios/admin-usuarios').then((m) => m.AdminUsuarios),
      },
      {
        path: 'postulaciones',
        title: 'Gestionar postulaciones · Workshop UACh',
        canActivate: [permisoGuard('postulaciones.ver')],
        loadComponent: () => import('./paginas/admin-postulaciones/admin-postulaciones').then((m) => m.AdminPostulaciones),
      },
      {
        path: 'inscripciones',
        title: 'Inscripciones · Workshop UACh',
        canActivate: [permisoGuard('inscripciones.ver')],
        loadComponent: () => import('./paginas/admin-inscripciones/admin-inscripciones').then((m) => m.AdminInscripciones),
      },
      {
        path: 'estadisticas',
        title: 'Panel de estadísticas · Workshop UACh',
        canActivate: [permisoGuard('estadisticas.ver')],
        loadComponent: () => import('./paginas/admin-estadisticas/admin-estadisticas').then((m) => m.AdminEstadisticas),
      },
    ],
  },

  {
    path: 'sin-permiso',
    title: 'Sin permiso · Workshop UACh',
    loadComponent: () => import('./paginas/sin-permiso/sin-permiso').then((m) => m.SinPermiso),
  },
  {
    path: '**',
    title: 'Página no encontrada · Workshop UACh',
    loadComponent: () => import('./paginas/no-encontrado/no-encontrado').then((m) => m.NoEncontrado),
  },
]);
