import { Injectable } from '@angular/core';
import { Capacitor } from '@capacitor/core';
import { Contacts } from '@capacitor/contacts';

@Injectable({
  providedIn: 'root',
})
export class AgendaService {

  /**
   * Verifica se a agenda está disponível (apenas em app nativo).
   */
  isDisponivel(): boolean {
    return Capacitor.isNativePlatform();
  }

  /**
   * Abre a agenda de contatos e retorna o número de telefone selecionado.
   * Retorna null se o usuário cancelar ou em ambiente web.
   */
  async selecionarTelefone(): Promise<string | null> {
    if (!this.isDisponivel()) {
      console.warn('⚠️ Agenda disponível apenas em app nativo');
      return null;
    }

    try {
      const resultado = await Contacts.pickContactField({
        field: 'phone',
      });
      return resultado.value;
    } catch (error) {
      if (error && (error as any).code === 'OS-PLUG-CONT-0006') {
        // Usuário cancelou
        return null;
      }
      console.error('❌ Erro ao acessar agenda:', error);
      return null;
    }
  }
}
