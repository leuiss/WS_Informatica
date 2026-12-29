import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { API, Sobre, pedir } from './api';
import { ArchivosProtegidos } from './archivos-protegidos';
import { ArchivoDeEquipo } from '../modelos';

/**
 * Los archivos del espacio de cada equipo de la organización previa, contra la
 * API. Como las conversaciones, nada espera a «Guardar cambios»: subir y borrar
 * van en el momento. Nunca son públicos: se descargan con la sesión.
 */
@Injectable({ providedIn: 'root' })
export class ArchivosEquipo {
  private readonly http = inject(HttpClient);
  private readonly protegidos = inject(ArchivosProtegidos);

  /** Del más nuevo al más antiguo. */
  listar(equipoId: number): Promise<ArchivoDeEquipo[]> {
    return pedir(this.http.get<Sobre<ArchivoDeEquipo[]>>(`${API}/organizacion/equipos/${equipoId}/archivos`));
  }

  subir(equipoId: number, archivo: File): Promise<ArchivoDeEquipo> {
    const formulario = new FormData();
    formulario.append('archivo', archivo, archivo.name);
    return pedir(this.http.post<Sobre<ArchivoDeEquipo>>(
      `${API}/organizacion/equipos/${equipoId}/archivos`, formulario,
    ));
  }

  descargar(archivo: ArchivoDeEquipo): Promise<void> {
    return this.protegidos.descargarDe(
      `${API}/organizacion/archivos/${archivo.id}/descargar`, `${archivo.nombre}.${archivo.extension}`,
    );
  }

  async eliminar(id: number): Promise<void> {
    await pedir(this.http.delete<Sobre<unknown>>(`${API}/organizacion/archivos/${id}`));
  }
}
