import { Component, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { PortafacilService } from '../../services/portafacil.service';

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
  recStep   = signal(1);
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
  recCodigo    = '';
  recNovaSenha = '';

  private emailValido(email: string): boolean {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
  }

  voltarLogin(): void {
    this.pf.sair();
    this.modoCadastroSindico.set(false);
    this.tela.set('login');
  }

  constructor(public pf: PortafacilService) {}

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
      if (!await this.pf.verificarCodigoLiberacao(this.condominioSelecionado, this.codigoLiberacaoPorteiro.trim())) {
        return;
      }
      if (!this.nome.trim()) { this.pf.toast('Selecione seu nome.'); return; }
      this.pf.logarPorteiro(
        this.nome.trim(),
        this.cargo as 'Porteiro' | 'Gerente' | 'Zelador',
        this.turno as 'diurno' | 'noturno',
        this.condominioSelecionado
      );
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

  solicitarCodigo(): void {
    if (!this.pf.getWhatsSindico()) {
      this.pf.toast('Cadastre o WhatsApp do síndico para recuperar a senha.');
      return;
    }
    this.recStep.set(2);
    this.pf.toast(`Código enviado para o WhatsApp ${this.pf.getWhatsSindicoMascara()}!`);
  }

  redefinirSenha(): void {
    if (!this.recCodigo || !this.recNovaSenha) { this.pf.toast('Preencha o código e a nova senha.'); return; }
    this.pf.toast('Senha redefinida com sucesso!');
    setTimeout(() => this.tela.set('login'), 1500);
  }
}
