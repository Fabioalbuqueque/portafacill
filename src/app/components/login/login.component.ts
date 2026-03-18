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
  erroSenha = signal(false);
  recStep   = signal(1);

  nome  = '';
  cargo = 'Porteiro';
  turno = 'diurno';
  senha = '';
  recCodigo    = '';
  recNovaSenha = '';

  constructor(public pf: PortafacilService) {}

  setTipo(t: 'porteiro' | 'sindico'): void {
    this.tipo.set(t);
    this.erroSenha.set(false);
  }

  entrar(): void {
    if (this.tipo() === 'porteiro') {
      if (!this.nome.trim()) { this.pf.toast('Informe seu nome.'); return; }
      this.pf.logarPorteiro(this.nome.trim(), this.cargo as any, this.turno as any);
    } else {
      const ok = this.pf.logarSindico(this.senha);
      this.erroSenha.set(!ok);
    }
  }

  solicitarCodigo(): void {
    this.recStep.set(2);
    this.pf.toast('Código enviado para o WhatsApp do síndico!');
  }

  redefinirSenha(): void {
    if (!this.recCodigo || !this.recNovaSenha) { this.pf.toast('Preencha o código e a nova senha.'); return; }
    this.pf.toast('Senha redefinida com sucesso!');
    setTimeout(() => this.tela.set('login'), 1500);
  }
}
