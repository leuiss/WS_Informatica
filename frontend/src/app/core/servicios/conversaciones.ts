import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { API, Sobre, pedir } from './api';
import { MensajeConversacion } from '../modelos';

/**
 * Las conversaciones de la organización previa, contra la API: la global de
 * una edición (`equipoId` nulo) y la de cada equipo. Como en la sala en vivo,
 * nada espera a «Guardar cambios»: escribir y borrar van en el momento, y quien
 * la enseña la vuelve a pedir cada pocos segundos (`Conversacion`).
 */
@Injectable({ providedIn: 'root' })
export class Conversaciones {
  private readonly http = inject(HttpClient);

  /** Los últimos mensajes, del más antiguo al más nuevo. */
  listar(workshopId: number, equipoId: number | null): Promise<MensajeConversacion[]> {
    return pedir(this.http.get<Sobre<MensajeConversacion[]>>(
      `${API}/organizacion/ediciones/${workshopId}/mensajes`,
      { params: equipoId === null ? {} : { equipo: equipoId } },
    ));
  }

  publicar(workshopId: number, equipoId: number | null, texto: string): Promise<MensajeConversacion> {
    return pedir(this.http.post<Sobre<MensajeConversacion>>(
      `${API}/organizacion/ediciones/${workshopId}/mensajes`,
      { texto, ...(equipoId === null ? {} : { fkEquipo: equipoId }) },
    ));
  }

  async eliminar(id: number): Promise<void> {
    await pedir(this.http.delete<Sobre<unknown>>(`${API}/organizacion/mensajes/${id}`));
  }
}
