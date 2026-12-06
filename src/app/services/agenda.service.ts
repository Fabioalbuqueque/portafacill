import { Injectable } from '@angular/core';
import { Capacitor } from '@capacitor/core';
import { Contacts } from '@capacitor/contacts';

@Injectable({
  providedIn: 'root',
})
export class AgendaService {

  /**
   * Verifica se a agenda está disponível.
   * Retorna true apenas em plataformas nativas (Android/iOS).
   */
  isDisponivel(): boolean {
    try {
      // Verifica se Capacitor está disponível
      if (!Capacitor.isNativePlatform()) {
        console.log('⚠️ App está rodando em browser, agenda não disponível');
        return false;
      }
      return true;
    } catch (error) {
      console.warn('⚠️ Capacitor não disponível:', error);
      return false;
    }
  }

  /**
   * Abre a agenda de contatos e retorna o número de telefone selecionado.
   * Retorna null se o usuário cancelar, em ambiente web, ou houver erro.
   */
  async selecionarTelefone(): Promise<string | null> {
    // Em ambiente web, retorna null imediatamente
    if (!this.isDisponivel()) {
      console.log('⚠️ Agenda disponível apenas em app nativo');
      return null;
    }

    try {
      console.log('📇 Abrindo agenda de contatos...');
      const resultado = await Contacts.pickContactField({
        field: 'phone',
      });
      console.log('✅ Telefone selecionado:', resultado.value);
      return resultado.value;
    } catch (error) {
      const err = error as any;
      if (err.code === 'OS-PLUG-CONT-0006') {
        // Usuário cancelou
        console.log('❌ Seleção cancelada pelo usuário');
        return null;
      }
      console.error('❌ Erro ao acessar agenda:', error);
      alert('Erro ao acessar a agenda. Verifique se deu permissão de contatos.');
      return null;
    }
  }
}
