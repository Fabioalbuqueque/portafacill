import { Component, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { PortafacilService } from '../../services/portafacil.service';
import { AgendaService } from '../../services/agenda.service';

@Component({
  selector: 'app-login',
  templateUrl: './login.component.html',
  styleUrls: ['./login.component.css'],
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
  ],
})
export class LoginComponent {
  tipo      = signal<'porteiro' | 'sindico'>('porteiro');
  tela      = signal<'login' | 'recuperar'>('login');
  modoCadastroSindico = signal(false);
  erroSenha = signal(false);
  condominioSelecionado = '';

  nome  = '';
  cargo = 'Porteiro';
  turno = 'diurno';
  senha = '';
  loginNomeSindico = '';
  nomeSindico = '';
  nomeCondominio = '';
  senhaCadastro = '';
  whatsCadastro = '';
  codigoLiberacaoPorteiro = '';
  recEmail = '';

  private emailValido(email: string): boolean {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
  }

  voltarLogin(): void {
    this.pf.sair();
    this.modoCadastroSindico.set(false);
    this.tela.set('login');
  }

  constructor(
    public pf: PortafacilService,
    private agenda: AgendaService
  ) {}

  setTipo(t: 'porteiro' | 'sindico'): void {
    this.tipo.set(t);
    this.erroSenha.set(false);
  }

  onCondominioChange(): void {
    this.nome = '';
    this.codigoLiberacaoPorteiro = '';
  }

  condominioPorteiroValido(): boolean {
    return this.pf.listarCondominios().includes(this.condominioSelecionado);
  }

  porteirosDisponiveis(): string[] {
    if (!this.condominioPorteiroValido()) return [];
    return this.pf.getPorteiros(this.condominioSelecionado);
  }

  async entrar(): Promise<void> {
    if (this.tipo() === 'porteiro') {
      if (!this.condominioPorteiroValido()) { this.pf.toast('Selecione o condomínio.'); return; }
      if (!this.codigoLiberacaoPorteiro.trim()) { this.pf.toast('Informe o código de liberação.'); return; }
      if (!this.nome.trim()) { this.pf.toast('Selecione seu nome.'); return; }
      // O código é validado no servidor (Cloud Function) — não é mais lido
      // do Firestore pelo cliente.
      this.pf.definirCodigoLiberacaoPendente(this.codigoLiberacaoPorteiro.trim());
      const ok = await this.pf.logarPorteiro(
        this.nome.trim(),
        this.cargo as 'Porteiro' | 'Gerente' | 'Zelador',
        this.turno as 'diurno' | 'noturno',
        this.condominioSelecionado
      );
      if (!ok) this.pf.toast('Não foi possível entrar como porteiro.');
    } else {
      if (!this.emailValido(this.loginNomeSindico)) {
        this.pf.toast('Informe um email válido para o síndico.');
        return;
      }
      const ok = await this.pf.logarSindico(this.loginNomeSindico, this.senha);
      this.erroSenha.set(!ok);
      if (!ok) this.pf.toast('Email ou senha inválidos.');
    }
  }

  async concluirCadastroInicial(): Promise<void> {
    if (!this.emailValido(this.nomeSindico)) {
      this.pf.toast('Informe um email válido do síndico.');
      return;
    }
    if (this.nomeCondominio.trim().length < 3) {
      this.pf.toast('Defina o nome do condomínio.');
      return;
    }
    if (this.senhaCadastro.trim().length < 4) {
      this.pf.toast('Defina uma senha de pelo menos 4 caracteres.');
      return;
    }
    if (this.whatsCadastro.replace(/\D/g, '').length < 10) {
      this.pf.toast('Informe um WhatsApp válido com DDD.');
      return;
    }

    const ok = await this.pf.cadastrarInicial(
      this.nomeSindico.trim(),
      this.senhaCadastro.trim(),
      this.nomeCondominio.trim(),
      this.whatsCadastro.trim()
    );
    if (!ok) {
      this.pf.toast('Não foi possível concluir o cadastro.');
      return;
    }
    this.loginNomeSindico = this.nomeSindico.trim();
    this.senha = this.senhaCadastro.trim();
    this.modoCadastroSindico.set(false);
    this.tipo.set('sindico');
  }

  abrirCadastroSindico(): void {
    this.pf.sair();
    this.modoCadastroSindico.set(true);
    this.nomeSindico = '';
    this.nomeCondominio = '';
    this.senhaCadastro = '';
    this.whatsCadastro = '';
  }

  /**
   * P1.A6 — Recuperação de senha real via e-mail.
   * O usuário informa o e-mail; o Firebase Auth envia o link de reset.
   */
  async solicitarCodigo(): Promise<void> {
    const email = this.recEmail.trim().toLowerCase();
    if (!this.emailValido(email)) {
      this.pf.toast('Informe o e-mail do síndico.');
      return;
    }
    const ok = await this.pf.recuperarSenhaSindico(email);
    if (ok) {
      // Volta para o login após alguns segundos, permitindo que o usuário leia
      // o toast "E-mail enviado".
      setTimeout(() => this.tela.set('login'), 2500);
    }
  }

  /**
   * Abre a agenda do telefone para selecionar o número do WhatsApp.
   */
  async selecionarWhatsDaAgenda(): Promise<void> {
    const telefone = await this.agenda.selecionarTelefone();
    if (telefone) {
      this.whatsCadastro = this.pf.formatarTelefone(telefone);
      this.pf.toast('✅ Número selecionado da agenda');
    }
  }

  /**
   * Retorna true se a agenda está disponível.
   */
  agendaDisponivel(): boolean {
    return this.agenda.isDisponivel();
  }
}
